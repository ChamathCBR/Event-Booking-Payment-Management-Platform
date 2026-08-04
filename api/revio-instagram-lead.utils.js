import crypto from 'crypto';
import { calculateTotalPrice, cleanTemplateValue, mapExperience, parseDate } from './webhook-inquiry.js';

const EVENT_TAGS = new Set([
  'qualified',
  'hot lead',
  'appointment requested',
  'birthday',
  'corporate',
  'school',
  'offer presented',
]);

const IGNORE_TAGS = new Set([
  'not interested',
  'closed lost',
  'collaboration',
]);

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function getByPath(obj, path) {
  return path.split('.').reduce((current, key) => {
    if (current === undefined || current === null) return undefined;
    return current[key];
  }, obj);
}

function normalizeKey(key) {
  return String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function deepFindByKey(obj, keys, maxDepth = 4) {
  if (!obj || typeof obj !== 'object' || maxDepth < 0) return undefined;
  const normalized = new Set(keys.map(normalizeKey));

  for (const [key, value] of Object.entries(obj)) {
    if (normalized.has(normalizeKey(key)) && value !== undefined && value !== null && value !== '') {
      return value;
    }
  }

  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      const found = deepFindByKey(value, keys, maxDepth - 1);
      if (found !== undefined && found !== null && found !== '') return found;
    }
  }

  return undefined;
}

function firstValue(obj, paths, fallbackKeys = []) {
  for (const path of paths) {
    const value = getByPath(obj, path);
    const cleaned = cleanTemplateValue(value);
    if (cleaned !== undefined && cleaned !== null && cleaned !== '') return cleaned;
  }

  if (fallbackKeys.length > 0) {
    const value = deepFindByKey(obj, fallbackKeys);
    const cleaned = cleanTemplateValue(value);
    if (cleaned !== undefined && cleaned !== null && cleaned !== '') return cleaned;
  }

  return undefined;
}

function normalizeTags(raw) {
  const tags = [];
  const push = (value) => {
    if (!value) return;
    if (typeof value === 'string') {
      value.split(/[,\n|]/).forEach(part => {
        const tag = part.trim();
        if (tag) tags.push(tag);
      });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(push);
      return;
    }
    if (typeof value === 'object') {
      if (value.name || value.label || value.title) push(value.name || value.label || value.title);
    }
  };

  push(raw);
  return Array.from(new Set(tags.map(tag => tag.trim()).filter(Boolean)));
}

function collectTags(payload) {
  return normalizeTags([
    payload.tags,
    payload.labels,
    payload.contact?.tags,
    payload.contact?.labels,
    payload.data?.tags,
    payload.data?.contact?.tags,
    payload.payload?.tags,
    payload.payload?.contact?.tags,
  ]);
}

function collectText(payload) {
  const parts = [
    firstValue(payload, ['message.text', 'message.body', 'last_message', 'lastMessage', 'text', 'body']),
    firstValue(payload, ['conversation.text', 'conversation.summary', 'conversation.transcript', 'transcript']),
    firstValue(payload, ['data.message.text', 'data.message.body', 'data.text']),
    firstValue(payload, ['payload.message.text', 'payload.message.body', 'payload.text']),
  ];

  return parts.filter(Boolean).map(String).join('\n').trim();
}

function normalizePhone(value) {
  if (!value) return '';
  return String(value).replace(/[^\d+]/g, '').trim();
}

function parseNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value) return undefined;
  const match = String(value).match(/\d+/);
  return match ? Number(match[0]) : undefined;
}

function inferGroupSize(payload, text) {
  const direct = firstValue(payload, [
    'groupSize',
    'group_size',
    'guests',
    'pax',
    'numberOfGuests',
    'number_of_guests',
    'contact.groupSize',
    'data.groupSize',
    'payload.groupSize',
  ], ['groupSize', 'guests', 'pax', 'numberOfGuests', 'number_people']);

  const parsedDirect = parseNumber(direct);
  if (parsedDirect) return parsedDirect;

  const match = String(text || '').match(/(\d{1,3})\s*(guests|people|kids|children|pax|players|persons|attendees)/i);
  return match ? Number(match[1]) : 1;
}

