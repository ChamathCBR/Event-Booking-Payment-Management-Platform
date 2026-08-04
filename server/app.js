import express from 'express';
import cors from 'cors';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import nodemailer from 'nodemailer';
import Stripe from 'stripe';

import { supabaseAdmin } from '../lib/supabase-admin.js';
import { sendServerConfirmationEmail } from '../lib/send-confirmation-email.js';
import {
  handleGetPublicBooking,
  handleSubmitWaiver,
  handleProposalResponse,
  handleRequestAddons,
  resolveInvoiceEmailRequest,
  safeInvoiceFilename,
} from './public-booking.js';
import { GoogleGenAI, Type } from '@google/genai';

const app = express();

// On Vercel every request arrives through the edge proxy, so with the default
// `trust proxy: false` Express reports the proxy's address as req.ip — the SAME
// value for every visitor. That silently collapsed rate limiting into a single
// shared bucket: strictLimiter's 10 req/min applied to ALL users combined, so a
// busy period could lock real customers out of /api/create-checkout-session.
//
// `1` trusts exactly one hop (Vercel's proxy) rather than `true`, which would
// trust the whole X-Forwarded-For chain and let a client spoof their address by
// sending their own header.
app.set('trust proxy', 1);

/**
 * FeverUp API constants
 */
const FEVERUP_API_BASE = 'https://services.feverup.com';
const FEVERUP_PARTNER_ID = '13383';
const FEVERUP_VENUE_ID = '37604';
const FEVERUP_CLIENT_VERSION = 'w.12.0.16';

const FEVERUP_COMMON_HEADERS = {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'Origin': 'https://partners.feverup.com',
    'Referer': 'https://partners.feverup.com/',
    'x-client-version': FEVERUP_CLIENT_VERSION,
    'Accept-Language': 'en',
};

/**
 * Authenticates with FeverUp's B2B API and returns a JWT token.
 */
async function feverUpLogin(username, password) {
    const loginUrl = `${FEVERUP_API_BASE}/b2b-iam/1.0/login`;
    
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            if (attempt > 0) {
                console.log(`[FeverUp] Login retry attempt ${attempt + 1}...`);
                await new Promise(r => setTimeout(r, 1000));
            }
            
            const res = await fetch(loginUrl, {
                method: 'POST',
                headers: FEVERUP_COMMON_HEADERS,
                body: JSON.stringify({ username, password }),
                signal: AbortSignal.timeout(15000),
            });
            
            if (!res.ok) {
                const errText = await res.text().catch(() => '');
                let errMessage = 'Unknown error';
                try {
                    const errData = JSON.parse(errText);
                    errMessage = errData?.error?.message || errData?.message || errData?.detail || errText;
                } catch {
                    errMessage = errText || `HTTP ${res.status}`;
                }
                console.error(`[FeverUp] Login failed (${res.status}):`, errMessage);
                throw new Error(`FeverUp login failed (${res.status}): ${errMessage}`);
            }
            
            const data = await res.json();
            const token = data?.data?.token;
            
            if (!token) {
                throw new Error('FeverUp login succeeded but no token returned');
            }
            
            return token;
        } catch (err) {
            lastError = err;
            // Don't retry on auth failures (401/403) — only retry on network/timeout errors
            if (err.message?.includes('401') || err.message?.includes('403')) {
                throw err;
            }
        }
    }
    
    throw lastError;
}

/**
 * Gets the timeslot ID for a specific date/time from FeverUp's API.
 * Returns the timeslot ID needed to look up session IDs.
 */
async function feverUpGetTimeslotId(token, planId, dateStr, timeStr) {
    // Calculate UTC date range for the full day (Dubai is UTC+4)
    const localDate = new Date(`${dateStr}T00:00:00+04:00`);
    const startUtc = new Date(localDate.getTime() - 4 * 60 * 60 * 1000);
    const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000 - 60 * 1000);
    
    const fmtDate = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}T${String(d.getUTCHours()).padStart(2,'0')}:${String(d.getUTCMinutes()).padStart(2,'0')}`;
    
    const url = `${FEVERUP_API_BASE}/b2b/partners/${FEVERUP_PARTNER_ID}/plans/${planId}/places/${FEVERUP_VENUE_ID}/time-slots/?starts_at_from=${fmtDate(startUtc)}&starts_at_to=${fmtDate(endUtc)}`;
    
    const res = await fetch(url, {
        headers: { ...FEVERUP_COMMON_HEADERS, 'Authorization': `B2bToken ${token}` },
        signal: AbortSignal.timeout(15000),
    });
    
    if (!res.ok) {
        throw new Error(`Failed to get timeslots (${res.status})`);
    }
    
    const data = await res.json();
    const timeslots = data?.data?.time_slots || [];
    
    // Find the timeslot matching our target time (starts_at is in local time like "2026-04-13T12:20")
    const targetLocalTime = `${dateStr}T${timeStr}`;
    const match = timeslots.find(ts => ts.starts_at === targetLocalTime);
    
    if (match) {
        return match.id;
    }
    
    // If no exact match, try partial match on time portion
    const partialMatch = timeslots.find(ts => ts.starts_at && ts.starts_at.includes(timeStr));
    if (partialMatch) {
        return partialMatch.id;
    }
    
    // Find nearest timeslot within 10 minutes (handles buffer offsets)
    const [tH, tM] = timeStr.split(':').map(Number);
    const targetMin = tH * 60 + tM;
    let closest = null;
    let closestDiff = Infinity;
    for (const ts of timeslots) {
        if (!ts.starts_at) continue;
        const tsTime = ts.starts_at.split('T')[1]; // e.g. "12:40"
        if (!tsTime) continue;
        const [sH, sM] = tsTime.split(':').map(Number);
        const slotMin = sH * 60 + sM;
        const diff = Math.abs(slotMin - targetMin);
        if (diff <= 10 && diff < closestDiff) {
            closest = ts;
            closestDiff = diff;
        }
    }
    if (closest) {
        console.log(`[FeverUp] No exact match for ${timeStr}, using nearest slot ${closest.starts_at} (${closestDiff}min away)`);
        return closest.id;
    }
    
    console.warn(`[FeverUp] No timeslot found for ${targetLocalTime}. Available: ${timeslots.map(ts => ts.starts_at).join(', ')}`);
    return null;
}

/**
 * Gets session IDs for a specific timeslot from the capacities summary.
 */
async function feverUpGetSessionIds(token, planId, timeslotId) {
    const url = `${FEVERUP_API_BASE}/b2b/partners/${FEVERUP_PARTNER_ID}/plans/${planId}/places/${FEVERUP_VENUE_ID}/time-slots/${timeslotId}/capacities/summary/`;
    
    const res = await fetch(url, {
        headers: { ...FEVERUP_COMMON_HEADERS, 'Authorization': `B2bToken ${token}` },
        signal: AbortSignal.timeout(15000),
    });
    
    if (!res.ok) {
        throw new Error(`Failed to get sessions (${res.status})`);
    }
    
    const data = await res.json();
    const summaries = data?.data?.session_capacity_summaries || [];
    
    return summaries.map(s => ({ id: s.session_id, sold_out: s.sold_out || false }));
}

/**
 * Blocks sessions by setting sold_out=true via PATCH.
 */
async function feverUpBlockSessions(token, planId, sessionIds) {
    if (sessionIds.length === 0) {
        console.warn('[FeverUp] No session IDs to block');
        return false;
    }
    
    const queryStr = sessionIds.map(id => `id=${id}`).join('&');
    const url = `${FEVERUP_API_BASE}/b2b/partners/${FEVERUP_PARTNER_ID}/plans/${planId}/sessions/update/?${queryStr}`;
    
    const res = await fetch(url, {
        method: 'PATCH',
        headers: { ...FEVERUP_COMMON_HEADERS, 'Authorization': `B2bToken ${token}` },
        body: JSON.stringify({ sold_out: true }),
        signal: AbortSignal.timeout(15000),
    });
    
    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Failed to block sessions (${res.status}): ${errText}`);
    }
    
    return true;
}

