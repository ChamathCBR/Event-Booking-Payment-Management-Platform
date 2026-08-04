import crypto from 'crypto';
import nodemailer from 'nodemailer';
import {
  calculateTotalPrice,
  cleanTemplateValue,
  mapInquirySource,
  parseDate,
} from './webhook-inquiry.js';
import { buildLeadOpsContext, withLeadOpsLogs, writeLeadOpsSideTables } from './lead-ops-support.js';

const ALLOWED_ORIGINS = new Set([
  'https://activegames.ae',
  'https://www.activegames.ae',
  'https://chaoskarts.ae',
  'https://www.chaoskarts.ae',
  'https://pacmanlive.ae',
  'https://www.pacmanlive.ae',
  'https://pac-manlive.ae',
  'https://www.pac-manlive.ae',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:4173',
]);

function normalizeKey(key) {
  return String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(body, keys) {
  const wanted = new Set(keys.map(normalizeKey));
  for (const [key, value] of Object.entries(body || {})) {
    if (wanted.has(normalizeKey(key)) && value !== undefined && value !== null && value !== '') {
      return cleanTemplateValue(value);
    }
  }
  return undefined;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getOrigin(req) {
  const origin = req.headers.origin;
  if (origin) return origin;
  const referer = req.headers.referer || req.headers.referrer || '';
  try {
    return referer ? new URL(referer).origin : '';
  } catch {
    return '';
  }
}

function acceptsHtml(req) {
  return String(req.headers.accept || '').includes('text/html');
}

function setCorsHeaders(req, res) {
  const origin = getOrigin(req);
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function parseBody(req) {
  const body = req.body || {};
  if (typeof body === 'string') {
    return Object.fromEntries(new URLSearchParams(body));
  }
  return body;
}

function unwrapFormspreeBody(body) {
  if (!isPlainObject(body)) return body;
  if (!isPlainObject(body.submission)) return body;

  const { _date: submittedAt, ...submission } = body.submission;

  return {
    ...submission,
    formspree_form_id: body.form,
    formspree_keys: Array.isArray(body.keys) ? body.keys.join(', ') : undefined,
    formspree_submitted_at: submittedAt,
  };
}

function mentionsPacMan(value) {
  return /\bpac[\s-]?man(?:\s*live)?\b/.test(value);
}

function normalizeExperience(value, eventType) {
  const lower = String(value || '').toLowerCase();
  if (lower.includes('hyper')) return 'Hyper Tag';
  if (mentionsPacMan(lower)) return 'Pac-Man Live';
  if (lower.includes('both') || lower.includes('galaxy') || lower.includes('all')) return 'Both';
  if (lower.includes('chaos') || lower.includes('immersive duo')) return 'Chaos Karts';
  return eventType === 'Corporate' ? 'Chaos Karts' : 'Chaos Karts';
}

function normalizeEventType(value, landingPage) {
  const lower = `${value || ''} ${landingPage || ''}`.toLowerCase();
  if (lower.includes('school') || lower.includes('field trip')) return 'School';
  if (lower.includes('corporate') || lower.includes('team building') || lower.includes('company') || lower.includes('brand')) return 'Corporate';
  if (lower.includes('venue') || lower.includes('private hire') || lower.includes('book out')) return 'Venue Book Out';
  return 'Birthday';
}

function parseNumber(value, fallback = 1) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = String(value || '').match(/\d+/);
  return match ? Number(match[0]) : fallback;
}

function getDubaiDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function buildTrackingNotes(tracking) {
  const entries = [
    ['utm_source', tracking.utmSource],
    ['utm_medium', tracking.utmMedium],
    ['utm_campaign', tracking.utmCampaign],
    ['utm_content', tracking.utmContent],
    ['utm_term', tracking.utmTerm],
    ['ad_id', tracking.adId],
    ['adset_id', tracking.adsetId],
    ['campaign_id', tracking.campaignId],
    ['landing_page', tracking.landingPage],
    ['referrer', tracking.referrer],
  ].filter(([, value]) => value);

  return entries.length
    ? entries.map(([label, value]) => `${label}: ${value}`).join('\n')
    : '';
}

function resolveWebsiteInquirySource(sourceValue, tracking) {
  const explicitSource = cleanTemplateValue(sourceValue);
  const utmSource = String(tracking.utmSource || '').toLowerCase();
  const utmMedium = String(tracking.utmMedium || '').toLowerCase();
  const referrer = String(tracking.referrer || '').toLowerCase();

  if (utmSource.includes('instagram') || referrer.includes('instagram.com')) return 'Instagram';
  if (utmSource.includes('google') || referrer.includes('google.')) return 'Google Search';
  if (utmSource.includes('facebook') || utmSource.includes('fb') || utmSource.includes('meta') || referrer.includes('facebook.com') || /paid_social/.test(utmMedium)) return 'Facebook';

  return mapInquirySource(explicitSource || 'Website Form', {}, {
    source: explicitSource || 'Website Form',
    utm_source: tracking.utmSource,
    utm_medium: tracking.utmMedium,
    provider: tracking.referrer,
  });
}

const EVENT_DATE_FIELDS = [
  'Preferred Date',
  'Preferred Event Date',
  'Event Date',
  'Booking Date',
  'Party Date',
  'Date',
  'date',
  'preferredDate',
  'eventDate',
  'bookingDate',
  'partyDate',
  'eventDay',
  'when',
  'When is the event?',
];

const EVENT_TIME_FIELDS = [
  'Preferred Time',
  'Preferred Event Time',
  'Event Time',
  'Booking Time',
  'Party Time',
  'Time',
  'time',
  'preferredTime',
  'eventTime',
  'bookingTime',
  'partyTime',
];

function makeId(body, now = new Date()) {
  const stableParts = [
    getField(body, ['Email', 'Work Email', 'email']),
    getField(body, ['Phone', 'Telephone', 'phone', 'mobile', 'phone_number', 'phoneNumber']),
    getField(body, EVENT_DATE_FIELDS),
    getField(body, ['Message', 'Brief', 'message', 'notes', 'textarea']),
  ].filter(Boolean).join('|');

  const raw = stableParts || `${now.toISOString()}|${Math.random()}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 7).toUpperCase();
}

function getSupabaseConfig() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://hvbmovuqgiaedwncctxx.supabase.co';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const key = (serviceRoleKey && serviceRoleKey.startsWith('ey') ? serviceRoleKey : null)
    || process.env.VITE_SUPABASE_ANON_KEY
    || process.env.SUPABASE_ANON_KEY;

  if (!key) throw new Error('Missing Supabase API key');
  return { url, key };
}

async function insertBooking(booking) {
  const { url, key } = getSupabaseConfig();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch(`${url}/rest/v1/bookings`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify([booking]),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      if (res.status === 409 || text.includes('duplicate key')) return 'duplicate';
      throw new Error(`Supabase REST ${res.status}: ${text}`);
    }
    return 'created';
  } finally {
    clearTimeout(timeoutId);
  }
}

async function sendNotification(booking) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) return null;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });

  const to = process.env.WEBSITE_LEAD_EMAIL || process.env.ADMIN_EMAIL || process.env.EMAIL_USER || 'events@activegames.ae';
  const subject = `New ${booking.source} website inquiry: ${booking.customer?.name || booking.id}`;
  const text = [
    `Customer: ${booking.customer?.name || 'Unknown'}`,
    `Phone: ${booking.customer?.telephone || 'Not provided'}`,
    `Email: ${booking.customer?.email || 'Not provided'}`,
    `Event: ${booking.eventType} / ${booking.experience} / ${booking.groupSize} pax`,
    `Date/time: ${booking.date || 'Not provided'} ${booking.time || ''}`,
    `Estimated value: AED ${booking.totalPrice || 0}`,
    '',
    booking.specialNotes || '',
  ].join('\n');

  const info = await transporter.sendMail({
    from: `"Active Games CRM" <${process.env.EMAIL_USER}>`,
    to,
    subject,
    text,
  });

  return info.messageId;
}

function buildBookingFromWebsiteForm(body, req, now = new Date()) {
  const tracking = {
    utmSource: getField(body, ['utm_source', 'utmSource']),
    utmMedium: getField(body, ['utm_medium', 'utmMedium']),
    utmCampaign: getField(body, ['utm_campaign', 'utmCampaign']),
    utmContent: getField(body, ['utm_content', 'utmContent']),
    utmTerm: getField(body, ['utm_term', 'utmTerm']),
    adId: getField(body, ['ad_id', 'adId']),
    adsetId: getField(body, ['adset_id', 'adsetId']),
    campaignId: getField(body, ['campaign_id', 'campaignId']),
    referrer: getField(body, ['referrer', 'referer']) || req.headers.referer || req.headers.referrer,
    landingPage: getField(body, ['landing_page', 'landingPage', 'url', 'pageUrl']) || req.headers.referer || '',
  };
  const source = resolveWebsiteInquirySource(getField(body, ['source', 'inquirySource', 'leadSource']) || 'Website Form', tracking);
  const landingPage = tracking.landingPage || '';
  const eventType = normalizeEventType(getField(body, [
    'Event Type',
    'eventType',
    'event',
    'What are you celebrating?',
    'What do you what to celebrate?',
    'What do you want to celebrate?',
  ]), landingPage);
  const packageName = getField(body, ['Package', 'package']) || '';
  const experience = normalizeExperience(getField(body, ['Experience', 'experience', 'Game', 'game']) || packageName, eventType);
  const groupSize = parseNumber(getField(body, ['Estimated Guests', 'Group Size', 'guests', 'pax', 'groupSize', 'number_people', 'numberPeople']), 1);
  const totalPrice = calculateTotalPrice({ priceSelection: eventType === 'Corporate' ? 'Custom' : undefined }, eventType, experience, groupSize);
  const message = getField(body, ['Message', 'Brief', 'message', 'notes', 'textarea']) || '';
  const eventDateRaw = getField(body, EVENT_DATE_FIELDS) || '';
  const eventTimeRaw = getField(body, EVENT_TIME_FIELDS) || '';
  const trackingNotes = buildTrackingNotes(tracking);
  const sourceContext = [
    packageName ? `Package / offer: ${packageName}` : null,
    getField(body, ['experience', 'Experience']) ? `Experience: ${getField(body, ['experience', 'Experience'])}` : null,
    getField(body, ['formspree_form_id']) ? `Formspree form: ${getField(body, ['formspree_form_id'])}` : null,
    getField(body, ['formspree_submitted_at']) ? `Formspree submitted at: ${getField(body, ['formspree_submitted_at'])}` : null,
    getField(body, ['Indicative Budget']) ? `Indicative budget: ${getField(body, ['Indicative Budget'])}` : null,
    trackingNotes,
    message ? `Message: ${message}` : null,
  ].filter(Boolean).join('\n');

  return {
    id: makeId(body, now),
    createdAt: now.toISOString(),
    inquiryReceivedDate: now.toISOString(),
    customer: {
      name: getField(body, ['Parent Name', 'Name', 'Full Name', 'name', 'contact_person', 'contactPerson']) || 'Website Lead',
      email: getField(body, ['Email', 'Work Email', 'email']) || '',
      telephone: getField(body, ['Phone', 'Telephone', 'phone', 'mobile', 'phone_number', 'phoneNumber']) || '',
    },
    celebrantName: getField(body, ['Celebrant Name', 'Birthday Star Name']) || '',
    celebrantAge: parseNumber(getField(body, ['Birthday Star Age', 'Celebrant Age', 'age']), '') || '',
    celebrantGender: '',
    companyName: getField(body, ['Company or School', 'Company', 'School', 'companyName', 'company', 'school']) || '',
    corporatePackage: '',
    priceSelection: '',
    venueBookingName: '',
    venueBookingType: '',
    bookedHours: 0,
    pricePerHour: 0,
    pricePerPerson: groupSize > 0 && totalPrice > 0 ? totalPrice / groupSize : 0,
    date: parseDate(eventDateRaw) || '',
    time: eventTimeRaw,
    eventType,
    groupSize,
    experience,
    source,
    totalPrice,
    deposit: 0,
    remainingPayment: totalPrice,
    status: 'inquiry',
    timeline: [],
    transactions: [],
    specialNotes: sourceContext,
    activityLog: [{
      id: `log-${now.getTime()}-${crypto.randomBytes(4).toString('hex')}`,
      date: now.toISOString(),
      user: 'Website',
      action: 'Website Inquiry Created',
      details: `New ${eventType} inquiry via ${source}. Landing page: ${tracking.landingPage || 'unknown'}`,
    }],
    waivers: [],
  };
}

export default async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.headers['x-hook-secret']) {
    res.setHeader('x-hook-secret', req.headers['x-hook-secret']);
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const origin = getOrigin(req);
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }

    const body = unwrapFormspreeBody(parseBody(req));
    if (body._honey) {
      return res.status(200).json({ success: true, ignored: true, reason: 'honeypot' });
    }

    const booking = buildBookingFromWebsiteForm(body, req);
    if (!booking.customer?.telephone && !booking.customer?.email) {
      return res.status(400).json({ error: 'Phone or email is required' });
    }

    const leadOpsContext = buildLeadOpsContext(booking, {
      channel: booking.source,
      sourceThreadId: booking.id,
      inboundMessage: booking.specialNotes || '',
    });
    const bookingWithLeadOps = withLeadOpsLogs(booking, leadOpsContext);

    const action = await insertBooking(bookingWithLeadOps);
    await writeLeadOpsSideTables(getSupabaseConfig(), bookingWithLeadOps, leadOpsContext, body);
    let emailSent = false;
    try {
      emailSent = Boolean(await sendNotification(bookingWithLeadOps));
    } catch (emailError) {
      console.error('[website-inquiry] notification failed (non-fatal):', emailError.message);
    }

    if (acceptsHtml(req)) {
      res.statusCode = 303;
      res.setHeader('Location', 'https://activegames.ae/thank-you.html');
      return res.end();
    }

    return res.status(200).json({
      success: true,
      action,
      id: bookingWithLeadOps.id,
      source: bookingWithLeadOps.source,
      eventType: bookingWithLeadOps.eventType,
      firstResponseDueAt: leadOpsContext.firstResponseDueAt,
      replyDraft: leadOpsContext.replyDraft,
      emailSent,
    });
  } catch (error) {
    console.error('[website-inquiry] error:', error);
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
}

export { buildBookingFromWebsiteForm };