function inferTime(value, text) {
  const textValue = String(text || '');
  const textTime = textValue.match(/\b([1-9]|1[0-2])(?::([0-5]\d))?\s*(am|pm)\b/i)?.[0]
    || textValue.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)?.[0];
  const raw = value || textTime;
  if (!raw) return '';

  const match = String(raw).trim().match(/^([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm)?$/i);
  if (!match) return String(raw).trim();

  let hour = Number(match[1]);
  const minute = match[2] || '00';
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${minute}`;
}

function inferDate(value, text) {
  const direct = parseDate(value || '');
  if (direct) return direct;

  const textValue = String(text || '');
  const match = textValue.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/);
  return match ? (parseDate(match[1]) || '') : '';
}

function inferEventType(tags, text) {
  const haystack = `${tags.join(' ')} ${text || ''}`.toLowerCase();
  if (/\b(school|student|students|field trip|class trip)\b/.test(haystack)) return 'School';
  if (/\b(corporate|company|team building|team-building|staff|office|employees|employee)\b/.test(haystack)) return 'Corporate';
  if (/\b(venue book|book out|buyout|private hire|full venue|whole venue|private event)\b/.test(haystack)) return 'Venue Book Out';
  if (/\b(birthday|bday|party|celebrant|cake|kids party|children party)\b/.test(haystack)) return 'Birthday';
  return 'Birthday';
}

function mentionsPacMan(value) {
  return /\bpac[\s-]?man(?:\s*live)?\b/.test(value);
}

function inferExperience(payload, text) {
  const direct = firstValue(payload, [
    'experience',
    'game',
    'product',
    'attraction',
    'contact.experience',
    'data.experience',
    'payload.experience',
  ], ['experience', 'game', 'product', 'attraction']);

  const haystack = `${direct || ''} ${text || ''}`.toLowerCase();
  if (haystack.includes('hyper')) return 'Hyper Tag';
  if (mentionsPacMan(haystack)) return 'Pac-Man Live';
  if (haystack.includes('both') || haystack.includes('full arena')) return 'Both';
  if (haystack.includes('chaos') || haystack.includes('kart')) return 'Chaos Karts';
  return mapExperience(direct);
}

function inferLeadStage(tags, text) {
  const lowerTags = tags.map(tag => tag.toLowerCase());
  const haystack = `${lowerTags.join(' ')} ${text || ''}`.toLowerCase();

  if (lowerTags.some(tag => IGNORE_TAGS.has(tag))) return 'ignore';
  if (lowerTags.includes('closed won')) return 'closed_won';
  if (lowerTags.includes('offer presented')) return 'offer_presented';
  if (lowerTags.includes('qualified')) return 'qualified';
  if (lowerTags.includes('hot lead')) return 'hot';
  if (lowerTags.includes('appointment requested')) return 'appointment_requested';

  if (/\b(birthday|corporate|team building|school|private event|event|party|guests|pax|package|proposal|quote)\b/.test(haystack)) {
    return 'qualified';
  }

  return 'ignore';
}

function shouldCreateInquiry(tags, text) {
  const lowerTags = tags.map(tag => tag.toLowerCase());
  if (lowerTags.some(tag => IGNORE_TAGS.has(tag))) {
    return { create: false, reason: 'ignored_tag' };
  }

  if (lowerTags.some(tag => EVENT_TAGS.has(tag))) {
    return { create: true };
  }

  if (/\b(birthday|corporate|team building|school|private event|event package|party package|guests|pax|proposal|quote)\b/i.test(text || '')) {
    return { create: true };
  }

  return { create: false, reason: 'not_event_crm_lead' };
}

function formatDubaiDate(now) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function createStableId(parts) {
  const cleanParts = parts.map(part => String(part || '').trim()).filter(Boolean);
  const raw = cleanParts.length > 0 ? cleanParts.join('|') : `${Date.now()}|${Math.random()}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 7).toUpperCase();
}

function compactPayloadForLog(payload) {
  const clone = JSON.parse(JSON.stringify(payload || {}));
  const redactKeys = new Set(['secret', 'webhook_secret', 'password', 'token', 'authorization']);

  const walk = (value) => {
    if (!value || typeof value !== 'object') return value;
    for (const key of Object.keys(value)) {
      if (redactKeys.has(normalizeKey(key))) {
        value[key] = '[redacted]';
      } else {
        walk(value[key]);
      }
    }
    return value;
  };

  return JSON.stringify(walk(clone)).slice(0, 1500);
}