/**
 * Blocks FeverUp timeslots using pure HTTP API calls.
 * No browser automation needed — works instantly on Vercel serverless.
 */
async function blockFeverUpTimeslot(dateStr, timeStr, gameName, timeline = []) {
    const feverUsername = process.env.FEVER_USERNAME;
    const feverPassword = process.env.FEVER_PASSWORD;
    
    if (!feverUsername || !feverPassword) {
        console.error("[FeverUp] Missing credentials. Set FEVER_USERNAME and FEVER_PASSWORD.");
        return;
    }

    try {
        console.log(`[FeverUp] Starting block for ${dateStr} ${timeStr} (Game: ${gameName})...`);
        
        // 1. Login to get JWT token
        console.log('[FeverUp] Authenticating...');
        const token = await feverUpLogin(feverUsername, feverPassword);
        console.log('[FeverUp] Authenticated successfully.');
        
        // 2. Determine which plans/times to block
        let sessionsToBlock = [];
        
        if (!timeline || timeline.length === 0) {
            const gameLower = gameName ? gameName.toLowerCase() : "";
            const baseTime = timeStr;
            
            if (gameLower.includes("chaos") || gameLower.includes("karts")) {
                sessionsToBlock.push({ planId: '147816', time: baseTime });
            } else if (gameLower.includes("pac-man") || gameLower.includes("pacman")) {
                sessionsToBlock.push({ planId: '298751', time: baseTime });
            } else if (gameLower.includes("hyper") || gameLower.includes("tag")) {
                sessionsToBlock.push({ planId: '498560', time: baseTime });
            } else if (gameLower.includes("both") || gameLower.includes("full arena")) {
                sessionsToBlock.push({ planId: '147816', time: baseTime });
                sessionsToBlock.push({ planId: '298751', time: baseTime });
            } else {
                console.warn(`[FeverUp] Unknown game: ${gameName}. Defaulting to Chaos Karts.`);
                sessionsToBlock.push({ planId: '147816', time: baseTime });
            }
        } else {
            const timeParts = (timeStr || '09:00').split(':');
            let currentMinutes = parseInt(timeParts[0] || '9') * 60 + parseInt(timeParts[1] || '0');
            let lastStartMinutes = currentMinutes;
            
            timeline.forEach(tItem => {
                let startMin;
                if (tItem.isConcurrent) {
                    startMin = lastStartMinutes;
                } else {
                    startMin = currentMinutes;
                    lastStartMinutes = startMin;
                }
                const endMin = startMin + tItem.durationMinutes;
                if (!tItem.isConcurrent) currentMinutes = endMin;
                else currentMinutes = Math.max(currentMinutes, endMin);
                
                const lowerTitle = (tItem.title || "").toLowerCase();
                
                // Snap to FeverUp slot boundaries:
                // - Chaos Karts: 20-minute increments
                // - Pac-Man: 30-minute increments
                // - Hyper Tag: 20-minute increments
                let snappedMin = startMin;
                let slotIncrement = 20; // default
                
                if (lowerTitle.includes('pac-man') || lowerTitle.includes('pacman')) {
                    slotIncrement = 30;
                }
                
                // Round to nearest slot boundary (handles 5-min buffer offsets)
                snappedMin = Math.round(snappedMin / slotIncrement) * slotIncrement;
                
                const h = Math.floor(snappedMin / 60).toString().padStart(2, '0');
                const m = (snappedMin % 60).toString().padStart(2, '0');
                
                if (lowerTitle.includes('chaos') || lowerTitle.includes('kart')) {
                    const slotsNeeded = Math.ceil(tItem.durationMinutes / 20);
                    for (let i = 0; i < slotsNeeded; i++) {
                        const slotMin = snappedMin + (i * 20);
                        const sh = Math.floor(slotMin / 60).toString().padStart(2, '0');
                        const sm = (slotMin % 60).toString().padStart(2, '0');
                        sessionsToBlock.push({ planId: '147816', time: `${sh}:${sm}`, game: tItem.title });
                    }
                } else if (lowerTitle.includes('pac-man') || lowerTitle.includes('pacman')) {
                    const slotsNeeded = Math.ceil(tItem.durationMinutes / 30);
                    for (let i = 0; i < slotsNeeded; i++) {
                        const slotMin = snappedMin + (i * 30);
                        const sh = Math.floor(slotMin / 60).toString().padStart(2, '0');
                        const sm = (slotMin % 60).toString().padStart(2, '0');
                        sessionsToBlock.push({ planId: '298751', time: `${sh}:${sm}`, game: tItem.title });
                    }
                } else if (lowerTitle.includes('hyper') || lowerTitle.includes('tag')) {
                    const slotsNeeded = Math.ceil(tItem.durationMinutes / 20);
                    for (let i = 0; i < slotsNeeded; i++) {
                        const slotMin = snappedMin + (i * 20);
                        const sh = Math.floor(slotMin / 60).toString().padStart(2, '0');
                        const sm = (slotMin % 60).toString().padStart(2, '0');
                        sessionsToBlock.push({ planId: '498560', time: `${sh}:${sm}`, game: tItem.title });
                    }
                }
            });
            
            // Deduplicate
            const seen = new Set();
            sessionsToBlock = sessionsToBlock.filter(s => {
                const key = `${s.planId}-${s.time}`;
                return seen.has(key) ? false : (seen.add(key), true);
            });
        }

        if (sessionsToBlock.length === 0) {
            console.log(`[FeverUp] No relevant sessions to block for game: ${gameName}`);
            return;
        }
        
        // 3. Block each session via API
        let blockedCount = 0;
        let alreadyBlockedCount = 0;
        const results = [];
        for (const session of sessionsToBlock) {
            try {
                console.log(`[FeverUp] Looking up timeslot for plan ${session.planId} at ${session.time}...`);
                
                const timeslotId = await feverUpGetTimeslotId(token, session.planId, dateStr, session.time);
                if (!timeslotId) {
                    console.warn(`[FeverUp] Timeslot not found for plan ${session.planId} at ${session.time}`);
                    results.push({ plan: session.planId, time: session.time, game: session.game, status: 'not_found' });
                    continue;
                }
                console.log(`[FeverUp] Found timeslot ID: ${timeslotId}`);
                
                const sessionData = await feverUpGetSessionIds(token, session.planId, timeslotId);
                
                // Check if all sessions are already sold out
                const allSoldOut = sessionData.length > 0 && sessionData.every(s => s.sold_out);
                if (allSoldOut) {
                    console.log(`[FeverUp] ⚠️ Plan ${session.planId} at ${session.time} is already blocked (sold out)`);
                    alreadyBlockedCount++;
                    results.push({ plan: session.planId, time: session.time, game: session.game, status: 'already_blocked' });
                    continue;
                }
                
                const sessionIds = sessionData.map(s => s.id);
                console.log(`[FeverUp] Found ${sessionIds.length} session(s) to block`);
                
                const blocked = await feverUpBlockSessions(token, session.planId, sessionIds);
                if (blocked) {
                    console.log(`[FeverUp] ✅ Plan ${session.planId} at ${session.time} BLOCKED successfully!`);
                    blockedCount++;
                    results.push({ plan: session.planId, time: session.time, game: session.game, status: 'blocked' });
                }
            } catch (err) {
                console.error(`[FeverUp] Failed to block plan ${session.planId}: ${err.message}`);
                results.push({ plan: session.planId, time: session.time, game: session.game, status: 'error', error: err.message });
            }
        }
        
        console.log(`[FeverUp] Done. Blocked ${blockedCount}/${sessionsToBlock.length}, already blocked: ${alreadyBlockedCount}`);
        return { blockedCount, alreadyBlockedCount, total: sessionsToBlock.length, results };
        
    } catch (err) {
        console.error("[FeverUp] Error:", err.message);
        throw err;
    }
}

