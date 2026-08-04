import nodemailer from 'nodemailer';
import { buildLeadOpsContext, withLeadOpsLogs, writeLeadOpsSideTables } from './lead-ops-support.js';
import { mergeIncomingRevioBooking, normalizeRevioInstagramLead } from './revio-instagram-lead.utils.js';

function getWebhookSecret(req, body) {
  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
  return (
    req.headers['x-revio-secret'] ||
    req.headers['x-webhook-secret'] ||
    req.headers['revio_secret'] ||
    req.query?.secret ||
    body?.secret ||
    body?.webhook_secret ||
    bearer
  );
}

function getConfiguredSecret() {
  return process.env.REVIO_WEBHOOK_SECRET || process.env.WEBHOOK_SECRET || process.env.CHATBASE_SECRET;
}

function getSupabaseConfig() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://hvbmovuqgiaedwncctxx.supabase.co';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const key = (serviceRoleKey && serviceRoleKey.startsWith('ey') ? serviceRoleKey : null)
    || process.env.VITE_SUPABASE_ANON_KEY
    || process.env.SUPABASE_ANON_KEY;

  if (!key) {
    throw new Error('Missing Supabase API key');
  }

  return { url, key };
}

async function supabaseRequest(path, options = {}) {
  const { url, key } = getSupabaseConfig();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Supabase REST ${res.status}: ${text}`);
    }
    const body = text ? JSON.parse(text) : null;
    return body;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function findExistingBooking(id) {
  const rows = await supabaseRequest(`bookings?id=eq.${encodeURIComponent(id)}&select=*`, {
    method: 'GET',
  });
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function writeBooking(booking, exists) {
  if (exists) {
    await supabaseRequest(`bookings?id=eq.${encodeURIComponent(booking.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(booking),
    });
    return 'updated';
  }

  await supabaseRequest('bookings', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([booking]),
  });
  return 'created';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function sendLeadEmail(booking, action) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn('[revio-instagram-lead] Email skipped: EMAIL_USER/EMAIL_PASS missing');
    return null;
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });

  const to = process.env.REVIO_LEAD_EMAIL || process.env.ADMIN_EMAIL || process.env.EMAIL_USER || 'events@activegames.ae';
  const subject = `${action === 'created' ? 'New' : 'Updated'} Instagram event lead: ${booking.customer?.name || booking.id}`;
  const html = `
    <h2>${escapeHtml(subject)}</h2>
    <p><strong>Customer:</strong> ${escapeHtml(booking.customer?.name || 'Unknown')}</p>
    <p><strong>Phone:</strong> ${escapeHtml(booking.customer?.telephone || 'Not provided')}</p>
    <p><strong>Email:</strong> ${escapeHtml(booking.customer?.email || 'Not provided')}</p>
    <p><strong>Event:</strong> ${escapeHtml(booking.eventType)} · ${escapeHtml(booking.experience)} · ${escapeHtml(booking.groupSize)} pax</p>
    <p><strong>Date/time:</strong> ${escapeHtml(booking.date || 'Not provided')} ${escapeHtml(booking.time || '')}</p>
    <p><strong>Estimated value:</strong> AED ${escapeHtml(booking.totalPrice || 0)}</p>
    <p><strong>Booking ID:</strong> ${escapeHtml(booking.id)}</p>
    <pre style="white-space: pre-wrap; font-family: sans-serif;">${escapeHtml(booking.specialNotes || '')}</pre>
  `;

  const info = await transporter.sendMail({
    from: `"Active Games CRM" <${process.env.EMAIL_USER}>`,
    to,
    subject,
    html,
  });

  return info.messageId;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const configuredSecret = getConfiguredSecret();
    if (!configuredSecret) {
      return res.status(500).json({ error: 'Webhook secret is not configured' });
    }

    const incomingSecret = getWebhookSecret(req, body);
    if (!incomingSecret || incomingSecret !== configuredSecret) {
      console.warn('[revio-instagram-lead] Unauthorized webhook attempt');
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const normalized = normalizeRevioInstagramLead(body);
    if (!normalized.create) {
      return res.status(200).json({
        success: true,
        ignored: true,
        reason: normalized.ignoreReason,
        message: 'Webhook received but not inserted because it is not an event CRM lead.',
      });
    }

    const existing = await findExistingBooking(normalized.booking.id);
    const bookingToWrite = existing
      ? mergeIncomingRevioBooking(existing, normalized.booking)
      : normalized.booking;
    const leadOpsContext = buildLeadOpsContext(bookingToWrite, {
      channel: 'Instagram',
      sourceThreadId: normalized.booking.id,
      inboundMessage: normalized.messageText || bookingToWrite.specialNotes || '',
    });
    const bookingWithLeadOps = withLeadOpsLogs(bookingToWrite, leadOpsContext);

    const action = await writeBooking(bookingWithLeadOps, Boolean(existing));
    await writeLeadOpsSideTables(getSupabaseConfig(), bookingWithLeadOps, leadOpsContext, body);
    let emailMessageId = null;
    try {
      emailMessageId = await sendLeadEmail(bookingWithLeadOps, action);
    } catch (emailError) {
      console.error('[revio-instagram-lead] Email send failed (non-fatal):', emailError.message);
    }

    return res.status(200).json({
      success: true,
      action,
      id: bookingWithLeadOps.id,
      source: bookingWithLeadOps.source,
      customerName: bookingWithLeadOps.customer?.name,
      eventType: bookingWithLeadOps.eventType,
      experience: bookingWithLeadOps.experience,
      groupSize: bookingWithLeadOps.groupSize,
      firstResponseDueAt: leadOpsContext.firstResponseDueAt,
      replyDraft: leadOpsContext.replyDraft,
      emailSent: Boolean(emailMessageId),
    });
  } catch (error) {
    console.error('[revio-instagram-lead] error:', error);
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
}