export function normalizeRevioInstagramLead(rawPayload, now = new Date()) {
  const payload = asObject(rawPayload?.data) && Object.keys(asObject(rawPayload.data)).length > 0
    ? { ...asObject(rawPayload), ...asObject(rawPayload.data) }
    : asObject(rawPayload);

  const tags = collectTags(payload);
  const messageText = collectText(payload);
  const creationDecision = shouldCreateInquiry(tags, messageText);
  const leadStage = inferLeadStage(tags, messageText);

  const contact = asObject(payload.contact || payload.customer || payload.person || payload.lead);
  const conversation = asObject(payload.conversation || payload.thread || payload.chat);

  const contactId = firstValue(payload, [
    'contact.id',
    'contact.contact_id',
    'contact.external_id',
    'contact.instagram_id',
    'customer.id',
    'lead.id',
  ], ['contactId', 'contact_id', 'instagram_id']);

  const conversationId = firstValue(payload, [
    'conversation.id',
    'conversation.conversation_id',
    'thread.id',
    'chat.id',
    'conversationId',
  ], ['conversationId', 'conversation_id', 'threadId']);

  const instagramHandle = firstValue(payload, [
    'contact.instagram_username',
    'contact.username',
    'contact.handle',
    'instagram_username',
    'username',
    'handle',
  ], ['instagramUsername', 'instagram_handle', 'username', 'handle']);

  const firstName = firstValue(payload, ['contact.first_name', 'first_name', 'firstName'], ['firstName', 'first_name']);
  const lastName = firstValue(payload, ['contact.last_name', 'last_name', 'lastName'], ['lastName', 'last_name']);
  const name = firstValue(payload, [
    'contact.name',
    'contact.full_name',
    'customer.name',
    'lead.name',
    'name',
    'full_name',
  ], ['name', 'fullName', 'customerName']) || [firstName, lastName].filter(Boolean).join(' ') || instagramHandle || 'Instagram Lead';

  const email = firstValue(payload, ['contact.email', 'customer.email', 'lead.email', 'email'], ['email', 'customerEmail']) || '';
  const phone = normalizePhone(firstValue(payload, [
    'contact.phone',
    'contact.telephone',
    'customer.phone',
    'customer.telephone',
    'lead.phone',
    'phone',
    'telephone',
    'mobile',
    'whatsapp',
  ], ['phone', 'telephone', 'mobile', 'whatsapp']));

  const eventType = inferEventType(tags, messageText);
  const experience = inferExperience(payload, messageText);
  const groupSize = inferGroupSize(payload, messageText);
  const eventDate = inferDate(firstValue(payload, [
    'eventDate',
    'event_date',
    'preferredDate',
    'preferred_date',
    'bookingDate',
    'booking_date',
    'partyDate',
    'party_date',
    'date',
    'event.date',
    'booking.date',
    'answers.eventDate',
    'fields.eventDate',
    'customFields.eventDate',
    'custom_fields.event_date',
    'contact.eventDate',
  ], ['eventDate', 'preferredDate', 'bookingDate', 'partyDate', 'eventDay', 'date']), messageText);
  const eventTime = inferTime(firstValue(payload, [
    'eventTime',
    'event_time',
    'preferredTime',
    'preferred_time',
    'bookingTime',
    'booking_time',
    'partyTime',
    'party_time',
    'time',
    'event.time',
    'booking.time',
    'answers.eventTime',
    'fields.eventTime',
    'customFields.eventTime',
    'custom_fields.event_time',
  ], ['eventTime', 'preferredTime', 'bookingTime', 'partyTime', 'time']), messageText);

  const companyName = firstValue(payload, ['companyName', 'company_name', 'contact.company', 'company'], ['companyName', 'company']) || '';
  const celebrantName = firstValue(payload, ['celebrantName', 'celebrant_name', 'birthdayName'], ['celebrantName', 'celebrant']) || '';
  const celebrantAgeRaw = firstValue(payload, ['celebrantAge', 'celebrant_age', 'age'], ['celebrantAge', 'age']);
  const celebrantAge = parseNumber(celebrantAgeRaw) || '';

  const id = conversationId
    ? createStableId(['conversation', conversationId])
    : contactId
      ? createStableId(['contact', contactId])
      : createStableId([instagramHandle, email, phone, messageText]);

  const totalPrice = calculateTotalPrice(payload, eventType, experience, groupSize);
  const inquiryReceivedDate = now.toISOString();
  const tagLine = tags.length ? tags.join(', ') : 'none';
  const sourceUrl = firstValue(payload, ['conversation.url', 'thread.url', 'url', 'link'], ['url', 'conversationUrl']);

  const specialNotes = [
    'Instagram / Revio lead intake.',
    instagramHandle ? `Instagram handle: ${instagramHandle}` : null,
    contactId ? `Revio contact ID: ${contactId}` : null,
    conversationId ? `Conversation ID: ${conversationId}` : null,
    `Revio tags: ${tagLine}`,
    `Lead stage: ${leadStage}`,
    sourceUrl ? `Conversation link: ${sourceUrl}` : null,
    messageText ? `Latest message/context: ${messageText}` : null,
  ].filter(Boolean).join('\n');

  const booking = {
    id,
    createdAt: now.toISOString(),
    inquiryReceivedDate,
    customer: {
      name: String(name).trim(),
      email: String(email).trim(),
      telephone: phone,
    },
    celebrantName,
    celebrantAge,
    celebrantGender: '',
    companyName: eventType === 'Corporate' ? String(companyName).trim() : '',
    corporatePackage: '',
    priceSelection: '',
    venueBookingName: '',
    venueBookingType: '',
    bookedHours: 0,
    pricePerHour: 0,
    pricePerPerson: groupSize > 0 && totalPrice > 0 ? totalPrice / groupSize : 0,
    date: eventDate,
    time: eventTime,
    eventType,
    groupSize,
    experience,
    source: 'Instagram',
    totalPrice,
    deposit: 0,
    remainingPayment: totalPrice,
    status: 'inquiry',
    timeline: [],
    transactions: [],
    specialNotes,
    activityLog: [{
      id: `log-${now.getTime()}-${crypto.randomBytes(4).toString('hex')}`,
      date: now.toISOString(),
      user: 'Revio',
      action: 'Instagram Lead Created',
      details: `Imported from Revio. Tags: ${tagLine}. Payload: ${compactPayloadForLog(rawPayload)}`,
    }],
    waivers: [],
  };

  return {
    create: creationDecision.create,
    ignoreReason: creationDecision.reason,
    leadStage,
    tags,
    messageText,
    contact,
    conversation,
    booking,
  };
}