// Initialize Stripe with the secret key from the environment
// Vercel environment variables are available in process.env
const stripeKey = process.env.STRIPE_SECRET_KEY;
let stripe = null;
if (stripeKey) {
  stripe = new Stripe(stripeKey, {
    apiVersion: '2024-06-20',
    maxNetworkRetries: 3,
    httpClient: Stripe.createFetchHttpClient(),
  });
}

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (server-to-server, mobile apps, Postman)
    if (!origin) return callback(null, true);

    const allowed =
      origin === 'https://activegamesevents.com' ||
      origin === 'https://www.activegamesevents.com' ||
      origin === 'https://active-games-booking.vercel.app' ||
      /^https:\/\/active-games-booking(-[a-z0-9-]+)?\.vercel\.app$/.test(origin) ||
      origin === 'http://localhost:3000' ||
      origin === 'http://localhost:5173';

    if (allowed) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  }
}));

// Stripe webhook is handled by the dedicated /api/stripe-webhook.js serverless function.
// Do NOT add express.raw() or a webhook route here — Vercel's body parsing breaks signature verification.

// Express buffers and JSON.parses the ENTIRE body before any route, limiter or
// handler predicate runs, so this ceiling is what an unauthenticated caller can
// make the server do work for — the per-handler size checks in
// server/public-booking.js all execute strictly after the parse completes, and
// even a 429 pays the full cost.
//
// 10mb covers the largest legitimate payload with room to spare: an 8MB base64
// PDF plus 500KB of HTML on the invoice/proposal routes. Nothing else comes
// close (waiver signature data URLs cap at 500KB, one per request).
//
// In production Vercel caps request bodies around 4.5MB anyway, so 50mb was
// never reachable there — but it was real on `npm run dev` and on any
// non-Vercel host, and a limit that lies about intent is worth correcting.
app.use(express.json({ limit: '10mb' }));

// Rate limiting
//
// Key on Vercel's `x-real-ip`, which the edge proxy sets to the true client
// address and overwrites on every request — so unlike x-forwarded-for, a caller
// cannot forge it to dodge a limit. Falls back to req.ip (correct now that
// `trust proxy` is set) for local `npm run dev`, where the header is absent.
//
// ipKeyGenerator normalises IPv6 to its /64 subnet. Without it, a single client
// rotating addresses within its own prefix would get a fresh bucket per request
// and bypass the limiter entirely.
export const clientKey = (req) => {
  const realIp = req.headers['x-real-ip'];
  const ip = (typeof realIp === 'string' && realIp.trim()) || req.ip || req.socket?.remoteAddress;
  return ip ? ipKeyGenerator(ip) : 'unknown';
};

const defaultLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: { error: 'Too many requests, please try again later.' }
});

const strictLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: { error: 'Too many requests, please try again later.' }
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: { error: 'Too many requests, please try again later.' }
});

// Public customer pages fetch their booking once per load, and a corporate
// client can open the same proposal link from many people behind one NAT
// address — strictLimiter's 10/min would 429 them. 30/min keeps that working
// while still bounding ID enumeration to well below what the recency guard in
// server/public-booking.js already makes pointless.
const publicReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: { error: 'Too many requests, please try again later.' }
});

app.use('/api/public-booking', publicReadLimiter);
// Customer writes stay on the strict 10/min budget — a customer performs each of
// these once, so anything faster is abuse.
app.use('/api/submit-waiver', strictLimiter);
app.use('/api/proposal-response', strictLimiter);
app.use('/api/request-addons', strictLimiter);
app.use('/api/public-invoice-email', strictLimiter);
app.use('/api/send-proposal', strictLimiter);
app.use('/api/notify-admin', strictLimiter);
app.use('/api/create-checkout-session', strictLimiter);
app.use('/api/verify-stripe-session', strictLimiter);
app.use('/api/refund-payment', strictLimiter);
app.use('/api/gemini', aiLimiter);
app.use('/api/', defaultLimiter);

