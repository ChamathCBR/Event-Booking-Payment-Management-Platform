import crypto from 'node:crypto';

// Direct REST API calls used instead of supabase-admin client to avoid connection hangs

export function parseDate(dateStr) {
  if (!dateStr) return null;
  // Strip time component if present (e.g., "4/30/2026 19:00:00")
  const dateOnly = dateStr.split(' ')[0];
  const parts = dateOnly.split(/[\/\-]/);
  if (parts.length === 3) {
    const a = parseInt(parts[0], 10);
    const b = parseInt(parts[1], 10);
    const c = parseInt(parts[2], 10);
    if (/^\d{4}$/.test(parts[0])) {
      // YYYY-MM-DD (ISO format)
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    if (/^\d{4}$/.test(parts[2])) {
      // Two possible formats: DD/MM/YYYY or M/D/YYYY
      // If second part > 12, it must be a day → format is M/D/YYYY (US / Google Sheets)
      if (b > 12) {
        return `${parts[2]}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
      }
      // If first part > 12, it must be a day → format is DD/MM/YYYY
      if (a > 12) {
        return `${parts[2]}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
      }
      // Ambiguous (both ≤12) — assume DD/MM/YYYY (regional default for UAE)
      return `${parts[2]}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    }
  }
  const d = new Date(dateStr);
  if (!isNaN(d.valueOf())) {
    return d.toISOString().split('T')[0];
  }
  return null;
}

export function mapExperience(exp) {
  if (!exp) return 'Chaos Karts';
  const lowerExp = exp.toLowerCase().trim();
  if (lowerExp.includes('hyper')) return 'Hyper Tag';
  if (lowerExp.includes('both')) return 'Both';
  if (lowerExp.includes('pac-man') || lowerExp.includes('pacman')) return 'Pac-Man Live';
  if (lowerExp.includes('chaos')) return 'Chaos Karts';
  return 'Chaos Karts';
}

// Pricing constants (AED) – must match lib/pricingHelper.ts
const PRICING = {
  'Chaos Karts': 330,
  'Pac-Man Live': 330,
  'Hyper Tag': 180,
  'Both': 330,
};

/**
 * Calculate totalPrice from booking fields, mirroring the logic in store.ts.
 * Falls back to the explicitly provided totalPrice only if it's a positive number.
 */
export function calculateTotalPrice(body, eventType, experience, groupSize) {
  // If the caller already provided a valid positive totalPrice, honour it
  if (typeof body.totalPrice === 'number' && body.totalPrice > 0) {
    return body.totalPrice;
  }

  if (eventType === 'Corporate' || (eventType === 'Venue Book Out' && body.venueBookingType === 'Corporate')) {
    let pricePerPerson = PRICING[experience] || 330;
    if (body.priceSelection === 'Custom' && typeof body.customPrice === 'number') {
      pricePerPerson = body.customPrice;
    } else if (body.priceSelection && body.priceSelection !== 'Custom') {
      pricePerPerson = parseInt(body.priceSelection, 10) || 330;
    } else if (typeof body.pricePerPerson === 'number' && body.pricePerPerson > 0) {
      pricePerPerson = body.pricePerPerson;
    }
    return pricePerPerson * groupSize;
  }

  if (eventType === 'Venue Book Out') {
    const hours = typeof body.bookedHours === 'number' ? body.bookedHours : 0;
    const rate = typeof body.pricePerHour === 'number' ? body.pricePerHour : 0;
    return hours * rate;
  }

  // Birthday / default (birthday celebrant is free)
  let pricePerPerson = (typeof body.pricePerPerson === 'number' && body.pricePerPerson > 0)
    ? body.pricePerPerson
    : (PRICING[experience] || 330);

  // Birthday Hyper Tag is 190/person (override base 180)
  if ((eventType === 'Birthday' || (eventType === 'Venue Book Out' && body.venueBookingType === 'Birthday')) && experience === 'Hyper Tag' && !(typeof body.pricePerPerson === 'number' && body.pricePerPerson > 0)) {
    pricePerPerson = 190;
  }

  // Birthday celebrant is free for all experiences
  const billableCount = (eventType === 'Birthday' || (eventType === 'Venue Book Out' && body.venueBookingType === 'Birthday')) ? Math.max(0, groupSize - 1) : groupSize;
  return pricePerPerson * billableCount;
}

/**
 * Strip Chatbase template placeholders like {{variable_name}} → empty string.
 * Also strips values that are just whitespace.
 */
export function cleanTemplateValue(val) {
  if (val === undefined || val === null) return undefined;
  if (typeof val === 'string') {
    // Remove unresolved {{...}} template strings
    const cleaned = val.replace(/\{\{[^}]*\}\}/g, '').trim();
    return cleaned || undefined;
  }
  // If a number field got a template string like "{{group_size}}", parseInt returns NaN
  if (typeof val === 'number' && isNaN(val)) return undefined;
  return val;
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function normalizeKey(key) {
  return String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function setIfEmpty(target, key, value) {
  if (value === undefined || value === null || value === '') return;
  if (target[key] === undefined || target[key] === null || target[key] === '') {
    target[key] = value;
  }
}

function mergeDefaults(target, defaults) {
  if (!isPlainObject(defaults)) return target;

  Object.entries(defaults).forEach(([key, value]) => {
    setIfEmpty(target, key, value);
  });

  return target;
}

function getSafeQueryDefaults(query = {}) {
  const safe = {};
  if (!isPlainObject(query)) return safe;

  Object.entries(query).forEach(([key, value]) => {
    const normalizedKey = normalizeKey(key);
    if (['secret', 'webhooksecret', 'chatbasesecret', 'token'].includes(normalizedKey)) return;
    safe[key] = Array.isArray(value) ? value.find(Boolean) : value;
  });

  return safe;
}

function mergeFieldArray(target, fields) {
  if (!Array.isArray(fields)) return;

  fields.forEach((field) => {
    if (!isPlainObject(field)) return;

    const key = field.name || field.key || field.label || field.question || field.title || field.field_name;
    const rawValue = field.value ?? field.answer ?? field.text ?? field.response ?? field.values;
    const value = Array.isArray(rawValue) ? rawValue.filter(Boolean).join(', ') : rawValue;

    if (key) setIfEmpty(target, key, value);
  });
}

function mergeNestedPrimitives(target, obj, depth = 0) {
  if (!isPlainObject(obj) || depth > 5) return;

  Object.entries(obj).forEach(([key, value]) => {
    if (value === undefined || value === null) return;

    if (Array.isArray(value)) {
      mergeFieldArray(target, value);
      value.forEach(item => mergeNestedPrimitives(target, item, depth + 1));
      return;
    }

    if (isPlainObject(value)) {
      mergeNestedPrimitives(target, value, depth + 1);
      return;
    }

    setIfEmpty(target, key, value);
  });
}

export function getFieldValue(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;

  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== '') return obj[k];
    const normalizedK = normalizeKey(k);
    for (const objKey of Object.keys(obj)) {
      if (normalizeKey(objKey) === normalizedK) {
        const val = obj[objKey];
        if (val !== undefined && val !== '') return val;
      }
    }
  }
  return undefined;
}

export function mapInquirySource(sourceValue, rawBody = {}, body = {}) {
  const candidates = [
    sourceValue,
    body.source,
    body.inquirySource,
    body.platform,
    body.channel,
    body.socialPlatform,
    body.utm_source,
    body.medium,
    body.provider,
    rawBody?.event?.channel,
    rawBody?.event?.data?.platform,
    rawBody?.entry?.[0]?.changes?.[0]?.value?.platform,
  ].filter(Boolean).map(v => String(v).toLowerCase());

  if (candidates.some(v => v.includes('instagram') || v === 'ig')) return 'Instagram';
  if (candidates.some(v => v.includes('facebook') || v.includes('fb'))) return 'Facebook';
  if (candidates.some(v => v.includes('whatsapp') || v.includes('wa.me'))) return 'WhatsApp';
  if (candidates.some(v => v.includes('google sheet') || v.includes('spreadsheet'))) return 'Google Sheet';
  if (candidates.some(v => v.includes('google'))) return 'Google Search';
  if (candidates.some(v => v.includes('email'))) return 'Email';
  if (candidates.some(v => v.includes('phone') || v.includes('call'))) return 'Phone';
  if (candidates.some(v => v.includes('walk'))) return 'Walk-in';
  if (candidates.some(v => v.includes('website') || v.includes('form'))) return 'Website Form';
  if (candidates.some(v => v.includes('friend') || v.includes('word'))) return 'Friends / Word of Mouth';
  if (candidates.some(v => v.includes('outbound') || v.includes('revio'))) return 'Outbound Reach';

  return 'Google Sheet';
}

function sanitizeId(id) {
  const cleaned = cleanTemplateValue(id);
  if (cleaned === undefined) return undefined;
  const str = String(cleaned).trim().replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-');
  return str.slice(0, 80) || undefined;
}

function formatNoteValue(value) {
  const cleaned = cleanTemplateValue(value);
  if (cleaned === undefined) return undefined;

  if (typeof cleaned === 'string') return cleaned;
  if (typeof cleaned === 'number' || typeof cleaned === 'boolean') return String(cleaned);

  if (Array.isArray(cleaned)) {
    const values = cleaned
      .map((item) => {
        if (typeof item === 'string') return cleanTemplateValue(item);
        if (!isPlainObject(item)) return undefined;
        return cleanTemplateValue(item.text || item.message || item.content || item.body || item.value || item.answer);
      })
      .filter(Boolean);
    return values.length > 0 ? values.join('\n') : undefined;
  }

  if (isPlainObject(cleaned)) {
    const directText = cleanTemplateValue(cleaned.text || cleaned.message || cleaned.content || cleaned.body || cleaned.summary);
    if (directText) return directText;

    try {
      return JSON.stringify(cleaned);
    } catch (error) {
      return undefined;
    }
  }

  return undefined;
}

export function buildSpecialNotes(body, rawBody = {}) {
  const getField = getFieldValue;
  const notes = [];
  const seen = new Set();
  const addNote = (value) => {
    const formatted = formatNoteValue(value);
    if (!formatted) return;
    const trimmed = formatted.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    notes.push(trimmed);
  };

  [
    ['notes', 'note', 'specialNotes', 'special_notes', 'comments'],
    ['conversationSummary', 'conversation_summary', 'summary'],
    ['textarea', 'brief', 'description', 'details'],
    ['message', 'content', 'lastMessage', 'last_message', 'latestMessage', 'latest_message'],
    ['conversation', 'messages', 'thread', 'chatHistory', 'chat_history', 'transcript'],
  ].forEach((keys) => addNote(getField(body, keys)));

  addNote(rawBody?.event?.data?.content);
  addNote(rawBody?.event?.data?.message);
  addNote(rawBody?.event?.data?.conversation_summary);
  addNote(rawBody?.event?.data?.conversationSummary);

  return notes.join('\n\n').slice(0, 5000);
}

function stableHash(value, length = 16) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, length);
}

function normalizeIdentity(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizePhone(value) {
  const raw = String(value || '').trim();
  let normalized = raw.replace(/[^\d+]/g, '').replace(/^00/, '+');
  const digits = normalized.replace(/\D/g, '');

  if (!normalized.startsWith('+') && digits.length > 0) {
    normalized = `+${digits}`;
  }

  // UAE local mobile numbers are often entered as 05xxxxxxxx.
  if (/^\+0?5\d{8}$/.test(normalized)) {
    normalized = normalized.replace(/^\+0?/, '+971');
  }

  return normalized;
}

function hasValue(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

function getSourceEventId(rawBody, body, getField) {
  return sanitizeId(getField(body, [
    'sourceEventId',
    'source_event_id',
    'bookingId',
    'inquiryId',
    'leadId',
    'lead_id',
    'revioLeadId',
    'revio_lead_id',
    'contactId',
    'contact_id',
    'chat_id',
    'conversationId',
    'conversation_id',
    'eventId',
    'event_id',
    'message_id',
    'submission_id',
    'leadgen_id',
    'id',
  ])) ||
    sanitizeId(rawBody?.event?.id) ||
    sanitizeId(rawBody?.entry?.[0]?.changes?.[0]?.value?.leadgen_id) ||
    `payload-${stableHash(rawBody)}`;
}

export function buildCanonicalInquiryId({
  sourceEventId,
  inquirySource,
  customerEmail,
  customerPhone,
  customerName,
  eventDate,
  eventType,
  experience,
  groupSize,
  inboundMessage,
}) {
  const emailIdentity = normalizeIdentity(customerEmail);
  const phoneIdentity = normalizePhone(customerPhone);
  const nameIdentity = normalizeIdentity(customerName);
  const usableNameIdentity = nameIdentity && !/unknown customer|check webhook logs|unknown$/i.test(nameIdentity)
    ? `name:${nameIdentity}`
    : '';
  const identity = emailIdentity || phoneIdentity || usableNameIdentity;

  // Cross-channel dedupe: when we know who the customer is and the event date,
  // use that business identity instead of provider-specific submission IDs.
  if (identity && eventDate) {
    return stableHash({
      identity,
      eventDate,
      eventType,
      experience,
      groupSize: Number(groupSize) || '',
    }, 7).toUpperCase();
  }

  if (identity && inboundMessage) {
    return stableHash({
      identity,
      eventType,
      experience,
      message: String(inboundMessage).slice(0, 240),
    }, 7).toUpperCase();
  }

  const fallback = sanitizeId(`${inquirySource || 'source'}-${sourceEventId}`);
  return fallback ? fallback.slice(0, 7).toUpperCase() : stableHash({ sourceEventId, inquirySource }, 7).toUpperCase();
}

function buildCustomerIdentity(customerName, customerEmail, customerPhone) {
  return {
    name: customerName || '',
    email: normalizeIdentity(customerEmail),
    phone: normalizePhone(customerPhone),
  };
}

function getSupabaseConfig() {
  const isProductionRuntime = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const isValidJwt = serviceRoleKey && serviceRoleKey.startsWith('ey');
  if (isProductionRuntime && !isValidJwt) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY must be set to a Supabase service_role JWT for webhook inquiry writes.');
  }
  // Never hardcode a real key in source, even the anon key — read from env only.
  const SUPABASE_KEY = (isValidJwt ? serviceRoleKey : null) || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error('Missing Supabase URL or API key for webhook inquiry writes. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) — see .env.example.');
  }
  return { SUPABASE_URL, SUPABASE_KEY, isValidJwt };
}

async function restRequest(config, table, { method = 'POST', query = '', body, prefer = 'return=minimal', timeoutMs = 25000 } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${config.SUPABASE_URL}/rest/v1/${table}${query}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'apikey': config.SUPABASE_KEY,
        'Authorization': `Bearer ${config.SUPABASE_KEY}`,
        ...(prefer ? { 'Prefer': prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = text;
    }

    if (!response.ok) {
      const error = new Error(`Supabase REST error ${response.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
      error.status = response.status;
      error.body = data;
      throw error;
    }

    return { response, data };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function safeInsertOptional(config, table, row) {
  try {
    await restRequest(config, table, {
      method: 'POST',
      body: [row],
      prefer: 'return=minimal',
      timeoutMs: 8000,
    });
    return true;
  } catch (error) {
    console.warn(`[webhook-inquiry] Optional ${table} write skipped:`, error.message);
    return false;
  }
}

function extractInboundMessage(body, getField) {
  return cleanTemplateValue(getField(body, [
    'notes',
    'note',
    'message',
    'content',
    'lastMessage',
    'last_message',
    'conversationSummary',
    'conversation_summary',
    'comments',
    'body',
    'text',
  ])) || '';
}

export function generateFirstResponseDraft(booking) {
  const customerName = booking.customer?.name || 'there';
  const eventDate = booking.date ? ` for ${booking.date}` : '';
  const eventTime = booking.time ? ` at ${booking.time}` : '';
  const eventDetails = `${booking.eventType || 'event'}${eventDate}${eventTime}`.trim();
  const pax = booking.groupSize ? ` for ${booking.groupSize} guests` : '';

  return [
    `Hi ${customerName}, thanks for reaching out to Active Games.`,
    `We received your ${eventDetails}${pax}.`,
    'The team will check availability and send the best package options shortly.',
    'If there is a preferred time, budget, or any special request, please send it through so we can include it in the proposal.',
  ].join(' ');
}

function buildQualityCheck(inboundMessage, draftResponse) {
  const questionCount = (String(inboundMessage || '').match(/\?/g) || []).length;
  const missingCustomerMessage = !String(inboundMessage || '').trim();
  const shortDraft = String(draftResponse || '').trim().length < 80;

  const reviewReasons = [];
  if (questionCount > 0) reviewReasons.push(`${questionCount} customer question(s) need staff review`);
  if (missingCustomerMessage) reviewReasons.push('No customer message captured');
  if (shortDraft) reviewReasons.push('Draft response is too short');

  return {
    confidence: reviewReasons.length === 0 ? 'staff_review' : 'needs_review',
    reviewReasons,
  };
}

function buildLog(id, action, details, sourceEventId) {
  return {
    id: `log-${stableHash({ id, action, details, sourceEventId }, 20)}`,
    date: new Date().toISOString(),
    user: 'System',
    action,
    details,
  };
}

function mergeActivityLog(existingLogs = [], incomingLogs = []) {
  const seen = new Set();
  return [...existingLogs, ...incomingLogs].filter((log) => {
    const key = log.id || `${log.date}|${log.user}|${log.action}|${log.details}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mergeNotes(existingNotes, incomingNotes) {
  const existing = String(existingNotes || '').trim();
  const incoming = String(incomingNotes || '').trim();
  if (!incoming) return existing;
  if (!existing) return incoming;
  if (existing.includes(incoming)) return existing;
  return `${existing}\n\n${incoming}`;
}

function mergeExistingBooking(existing, incoming) {
  const merged = { ...existing };
  Object.entries(incoming).forEach(([key, value]) => {
    if (!hasValue(merged[key]) && hasValue(value)) {
      merged[key] = value;
    }
  });

  merged.customer = {
    ...(existing.customer || {}),
    ...Object.fromEntries(Object.entries(incoming.customer || {}).filter(([, value]) => hasValue(value))),
  };
  merged.specialNotes = mergeNotes(existing.specialNotes, incoming.specialNotes);
  merged.activityLog = mergeActivityLog(existing.activityLog || [], incoming.activityLog || []);
  merged.transactions = hasValue(existing.transactions) ? existing.transactions : incoming.transactions;
  merged.timeline = hasValue(existing.timeline) ? existing.timeline : incoming.timeline;
  merged.waivers = hasValue(existing.waivers) ? existing.waivers : incoming.waivers;
  merged.createdAt = existing.createdAt || incoming.createdAt;
  merged.inquiryReceivedDate = existing.inquiryReceivedDate || incoming.inquiryReceivedDate;
  merged.status = existing.status || incoming.status;
  return merged;
}

async function fetchExistingBooking(config, id) {
  const query = `?id=eq.${encodeURIComponent(id)}&select=*`;
  const { data } = await restRequest(config, 'bookings', {
    method: 'GET',
    query,
    prefer: '',
    timeoutMs: 12000,
  });
  return Array.isArray(data) ? data[0] || null : null;
}

async function saveBooking(config, booking) {
  const existing = await fetchExistingBooking(config, booking.id);
  const bookingToSave = existing ? mergeExistingBooking(existing, booking) : booking;

  if (existing) {
    await restRequest(config, 'bookings', {
      method: 'PATCH',
      query: `?id=eq.${encodeURIComponent(booking.id)}`,
      body: bookingToSave,
      prefer: 'return=minimal',
    });
    return { duplicate: true, booking: bookingToSave };
  }

  await restRequest(config, 'bookings', {
    method: 'POST',
    body: [bookingToSave],
    prefer: 'return=minimal',
  });
  return { duplicate: false, booking: bookingToSave };
}

/**
 * Chatbase sometimes wraps the payload in a nested object.  
 * Try to find the actual booking data wherever it may be.
 */
export function extractPayload(rawBody) {
  if (!rawBody || typeof rawBody !== 'object') return {};

  // Handle array payload (common in Make/Zapier Google Sheets triggers)
  if (Array.isArray(rawBody) && rawBody.length > 0) {
    return extractPayload(rawBody[0]);
  }

  // If body directly has customer data, use it
  if (rawBody.customer || rawBody.eventType || rawBody.groupSize) {
    return rawBody;
  }

  // Check common wrapper keys Chatbase may use
  const wrapperKeys = ['data', 'message', 'messages', 'payload', 'body', 'content'];
  for (const key of wrapperKeys) {
    if (rawBody[key] && typeof rawBody[key] === 'object' && !Array.isArray(rawBody[key])) {
      if (rawBody[key].customer || rawBody[key].eventType || rawBody[key].groupSize) {
        return rawBody[key];
      }
    }
  }

  // If it's a single string value, try parsing it as JSON
  const keys = Object.keys(rawBody);
  if (keys.length === 1 && typeof rawBody[keys[0]] === 'string') {
    try {
      const parsed = JSON.parse(rawBody[keys[0]]);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) { /* not JSON, ignore */ }
  }

  // Revio/Instagram/Meta-style payloads are often nested under event.data,
  // lead/contact objects, or form field arrays. Merge primitive fields from
  // the nested payload so the existing field-mapping logic can consume them.
  const normalized = {};
  mergeNestedPrimitives(normalized, rawBody);

  const metaLeadValue = rawBody?.entry?.[0]?.changes?.[0]?.value;
  if (metaLeadValue) mergeNestedPrimitives(normalized, metaLeadValue);

  return Object.keys(normalized).length > 0 ? normalized : rawBody;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const rawBody = req.body || {};
    console.log('[webhook-inquiry] Raw payload received:', JSON.stringify(rawBody, null, 2));
    console.log('[webhook-inquiry] Raw headers:', JSON.stringify(req.headers, null, 2));
    console.log('[webhook-inquiry] Query params:', JSON.stringify(req.query, null, 2));

    // Extract the actual data object (handles Chatbase wrapping and array payloads).
    // Query params are safe defaults for systems like Revio where the webhook
    // action may only allow a URL, not a custom JSON body.
    const queryDefaults = extractPayload(getSafeQueryDefaults(req.query || {}));
    const body = mergeDefaults(extractPayload(rawBody), queryDefaults);
    console.log('[webhook-inquiry] Extracted payload:', JSON.stringify(body, null, 2));

    const secret = req.headers['chatbase_secret'] || req.headers['x-webhook-secret'] || req.query?.secret || rawBody?.secret || rawBody?.webhook_secret || body?.secret || body?.webhook_secret;
    if (!secret || (secret !== process.env.CHATBASE_SECRET && secret !== process.env.WEBHOOK_SECRET)) {
      console.warn('[webhook-inquiry] REJECTED: Unauthorized. Secret mismatch or missing.');
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Helper to find a field by possible names (case-insensitive, ignoring spaces)
    const getField = getFieldValue;



    const fName = cleanTemplateValue(getField(body, ['firstName', 'first', 'first_name', 'givenName'])) || '';
    const lName = cleanTemplateValue(getField(body, ['lastName', 'last', 'surname', 'last_name', 'familyName'])) || '';
    const combinedName = (fName && lName) ? `${fName} ${lName}` : (fName || lName || '');

    // Clean all values (strips {{template}} strings)
    let customerName = cleanTemplateValue(body.customer?.name) || combinedName || cleanTemplateValue(getField(body, ['name', 'customerName', 'fullName', 'full_name', 'clientName', 'leadName', 'contactName', 'contactPerson', 'firstAndLastName', 'contact_person', 'attendee_name', 'senderName', 'sender_name', 'username', 'instagramUsername', 'instagram_username', 'igUsername', 'First and Last Name'])) || '';
    const customerEmail = cleanTemplateValue(body.customer?.email) || cleanTemplateValue(getField(body, ['email', 'emailAddress', 'email_address', 'customerEmail', 'contactEmail', 'mail', 'Email'])) || '';
    const customerPhone = cleanTemplateValue(body.customer?.telephone || body.customer?.phone) || cleanTemplateValue(getField(body, ['telephone', 'phone', 'phoneNumber', 'phone_number', 'mobile', 'mobileNumber', 'mobile_number', 'contactNumber', 'contact_number', 'whatsapp', 'contact', 'Phone Number'])) || '';

    if (!customerName && customerEmail) {
      customerName = customerEmail; // Default name to email if missing but email exists
    }

    if (!customerName && customerPhone) {
      customerName = customerPhone; // Phone-only Instagram leads still need a visible row
    }

    // Validate at minimum a customer name or email is provided (Relaxed for debugging Apps Script)
    if (!customerName && !customerEmail) {
      console.warn('[webhook-inquiry] Warning: No customer name or email provided. Using fallback.', { received: rawBody });
      customerName = 'Unknown Customer (Check Webhook Logs)';
    }

    // Parse Event Type
    const rawEventType = cleanTemplateValue(getField(body, ['eventType', 'event_type', 'event', 'occasion', 'whatDoYouWantToCelebrate', 'whatDoYouWhatToCelebrate'])) || '';
    let eventType = 'Birthday';
    if (rawEventType) {
      const lowerEvent = rawEventType.toLowerCase();
      if (lowerEvent.includes('corporate') || lowerEvent.includes('company')) {
        eventType = 'Corporate';
      } else if (lowerEvent.includes('venue') || lowerEvent.includes('book out') || lowerEvent.includes('venue book out')) {
        eventType = 'Venue Book Out';
      }
    }
    const experience = mapExperience(cleanTemplateValue(getField(body, ['experience', 'game', 'experienceType', 'activity', 'product', 'package'])));
    const rawGroupSize = cleanTemplateValue(getField(body, ['groupSize', 'group_size', 'guests', 'guestCount', 'guest_count', 'numberOfGuests', 'number_of_guests', 'partySize', 'party_size', 'pax', 'totalPax', 'noOfPax', 'amountOfPax', 'numberPeople', 'numberOfPeople', 'number_people', 'No. of Pax']));
    const groupSize = (typeof rawGroupSize === 'number' ? rawGroupSize : parseInt(rawGroupSize, 10)) || 1;
    const totalPrice = calculateTotalPrice(body, eventType, experience, groupSize);

    // Derive pricePerPerson if not explicitly set (for Birthday/Corporate)
    let pricePerPerson = body.pricePerPerson ?? null;
    if (pricePerPerson === null && eventType !== 'Venue Book Out' && groupSize > 0) {
      pricePerPerson = totalPrice / groupSize;
    }

    const celebrantName = cleanTemplateValue(getField(body, ['celebrantName', 'celebrant_name', 'celebrant', 'birthdayName', 'birthday_name'])) || '';
    const rawCelebrantAge = cleanTemplateValue(getField(body, ['celebrantAge', 'celebrant_age', 'age', 'birthdayAge', 'birthday_age']));
    const celebrantAge = (typeof rawCelebrantAge === 'number' ? rawCelebrantAge : parseInt(rawCelebrantAge, 10)) || '';

    const inquirySource = mapInquirySource(cleanTemplateValue(getField(body, ['source', 'inquirySource', 'platform', 'channel', 'utm_source', 'provider'])), rawBody, body);
    const submittedAt = cleanTemplateValue(getField(body, ['timestamp', 'Timestamp', 'createdAt', 'created_at', 'submittedAt', 'submitted_at', 'created', 'created_time']));
    const eventDate = parseDate(cleanTemplateValue(getField(body, ['date', 'preferredDate', 'eventDate', 'Preferred Date'])) || '') || '';
    const specialNotes = buildSpecialNotes(body, rawBody);
    const inboundMessage = extractInboundMessage(body, getField) || specialNotes;
    const sourceEventId = getSourceEventId(rawBody, body, getField);
    const id = buildCanonicalInquiryId({
      sourceEventId,
      inquirySource,
      customerEmail,
      customerPhone,
      customerName,
      eventDate,
      eventType,
      experience,
      groupSize,
      inboundMessage,
    });

    const getReceivedTimestamp = () => {
      const raw = submittedAt || '';
      if (!raw) return new Date().toISOString();
      // If it looks like a full timestamp (has time component), preserve it as ISO
      if (typeof raw === 'number') {
        const millis = raw < 1_000_000_000_000 ? raw * 1000 : raw;
        const d = new Date(millis);
        if (!isNaN(d.valueOf())) return d.toISOString();
      }
      if (String(raw).includes('T') || String(raw).includes(':')) {
        const d = new Date(raw);
        if (!isNaN(d.valueOf())) return d.toISOString();
      }
      // Otherwise parse as date-only
      return parseDate(raw) || new Date().toISOString();
    };

    const receivedAtIso = getReceivedTimestamp();
    const firstResponseDueAt = new Date(new Date(receivedAtIso).getTime() + 5 * 60 * 1000).toISOString();

    /** @type {import('../types').Booking} */
    const booking = {
      id,
      createdAt: receivedAtIso,
      inquiryReceivedDate: receivedAtIso,
      customer: {
        name: customerName,
        email: customerEmail,
        telephone: customerPhone,
      },
      celebrantName,
      celebrantAge,
      celebrantGender: cleanTemplateValue(body.celebrantGender) || '',
      companyName: cleanTemplateValue(body.companyName) || '',
      corporatePackage: cleanTemplateValue(body.corporatePackage) || '',
      priceSelection: cleanTemplateValue(body.priceSelection) || '',
      venueBookingName: cleanTemplateValue(body.venueBookingName) || '',
      venueBookingType: cleanTemplateValue(body.venueBookingType) || '',
      bookedHours: body.bookedHours || 0,
      pricePerHour: body.pricePerHour || 0,
      pricePerPerson,
      date: eventDate,
      time: cleanTemplateValue(getField(body, ['time', 'preferredTime', 'eventTime', 'Preferred Time'])) || '',
      /** @type {import('../types').EventType} */
      eventType,
      groupSize,
      /** @type {import('../types').ExperienceType} */
      experience,
      /** @type {import('../types').InquirySource} */
      source: inquirySource,
      totalPrice,
      deposit: 0,
      remainingPayment: totalPrice,
      specialNotes,
      status: 'inquiry',
      timeline: [],
      transactions: [],
      activityLog: [],
      waivers: [],
    };

    const replyDraft = generateFirstResponseDraft(booking);
    const qualityCheck = buildQualityCheck(inboundMessage, replyDraft);
    booking.activityLog = [
      buildLog(id, 'Inquiry Created', `New ${eventType} inquiry via ${inquirySource}. Payload: ${JSON.stringify(rawBody).substring(0, 500)}`, sourceEventId),
      buildLog(id, 'Inbound Customer Message', inboundMessage || 'No message body captured', sourceEventId),
      buildLog(id, 'First Response Drafted', replyDraft, sourceEventId),
      buildLog(id, 'Reply Quality Check', qualityCheck.reviewReasons.length > 0 ? qualityCheck.reviewReasons.join('; ') : 'Draft covers the captured inquiry fields. Staff review recommended before sending.', sourceEventId),
      buildLog(id, 'First Response SLA Started', `Contact by ${firstResponseDueAt}`, sourceEventId),
    ];

    console.log('[webhook-inquiry] Booking object to save:', JSON.stringify(booking, null, 2));

    const supabaseConfig = getSupabaseConfig();
    console.log(`[webhook-inquiry] Using key type: ${supabaseConfig.isValidJwt ? 'service_role' : 'anon'}, URL: ${supabaseConfig.SUPABASE_URL}`);

    const customerIdentity = buildCustomerIdentity(customerName, customerEmail, customerPhone);
    await safeInsertOptional(supabaseConfig, 'lead_source_events', {
      id: undefined,
      source: inquirySource,
      source_event_id: sourceEventId,
      source_thread_id: sourceEventId,
      received_at: receivedAtIso,
      customer_identity: customerIdentity,
      raw_payload: rawBody,
      normalized: {
        bookingId: id,
        eventType,
        experience,
        groupSize,
        eventDate,
        eventTime: booking.time,
        inboundMessage,
      },
      parse_status: 'parsed',
      inquiry_booking_id: id,
    });

    // Retry up to 2 times with exponential backoff to handle intermittent Supabase connectivity
    const MAX_RETRIES = 2;
    let lastError = null;
    let saveResult = null;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`[webhook-inquiry] REST save attempt ${attempt + 1}/${MAX_RETRIES + 1}...`);
        saveResult = await saveBooking(supabaseConfig, booking);
        console.log(`[webhook-inquiry] REST ${saveResult.duplicate ? 'merge' : 'insert'} successful for:`, id);
        lastError = null;
        break; // Success — exit retry loop
      } catch (fetchErr) {
        lastError = fetchErr;
        if (fetchErr.name === 'AbortError') {
          console.warn(`[webhook-inquiry] Attempt ${attempt + 1} timed out after 25s`);
        } else {
          console.warn(`[webhook-inquiry] Attempt ${attempt + 1} failed:`, fetchErr.message);
        }
        if (attempt < MAX_RETRIES) {
          const delay = 1000 * (attempt + 1); // 1s, 2s backoff
          console.log(`[webhook-inquiry] Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    if (lastError) {
      const failureQueued = await safeInsertOptional(supabaseConfig, 'lead_source_events', {
        source: inquirySource,
        source_event_id: `${sourceEventId}-failure-${Date.now()}`,
        source_thread_id: sourceEventId,
        received_at: receivedAtIso,
        customer_identity: customerIdentity,
        raw_payload: rawBody,
        normalized: {
          bookingId: id,
          eventType,
          experience,
          groupSize,
          eventDate,
          inboundMessage,
        },
        parse_status: 'failed',
        error_message: lastError.message,
        inquiry_booking_id: id,
      });

      await safeInsertOptional(supabaseConfig, 'lead_tasks', {
        inquiry_booking_id: id,
        source_thread_id: sourceEventId,
        task_type: 'integration_failure',
        title: `Webhook failed for ${customerName || sourceEventId}`,
        details: lastError.message,
        due_at: new Date().toISOString(),
        priority: 'urgent',
        status: 'open',
      });

      if (failureQueued) {
        return res.status(202).json({
          success: false,
          queued: true,
          id,
          error: 'Inquiry save failed; failure event queued for manual recovery.',
          details: lastError.message,
        });
      }

      if (lastError.name === 'AbortError') {
        throw new Error('Supabase insert timed out after all retries');
      }
      throw lastError;
    }

    await Promise.all([
      safeInsertOptional(supabaseConfig, 'message_threads', {
        source: inquirySource,
        source_thread_id: sourceEventId,
        inquiry_booking_id: id,
        customer_identity: customerIdentity,
        latest_customer_message: inboundMessage || null,
        latest_agent_response: replyDraft,
        latest_summary: `${eventType} ${experience} inquiry${eventDate ? ` for ${eventDate}` : ''}`,
        last_message_at: receivedAtIso,
        status: 'waiting_on_staff',
        next_action: `First response due by ${firstResponseDueAt}`,
      }),
      safeInsertOptional(supabaseConfig, 'lead_tasks', {
        inquiry_booking_id: id,
        source_thread_id: sourceEventId,
        task_type: 'reply_due',
        title: `Contact ${customerName || 'new lead'} within 5 minutes`,
        details: `Source: ${inquirySource}. Draft: ${replyDraft}`,
        due_at: firstResponseDueAt,
        priority: 'urgent',
        status: 'open',
      }),
      safeInsertOptional(supabaseConfig, 'agent_response_audits', {
        inquiry_booking_id: id,
        source: inquirySource,
        source_thread_id: sourceEventId,
        channel: inquirySource,
        customer_message: inboundMessage || null,
        knowledge_fact_keys: [],
        knowledge_snapshot: {},
        draft_response: replyDraft,
        confidence: qualityCheck.confidence,
        review_reasons: qualityCheck.reviewReasons,
      }),
    ]);

    return res.status(200).json({ 
      success: true, 
      id, 
      duplicate: Boolean(saveResult?.duplicate),
      totalPrice, 
      customerName: booking.customer.name,
      firstResponseDueAt,
      replyDraft,
      qualityCheck,
      message: `✅ Inquiry ${saveResult?.duplicate ? 'updated' : 'created'} for "${booking.customer.name}" — ${booking.eventType}, ${booking.groupSize} pax, AED ${totalPrice}`,
      debug: {
        sourceEventId,
        raw_payload_keys: Object.keys(rawBody),
        extracted_customer: booking.customer,
        extracted_event: { eventType, experience, groupSize, date: booking.date, time: booking.time }
      }
    });
  } catch (error) {
    console.error('[webhook-inquiry] error:', error);
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
}