export function mergeIncomingRevioBooking(existing, incoming, now = new Date()) {
  if (!existing) return incoming;

  const mergeText = (current, next) => current || next || '';
  const statusIsCommercial = ['proposal sent', 'confirmed', 'declined', 'cancelled'].includes(existing.status);
  const mergedCustomer = {
    name: mergeText(existing.customer?.name, incoming.customer?.name),
    email: mergeText(existing.customer?.email, incoming.customer?.email),
    telephone: mergeText(existing.customer?.telephone, incoming.customer?.telephone),
  };

  const newLog = {
    ...(incoming.activityLog?.[0] || {}),
    id: `log-${now.getTime()}-${crypto.randomBytes(4).toString('hex')}`,
    date: now.toISOString(),
    action: 'Instagram Lead Updated',
  };

  return {
    ...existing,
    customer: mergedCustomer,
    celebrantName: mergeText(existing.celebrantName, incoming.celebrantName),
    celebrantAge: existing.celebrantAge || incoming.celebrantAge || '',
    celebrantGender: existing.celebrantGender || incoming.celebrantGender || '',
    companyName: mergeText(existing.companyName, incoming.companyName),
    corporatePackage: existing.corporatePackage || incoming.corporatePackage || '',
    priceSelection: existing.priceSelection || incoming.priceSelection || '',
    venueBookingName: existing.venueBookingName || incoming.venueBookingName || '',
    venueBookingType: existing.venueBookingType || incoming.venueBookingType || '',
    bookedHours: existing.bookedHours || incoming.bookedHours || 0,
    pricePerHour: existing.pricePerHour || incoming.pricePerHour || 0,
    date: existing.date || incoming.date || '',
    time: existing.time || incoming.time || '',
    eventType: existing.eventType || incoming.eventType,
    groupSize: existing.groupSize && existing.groupSize > 1 ? existing.groupSize : incoming.groupSize,
    experience: existing.experience || incoming.experience,
    source: existing.source || incoming.source,
    totalPrice: existing.totalPrice || incoming.totalPrice,
    pricePerPerson: existing.pricePerPerson || incoming.pricePerPerson || 0,
    remainingPayment: existing.remainingPayment || incoming.remainingPayment || 0,
    status: statusIsCommercial ? existing.status : (existing.status || incoming.status),
    timeline: existing.timeline || incoming.timeline || [],
    transactions: existing.transactions || incoming.transactions || [],
    proposalData: existing.proposalData,
    waivers: existing.waivers || incoming.waivers || [],
    specialNotes: existing.specialNotes || incoming.specialNotes,
    activityLog: [...(existing.activityLog || []), newLog],
  };
}