// Supabase Admin Verify Token Middleware
const verifyAdmin = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }
  const idToken = authHeader.split('Bearer ')[1];
  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(idToken);
    if (error || !user) throw error || new Error('Invalid token');
    req.user = user;
    next();
  } catch (error) {
    console.error('Error verifying Supabase token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

// Authorization layer that runs AFTER verifyAdmin. verifyAdmin only proves the
// caller is *some* signed-in Supabase user; the routes below manage OTHER staff
// accounts, so they must be limited to admins. Admins are identified either by an
// explicit `app_metadata.role === 'admin'` claim or by an email allow-list
// (ADMIN_EMAILS, comma-separated). Falls back to ADMIN_EMAIL / the owner address
// so the account owner is never locked out, while every other signed-in user is
// denied (fail-closed).
const ADMIN_EMAIL_ALLOWLIST = (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || 'events@activegames.ae')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const requireAdminRole = (req, res, next) => {
  const email = (req.user?.email || '').toLowerCase();
  const roleClaim = req.user?.app_metadata?.role;
  if (roleClaim === 'admin' || (email && ADMIN_EMAIL_ALLOWLIST.includes(email))) {
    return next();
  }
  console.warn(`[authz] User ${req.user?.email || req.user?.id || 'unknown'} denied admin action: ${req.method} ${req.originalUrl}`);
  return res.status(403).json({ error: 'Forbidden: admin privileges required.' });
};

// Setup Nodemailer transporter
let transporter = null;
if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
  transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
      },
  });
}

// API Route to block FeverUp slots only (no email) — STAFF ONLY.
// This drives the venue's live FeverUp ticketing inventory using stored partner
// credentials; leaving it unauthenticated lets anyone sabotage availability.
app.post('/api/block-slots', verifyAdmin, async (req, res) => {
    const { bookingDate, bookingTime, game, timeline } = req.body;

    if (!bookingDate || !bookingTime) {
        return res.status(400).json({ error: 'Missing required fields: bookingDate, bookingTime' });
    }

    try {
        // Pre-check: ensure FeverUp credentials are configured
        if (!process.env.FEVER_USERNAME || !process.env.FEVER_PASSWORD) {
            console.error('[FeverUp] Missing FEVER_USERNAME or FEVER_PASSWORD env vars');
            return res.status(500).json({ 
                error: 'Failed to block slots', 
                details: 'FeverUp credentials not configured on server (FEVER_USERNAME / FEVER_PASSWORD missing)' 
            });
        }

        console.log(`[FeverUp] Block-only request — date: ${bookingDate}, time: ${bookingTime}, game: ${game}, timeline items: ${(timeline || []).length}`);
        const result = await blockFeverUpTimeslot(bookingDate, bookingTime, game, timeline);
        console.log(`[FeverUp] Block-only completed:`, JSON.stringify(result));
        
        if (!result || result.total === 0) {
            return res.status(200).json({ success: true, message: 'No sessions found to block' });
        }
        
        // Check results for already-blocked sessions
        const alreadyBlocked = (result.results || []).filter(r => r.status === 'already_blocked');
        const newlyBlocked = (result.results || []).filter(r => r.status === 'blocked');
        const errors = (result.results || []).filter(r => r.status === 'error');
        const notFound = (result.results || []).filter(r => r.status === 'not_found');
        
        if (newlyBlocked.length === 0 && alreadyBlocked.length > 0) {
            return res.status(409).json({ 
                error: 'Session not available',
                message: 'Session not available — already blocked from a prior booking'
            });
        }
        
        // If some sessions had errors, include details
        if (errors.length > 0 && newlyBlocked.length === 0) {
            return res.status(500).json({ 
                error: 'Failed to block slots', 
                details: errors.map(e => `Plan ${e.plan} at ${e.time}: ${e.error}`).join('; ')
            });
        }
        
        res.status(200).json({ 
            success: true, 
            message: 'Slots blocked successfully',
            blockedCount: newlyBlocked.length,
            alreadyBlockedCount: alreadyBlocked.length,
            notFoundCount: notFound.length,
            errorCount: errors.length
        });
    } catch (err) {
        console.error('[FeverUp] Block-only error:', err.message, err.stack);
        res.status(500).json({ error: 'Failed to block slots', details: err.message });
    }
});

// API Route to send proposal
// STAFF ONLY. This takes a client-supplied `to`, so leaving it open made it a
// relay from the company mailbox. It was previously unauthenticated because the
// public post-payment flow and the customer "Email Invoice" button both called
// it; neither does any more — payment confirmation emails are sent server-side
// by /api/proposal-response and verify-stripe-session, and customer invoices go
// through /api/public-invoice-email, which resolves the recipient from the DB.
app.post('/api/send-proposal', verifyAdmin, async (req, res) => {
    const { to, subject, htmlContent, pdfBase64, pdfFilename } = req.body;

    if (!to || !htmlContent) {
        return res.status(400).json({ error: 'Missing required fields: to, htmlContent' });
    }

    // Kept as defence in depth behind verifyAdmin (see the note on the route
    // above): exactly ONE syntactically-valid recipient — no commas, semicolons,
    // angle brackets or newlines — which blocks header injection and
    // multi-recipient spamming even from an authenticated caller, plus bounded
    // payload sizes.
    //
    // A previous version of this comment claimed the endpoint "cannot require
    // staff auth without breaking customer confirmation emails". That stopped
    // being true when the customer paths moved server-side, and the route has
    // required verifyAdmin since. Removed because a stale rationale is worse
    // than none: it invited someone to drop the auth to "fix" a customer flow
    // that no longer calls this.
    const recipient = String(to).trim();
    const singleEmailRe = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
    if (!singleEmailRe.test(recipient)) {
        return res.status(400).json({ error: 'Invalid recipient address.' });
    }
    if (typeof htmlContent !== 'string' || htmlContent.length > 500_000) {
        return res.status(400).json({ error: 'Invalid or oversized email content.' });
    }
    if (subject != null && (typeof subject !== 'string' || subject.length > 300 || /[\r\n]/.test(subject))) {
        return res.status(400).json({ error: 'Invalid email subject.' });
    }
    // The public invoice endpoint has always capped its attachment; this one
    // never did, so it was the single route that genuinely rode the global body
    // limit all the way up. Same 8MB ceiling, for the same reason.
    if (pdfBase64 != null && (typeof pdfBase64 !== 'string' || pdfBase64.length > 8_000_000)) {
        return res.status(400).json({ error: 'Invalid or oversized attachment.' });
    }

    if (!transporter) {
        return res.status(500).json({ error: 'Email server is not configured. Missing EMAIL_USER or EMAIL_PASS in environment.' });
    }

    const mailOptions = {
        from: `"Events Team" <${process.env.EMAIL_USER}>`,
        to: recipient,
        subject: subject || 'Your Booking Proposal',
        html: htmlContent,
    };

    // Attach PDF if provided. Same filename treatment as the public endpoint:
    // charset-stripped and extension-pinned, so the name cannot disagree with
    // the contentType below (plenty of mail clients dispatch on extension).
    if (pdfBase64 && pdfFilename) {
        mailOptions.attachments = [
            {
                filename: safeInvoiceFilename(pdfFilename),
                content: Buffer.from(pdfBase64, 'base64'),
                contentType: 'application/pdf',
            },
        ];
    }

    try {
        const info = await transporter.sendMail(mailOptions);
        
        // Trigger FeverUp bot — MUST await on Vercel serverless, otherwise the function
        // dies the instant res.json() is called and the bot never completes.
        console.log(`[FeverUp] Received proposal data — bookingDate: ${req.body.bookingDate}, bookingTime: ${req.body.bookingTime}, game: ${req.body.game}, timeline items: ${(req.body.timeline || []).length}`);
        if (req.body.bookingDate && req.body.bookingTime) {
            console.log(`[FeverUp] Triggering bot for ${req.body.bookingDate} ${req.body.bookingTime}...`);
            try {
                await blockFeverUpTimeslot(req.body.bookingDate, req.body.bookingTime, req.body.game, req.body.timeline);
                console.log(`[FeverUp] Bot completed successfully.`);
            } catch (botErr) {
                console.error("[FeverUp] Bot error (non-fatal):", botErr);
            }
        } else {
            console.warn(`[FeverUp] Bot NOT triggered — missing bookingDate or bookingTime in request body. Keys received: ${Object.keys(req.body).join(', ')}`);
        }

        res.status(200).json({ success: true, messageId: info.messageId });
    } catch (error) {
        console.error('Error sending email:', error);
        res.status(500).json({ error: 'Failed to send email', details: error.message });
    }
});

// API Route to notify admin/team
app.post('/api/notify-admin', async (req, res) => {
    const { subject, htmlContent } = req.body;

    if (!htmlContent) {
        return res.status(400).json({ error: 'Missing required field: htmlContent' });
    }

    if (!transporter) {
        return res.status(500).json({ error: 'Email server is not configured. Missing EMAIL_USER or EMAIL_PASS in environment.' });
    }

    const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER || 'events@activegames.ae';

    const mailOptions = {
        from: `"Events System" <${process.env.EMAIL_USER}>`,
        to: adminEmail,
        subject: subject || 'System Notification',
        html: htmlContent,
    };

    try {
        const info = await transporter.sendMail(mailOptions);
        res.status(200).json({ success: true, messageId: info.messageId });
    } catch (error) {
        console.error('Error sending admin notification email:', error);
        res.status(500).json({ error: 'Failed to send admin notification email', details: error.message });
    }
});


// Public customer pages read their booking through here rather than hitting
// Supabase with the anon key. See server/public-booking.js for the guards.
app.get('/api/public-booking', handleGetPublicBooking);
app.post('/api/submit-waiver', handleSubmitWaiver);
app.post('/api/proposal-response', handleProposalResponse);
app.post('/api/request-addons', handleRequestAddons);

// Customer "Email Invoice" button. Unlike /api/send-proposal the recipient is
// resolved from the booking row, never from the request — which is what lets
// /api/send-proposal require staff auth below.
app.post('/api/public-invoice-email', async (req, res) => {
  try {
    const resolved = await resolveInvoiceEmailRequest(req.body);
    if (resolved.error) return res.status(resolved.status).json({ error: resolved.error });
    if (!transporter) return res.status(500).json({ error: 'Email server is not configured.' });

    const { pdfBase64, pdfFilename, bookingId } = req.body;
    // `html` comes from resolveInvoiceEmailRequest, which builds it from the
    // booking row. Deliberately NOT req.body.htmlContent: this route is
    // unauthenticated and sends from the company's SPF/DKIM-aligned mailbox, so
    // relaying caller markup made it a phishing primitive aimed at that
    // booking's real customer.
    const mailOptions = {
      from: `"Events Team" <${process.env.EMAIL_USER}>`,
      to: resolved.recipient,
      subject: `Invoice for Booking #${String(bookingId).toUpperCase()}`,
      html: resolved.html,
    };
    if (pdfBase64 && pdfFilename) {
      mailOptions.attachments = [{
        filename: safeInvoiceFilename(pdfFilename),
        content: Buffer.from(pdfBase64, 'base64'),
        contentType: 'application/pdf',
      }];
    }
    await transporter.sendMail(mailOptions);
    console.log(`[public-invoice-email] Sent invoice for ${bookingId}`);
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[public-invoice-email] Send failed:', err?.message);
    return res.status(500).json({ error: 'Could not send the invoice' });
  }
});

// The calendar feed is gated by CALENDAR_FEED_TOKEN (api/calendar-feed.js),
// which is server-side only — the browser cannot build a working subscription
// URL by itself, so the Sync Calendar button was handing Google a URL that 401s.
// Staff ask for the real URL here, authenticated, and never see the token in
// any bundled asset.
app.get('/api/calendar-feed-url', verifyAdmin, (req, res) => {
  const token = process.env.CALENDAR_FEED_TOKEN;
  if (!token) {
    console.error('[calendar-feed-url] CALENDAR_FEED_TOKEN is not configured.');
    return res.status(500).json({ error: 'Calendar feed is not configured.' });
  }
  const host = req.headers.host || 'activegamesevents.com';
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  return res.status(200).json({
    url: `${protocol}://${host}/api/calendar-feed?token=${encodeURIComponent(token)}`,
  });
});

// API Route to create Stripe checkout session
app.post('/api/create-checkout-session', async (req, res) => {
  try {
    const { booking, finalPrice, paymentType = 'deposit', amountToPay } = req.body;

    if (!booking || !finalPrice) {
      return res.status(400).json({ error: 'Missing required fields: booking, finalPrice' });
    }

    if (!stripeKey) {
      return res.status(500).json({ error: 'Stripe secret key not configured', details: 'STRIPE_SECRET_KEY environment variable is missing' });
    }

    // SECURITY: this endpoint is called by unauthenticated public pages, so the
    // client-supplied `finalPrice` cannot be trusted — a tampered request could
    // otherwise set an arbitrarily low deposit. Resolve the authoritative price
    // from the database and compute the deposit from that. Fall back to the
    // client value only when the booking isn't persisted yet (brand-new).
    let authoritativeTotal = null;
    let authoritativePaid = 0;
    try {
      if (booking?.id) {
        const { data: dbBooking } = await supabaseAdmin
          .from('bookings')
          .select('proposalData, totalPrice, transactions')
          .eq('id', booking.id)
          .single();
        if (dbBooking) {
          authoritativeTotal = dbBooking?.proposalData?.finalPrice ?? dbBooking?.totalPrice ?? null;
          const txs = Array.isArray(dbBooking?.transactions) ? dbBooking.transactions : [];
          const paid = txs.filter((t) => t?.type === 'payment').reduce((s, t) => s + (Number(t?.amount) || 0), 0);
          const refunded = txs.filter((t) => t?.type === 'refund').reduce((s, t) => s + (Number(t?.amount) || 0), 0);
          authoritativePaid = Math.max(0, paid - refunded);
        }
      }
    } catch (lookupErr) {
      console.warn('[create-checkout] Could not load authoritative booking price:', lookupErr?.message);
    }

    let unitAmount = 0;
    let productName = '';
    let productDescription = '';

    if (paymentType === 'balance') {
        // Never trust the client-supplied amountToPay. When the authoritative
        // total + payments can be resolved from the DB, cap the charge at the real
        // outstanding balance so a tampered request can't inflate the amount or
        // misrepresent it under the "Remaining Balance" label. Fall back to the
        // client value only for bookings not yet persisted server-side.
        let trustedAmount = Number(amountToPay);
        if (authoritativeTotal != null && authoritativeTotal > 0) {
            const outstanding = Math.max(0, authoritativeTotal - authoritativePaid);
            if (outstanding <= 0) {
                return res.status(400).json({ error: 'No outstanding balance to pay for this booking.' });
            }
            // Allow a 0.5 AED tolerance for rounding; anything outside [0, outstanding]
            // (including non-numeric / tampered input) is replaced with the server value.
            if (!Number.isFinite(trustedAmount) || trustedAmount <= 0 || trustedAmount > outstanding + 0.5) {
                console.warn(`[create-checkout] Client amountToPay (${amountToPay}) out of range for booking ${booking.id} (outstanding=${outstanding}) — using server value.`);
                trustedAmount = outstanding;
            }
        }
        if (!Number.isFinite(trustedAmount) || trustedAmount <= 0) {
            return res.status(400).json({ error: 'Missing or invalid amountToPay for balance payment' });
        }
        unitAmount = Math.round(trustedAmount * 100);
        productName = `Remaining Balance: ${booking.experience === 'Both' ? 'Full Arena' : booking.experience}`;
        productDescription = `Balance payment for ${booking.customer?.name || 'Guest'} on ${booking.date} at ${booking.time} (${booking.groupSize} Guests).`;
    } else {
        // Calculate 30% deposit from the SERVER-side authoritative total when
        // available; only fall back to the client value for unpersisted bookings.
        const trustedTotal = (authoritativeTotal != null && authoritativeTotal > 0)
          ? authoritativeTotal
          : finalPrice;
        if (authoritativeTotal != null && Number(finalPrice) < authoritativeTotal * 0.99) {
          console.warn(`[create-checkout] Client finalPrice (${finalPrice}) is below DB total (${authoritativeTotal}) for booking ${booking.id} — using DB total.`);
        }
        const depositAmount = Math.ceil(trustedTotal * 0.3 / 5) * 5;
        unitAmount = Math.round(depositAmount * 100);
        productName = `30% Deposit: ${booking.experience === 'Both' ? 'Full Arena' : booking.experience}`;
        productDescription = `Booking deposit for ${booking.customer?.name || 'Guest'} on ${booking.date} at ${booking.time} (${booking.groupSize} Guests). Total: AED ${trustedTotal}`;
    }

    const host = req.headers.host || 'activegamesevents.com';
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const baseUrl = `${protocol}://${host}`;

    console.log('Creating Stripe session:', { unitAmount, currency: 'aed', experience: booking.experience, paymentType });

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'aed',
            product_data: {
              name: productName,
              description: productDescription,
            },
            unit_amount: unitAmount,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      metadata: {
        bookingId: booking.id,
        paymentType: paymentType,
      },
      success_url: `${baseUrl}/?action=stripe_success&bookingId=${booking.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?action=stripe_cancel`,
    });

    console.log('Stripe session created:', session.id);
    res.json({ url: session.url });
  } catch (error) {
    console.error('Stripe error:', {
      type: error.type,
      code: error.code,
      message: error.message,
      statusCode: error.statusCode,
      raw: error.raw?.message
    });
    res.status(500).json({ 
      error: `Stripe issue: ${error.message}`, 
      details: error.message,
      type: error.type || 'unknown',
      code: error.code || 'unknown'
    });
  }
});

/**
 * Record a paid Stripe session against its booking.
 *
 * Extracted from the /api/verify-stripe-session route so it can be tested. That
 * route and api/stripe-webhook.js are the two paths that fulfil the same Stripe
 * event, they race each other by design (Stripe fires the webhook as the browser
 * is redirected), and neither had any coverage at all -- including when the
 * record_stripe_payment idempotency fix changed both. Exported for tests only;
 * the route below is still the sole caller in production.
 *
 * Returns { fulfilled, fulfillmentError } and never throws: a fulfilment failure
 * must not turn the customer's success page into an error, because the webhook
 * is a second chance at the same write.
 */
export async function fulfilStripeSession(session, cardDetails = {}) {
  const { cardLast4, cardExpMonth, cardExpYear, cardBrand } = cardDetails;
  // Server-side Supabase Fulfillment (using Admin client)
  let fulfilled = false;
  let fulfillmentError = null;
  try {
    // Prefer bookingId from session metadata (most reliable), fallback to URL parsing
    const bookingId = session.metadata?.bookingId || (() => {
      if (session.success_url) {
        try {
          const url = new URL(session.success_url);
          return url.searchParams.get('bookingId');
        } catch (e) { return null; }
      }
      return null;
    })();

    console.log('[verify-stripe] bookingId:', bookingId, '(from metadata:', !!session.metadata?.bookingId, ') supabaseAdmin:', !!supabaseAdmin);

    if (bookingId && supabaseAdmin) {
      const { data: b, error } = await supabaseAdmin.from('bookings').select('*').eq('id', bookingId).single();
      
      const paymentIntentId = (typeof session.payment_intent === 'object' ? session.payment_intent.id : session.payment_intent) || '';
      const paymentDate = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();

      const newTx = {
        id: `tx-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        type: 'payment',
        amount: session.amount_total / 100,
        method: 'Payment Link',
        note: 'Stripe Checkout Payment',
        date: paymentDate,
        stripePaymentIntentId: paymentIntentId,
        ...(cardLast4 && { cardLast4 }),
        ...(cardExpMonth && { cardExpMonth }),
        ...(cardExpYear && { cardExpYear }),
        ...(cardBrand && { cardBrand }),
      };

      if (b && !error) {
        const existingTxs = b.transactions || [];

        // This is a candidate read, not the authoritative dedup check: the
        // stripe-webhook.js delivery for the same session can win the race to
        // record it first. The real guard is record_stripe_payment()'s atomic
        // row-locked check below.
        if (paymentIntentId && existingTxs.some(tx => tx.stripePaymentIntentId === paymentIntentId)) {
          console.log(`[verify-stripe] Transaction for PI ${paymentIntentId} already exists (stale read), skipping duplicate`);
          fulfilled = true; // Already recorded — still counts as fulfilled
        } else {
          const nextTxs = [...existingTxs, newTx];

          let d = 0, p = 0, r = 0;
          nextTxs.forEach(tx => {
              if (tx.type === 'discount') d += tx.amount;
              if (tx.type === 'payment') p += tx.amount;
              if (tx.type === 'refund') r += tx.amount;
          });

          const basePrice = (b.proposalData && b.proposalData.finalPrice) ? b.proposalData.finalPrice : (b.totalPrice || 0);
          const adjustedTotal = Math.max(0, basePrice - d);
          const netPayments = p - r;
          const remaining = Math.max(0, adjustedTotal - netPayments);

          const newLog = {
            date: paymentDate,
            time: new Date().toTimeString().split(' ')[0].substring(0, 5),
            user: 'System',
            action: 'Booking Confirmed'
          };

          // record_stripe_payment() re-checks the dedup condition itself, inside
          // a row lock, against whatever is ACTUALLY committed at that instant —
          // not this handler's possibly-stale earlier read. If the webhook
          // already recorded this exact payment_intent, this returns zero rows
          // rather than overwriting that write. See the migration
          // (20260803000001_stripe_fulfilment_idempotency.sql) for why a plain
          // check-then-update here can't do this safely.
          const { data: rpcRows, error: updateError } = await supabaseAdmin.rpc('record_stripe_payment', {
            p_booking_id: bookingId,
            p_payment_intent_id: paymentIntentId || null,
            p_transactions: nextTxs,
            p_deposit: p,
            p_remaining_payment: remaining,
            p_confirmed_date: paymentDate,
            p_activity_log: [...(b.activityLog || []), newLog],
          });

          if (!updateError) {
            fulfilled = true;
            const applied = rpcRows?.[0]?.applied === true;
            if (!applied) {
              console.log(`[verify-stripe] PI ${paymentIntentId} already recorded (lock-verified), skipping`);
            } else {
              console.log(`[verify-stripe] ✅ Server-side fulfillment SUCCESS for booking ${bookingId}. Amount: AED ${newTx.amount}, PI: ${paymentIntentId}`);

              // Send confirmation email if this is the first confirmation.
              // previous_status comes from the SAME locked read that guarded the
              // write above, not a stale pre-lock snapshot.
              const previousStatus = rpcRows[0].previous_status;
              if (previousStatus !== 'confirmed') {
                console.log(`[verify-stripe] Booking was '${previousStatus}' — sending confirmation email...`);
                try {
                  const emailResult = await sendServerConfirmationEmail(b);
                  console.log(`[verify-stripe] Email result:`, JSON.stringify(emailResult));
                } catch (emailErr) {
                  console.error(`[verify-stripe] ❌ Email send failed (non-fatal):`, emailErr.message);
                }
              }
            }
          } else {
            console.error(`[verify-stripe] ❌ Update failed for booking ${bookingId}:`, updateError);
            fulfillmentError = updateError.message || 'Update to Supabase failed';
          }
        }
      } else {
        console.error(`[verify-stripe] Booking document ${bookingId} NOT FOUND in Supabase or error occurred:`, error);
        fulfillmentError = 'Booking not found in database';
      }
    } else {
      console.error('[verify-stripe] Cannot fulfill: bookingId=' + (bookingId || 'null') + ', supabaseAdmin=' + (!!supabaseAdmin));
      fulfillmentError = !bookingId ? 'Could not extract bookingId' : 'Admin database not available';
    }
  } catch (ffErr) {
    console.error('[verify-stripe] ❌ Server-side fulfillment FAILED:', ffErr.message || ffErr);
    fulfillmentError = ffErr.message || 'Unknown fulfillment error';
  }
  return { fulfilled, fulfillmentError };
}

// API Route to verify Stripe session
app.get('/api/verify-stripe-session', async (req, res) => {
  try {
    const { session_id } = req.query;
    console.log('[verify-stripe] Called with session_id:', session_id);
    if (!session_id) return res.status(400).json({ error: 'Missing session_id' });
    if (!stripeKey) {
      console.error('[verify-stripe] STRIPE_SECRET_KEY not configured');
      return res.status(500).json({ error: 'Stripe secret key not configured' });
    }
    
    const session = await stripe.checkout.sessions.retrieve(session_id, {
      expand: ['payment_intent.payment_method'],
    });
    console.log('[verify-stripe] Session retrieved:', session.id, 'status:', session.payment_status, 'amount:', session.amount_total);

    // SECURITY: only fulfil PAID sessions. This endpoint is unauthenticated and
    // create-checkout-session is public, so without this check an attacker could
    // create a session, never pay, then call this endpoint to record a phantom
    // payment and auto-confirm the booking for free. Stripe sets payment_status
    // to 'paid' only after funds are actually captured.
    if (session.payment_status !== 'paid') {
      console.warn(`[verify-stripe] Session ${session.id} is not paid (payment_status='${session.payment_status}') — refusing to fulfil.`);
      return res.status(200).json({
        success: false,
        paid: false,
        payment_status: session.payment_status,
        amount: session.amount_total ? session.amount_total / 100 : 0,
      });
    }

    // Extract card details from expanded payment method
    let cardLast4 = null;
    let cardExpMonth = null;
    let cardExpYear = null;
    let cardBrand = null;

    try {
      const pi = session.payment_intent;
      if (pi && typeof pi === 'object' && pi.payment_method) {
        const pm = pi.payment_method;
        if (typeof pm === 'object' && pm.card) {
          cardLast4 = pm.card.last4 || null;
          cardExpMonth = pm.card.exp_month || null;
          cardExpYear = pm.card.exp_year || null;
          cardBrand = pm.card.brand || null;
        }
      }
    } catch (cardErr) {
      console.error('[verify-stripe] Error extracting card details:', cardErr);
    }
    
    // Fulfilment lives in fulfilStripeSession (above) so it can be tested.
    const { fulfilled, fulfillmentError } = await fulfilStripeSession(session, {
      cardLast4, cardExpMonth, cardExpYear, cardBrand,
    });
    
    const paymentIntentId = typeof session.payment_intent === 'object' ? session.payment_intent.id : session.payment_intent;

    const responsePayload = {
      paymentIntentId,
      amount: session.amount_total / 100,
      fulfilled,
      ...(fulfillmentError && { fulfillmentError }),
      ...(cardLast4 && { cardLast4 }),
      ...(cardExpMonth && { cardExpMonth }),
      ...(cardExpYear && { cardExpYear }),
      ...(cardBrand && { cardBrand }),
    };
    console.log('[verify-stripe] Response:', JSON.stringify(responsePayload));
    res.json(responsePayload);
  } catch (error) {
    console.error('[verify-stripe] ❌ CRITICAL ERROR:', error.message || error);
    res.status(500).json({ error: 'Failed to verify session', details: error.message, fulfilled: false });
  }
});

// API Route to refund payment — STAFF ONLY. Issuing Stripe refunds is a
// privileged financial operation; it must never be callable unauthenticated.
app.post('/api/refund-payment', verifyAdmin, async (req, res) => {
  try {
    const { paymentIntentId, amount } = req.body;
    if (!paymentIntentId || !amount) {
      return res.status(400).json({ error: 'Missing paymentIntentId or amount' });
    }
    if (!stripeKey) return res.status(500).json({ error: 'Stripe secret key not configured' });
    
    const refund = await stripe.refunds.create({
      payment_intent: paymentIntentId,
      amount: Math.round(amount * 100),
    });

    // Retrieve card details from the original payment intent
    let cardLast4 = null, cardExpMonth = null, cardExpYear = null, cardBrand = null;
    try {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId, {
        expand: ['payment_method'],
      });
      if (pi.payment_method && typeof pi.payment_method === 'object' && pi.payment_method.card) {
        const card = pi.payment_method.card;
        cardLast4 = card.last4 || null;
        cardExpMonth = card.exp_month || null;
        cardExpYear = card.exp_year || null;
        cardBrand = card.brand || null;
      }
    } catch (cardErr) {
      console.error('Error fetching card details for refund:', cardErr);
    }

    res.json({ 
      success: true, 
      refundId: refund.id,
      cardLast4,
      cardExpMonth,
      cardExpYear,
      cardBrand
    });
  } catch (error) {
    console.error('Error issuing Stripe refund:', error);
    res.status(500).json({ error: 'Failed to issue refund', details: error.message });
  }
});

// API Route to list users
app.get('/api/users', verifyAdmin, requireAdminRole, async (req, res) => {
  try {
    const { data: listUsersResult, error: listError } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
    if (listError) throw listError;
    const users = listUsersResult.users.map(record => {
      const firstName = record.user_metadata?.first_name || '';
      const lastName = record.user_metadata?.last_name || '';
      return {
        uid: record.id,
        email: record.email,
        firstName,
        lastName,
        creationTime: record.created_at,
        lastSignInTime: record.last_sign_in_at,
      };
    });
    res.json(users);
  } catch (error) {
    console.error('Error listing users:', error);
    res.status(500).json({ error: 'Failed to list users', details: error.message });
  }
});

// API Route to create a user
app.post('/api/users', verifyAdmin, requireAdminRole, async (req, res) => {
  const { email, password, firstName, lastName } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const displayName = `${firstName || ''} ${lastName || ''}`.trim();
    const { data: userRecord, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        display_name: displayName,
      },
      // Stamped at creation so every account carries it from the start.
      //
      // app_metadata (unlike user_metadata) cannot be edited by the user
      // themselves, which is what makes it usable as an authorization signal.
      // It is also baked into the JWT at issuance, so a policy that reads it
      // only sees the value a token was minted with — which is why this has to
      // be set on CREATE rather than backfilled later for new accounts.
      //
      // The bookings RLS policies are still `TO authenticated USING (true)`;
      // this claim is the prerequisite for narrowing them to staff. See
      // supabase/migrations/*_scope_bookings_rls_to_staff.sql.staged.
      app_metadata: { role: 'staff' },
    });
    if (createError) throw createError;
    res.json({ success: true, uid: userRecord.user.id, email: userRecord.user.email });
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({ error: 'Failed to create user', details: error.message });
  }
});

// API Route to update a user
app.put('/api/users/:uid', verifyAdmin, requireAdminRole, async (req, res) => {
  const { uid } = req.params;
  const { email, password, firstName, lastName } = req.body;

  try {
    const updateParams = {};
    if (email) updateParams.email = email;
    if (password) updateParams.password = password;
    
    if (firstName !== undefined || lastName !== undefined) {
      const { data: userRes, error: getError } = await supabaseAdmin.auth.admin.getUserById(uid);
      if (getError) throw getError;
      const user = userRes.user;
      
      const currentFn = user.user_metadata?.first_name || '';
      const currentLn = user.user_metadata?.last_name || '';
      
      const newFn = firstName !== undefined ? firstName : currentFn;
      const newLn = lastName !== undefined ? lastName : currentLn;
      
      const displayName = `${newFn} ${newLn}`.trim();
      updateParams.user_metadata = {
        first_name: newFn,
        last_name: newLn,
        display_name: displayName,
      };
    }

    if (Object.keys(updateParams).length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(uid, updateParams);
    if (updateError) throw updateError;
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ error: 'Failed to update user', details: error.message });
  }
});

// API Route to delete a user
app.delete('/api/users/:uid', verifyAdmin, requireAdminRole, async (req, res) => {
  const { uid } = req.params;
  
  // Prevent deleting oneself
  if (req.user.id === uid) {
    return res.status(400).json({ error: "Cannot delete your own account while logged in." });
  }

  try {
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(uid);
    if (deleteError) throw deleteError;
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Failed to delete user', details: error.message });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        message: 'Active Games API is running',
        timestamp: new Date().toISOString(),
        env: {
            stripe: !!process.env.STRIPE_SECRET_KEY,
            email: !!process.env.EMAIL_USER,
            gemini: !!process.env.GEMINI_API_KEY
        }
    });
});

// API Route to proxy Gemini calls securely
// Staff-only: proxies to the paid Gemini API key. Only reached from the staff
// TimelineView, so it is gated on a valid Supabase session to prevent anonymous
// cost-abuse of the key. (Rate-limited by aiLimiter above as a second layer.)
app.post('/api/gemini/generate', verifyAdmin, async (req, res) => {
    const { model, contents, config } = req.body;
    
    if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'Gemini API is missing configuration.' });
    }
    
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const response = await ai.models.generateContent({
            model: model || 'gemini-1.5-flash',
            contents,
            config
        });
        
        res.json({ text: response.text });
    } catch (error) {
        console.error('Gemini API Error:', error);
        res.status(error.status || 500).json({ 
            error: 'Failed to generate content', 
            details: error.message || error.toString() 
        });
    }
});

// ─── Stripe Webhook ──────────────────────────────────────────────────────────
// Handled by /api/stripe-webhook.js (dedicated serverless function with raw body access).
// Do NOT add an Express route here — Vercel's body parsing breaks Stripe signature verification.

export default app;
