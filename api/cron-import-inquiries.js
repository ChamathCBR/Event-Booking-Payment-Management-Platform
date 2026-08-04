import crypto from 'node:crypto';

const DEFAULT_LOOKBACK_HOURS = 168;
const DEFAULT_FORMSPREE_LIMIT = 100;

function getHeader(req, name) {
  const value = req.headers?.[name.toLowerCase()] ?? req.headers?.[name];
  return Array.isArray(value) ? value[0] : value;
}

function splitList(value) {
  if (!value) return [];
  const raw = String(value).trim();
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter(Boolean);
  } catch (_) {
    // Not JSON; fall through to comma/newline parsing.
  }

  return raw
    .split(/[\n,]/)
    .map(item => item.trim())
    .filter(Boolean);
}

function stableHash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
}

function normalizeKey(key) {
  return String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getValue(record, names) {
  if (!record || typeof record !== 'object') return '';

  for (const name of names) {
    if (record[name] !== undefined && record[name] !== null && record[name] !== '') {
      return record[name];
    }
  }

  const wanted = names.map(normalizeKey);
  for (const [key, value] of Object.entries(record)) {
    if (wanted.includes(normalizeKey(key)) && value !== undefined && value !== null && value !== '') {
      return value;
    }
  }

  return '';
}

function cleanValue(value) {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.filter(Boolean).join(', ').trim();
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).trim();
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && inQuotes && next === '"') {
      cell += '"';
      i += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') i += 1;
      row.push(cell);
      if (row.some(item => item.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
      continue;
    }

    cell += char;
  }

  row.push(cell);
  if (row.some(item => item.trim() !== '')) rows.push(row);
  if (rows.length === 0) return [];

  const headers = rows[0].map(header => header.trim());
  return rows.slice(1).map(values => {
    const record = {};
    headers.forEach((header, index) => {
      record[header || `column_${index + 1}`] = cleanValue(values[index] || '');
    });
    return record;
  });
}

export function buildInquiryPayload(record, context = {}) {
  const provider = context.provider || 'Cron Import';
  const defaultSource = context.defaultSource || 'Website Form';
  const sourceKey = context.sourceKey || provider;

  const submittedAt = cleanValue(getValue(record, [
    'timestamp',
    'Timestamp',
    '_date',
    'createdAt',
    'created_at',
    'submittedAt',
    'submitted_at',
    'Date submitted',
    'Submission Date',
  ]));

  const idCandidate = cleanValue(getValue(record, [
    'bookingId',
    'inquiryId',
    'leadId',
    'lead_id',
    'submission_id',
    '_id',
    'id',
  ]));

  const inquiryId = idCandidate || `${sourceKey}-${stableHash({ record, provider })}`;

  const notesFields = [
    cleanValue(getValue(record, ['message', 'Message', 'notes', 'Notes', 'comments', 'Comments', 'Tell us more'])),
    cleanValue(getValue(record, ['conversationSummary', 'conversation_summary', 'lastMessage', 'last_message'])),
  ].filter(Boolean);

  return {
    ...record,
    inquiryId,
    bookingId: inquiryId,
    provider,
    source: cleanValue(getValue(record, ['source', 'Source', 'utm_source'])) || defaultSource,
    inquirySource: cleanValue(getValue(record, ['inquirySource', 'Inquiry Source'])) || defaultSource,
    timestamp: submittedAt,
    submittedAt,
    name: cleanValue(getValue(record, [
      'name',
      'Name',
      'fullName',
      'full_name',
      'First and Last Name',
      'Full Name',
      'customerName',
      'Contact Name',
    ])),
    email: cleanValue(getValue(record, ['email', 'Email', 'emailAddress', 'Email Address'])),
    phone: cleanValue(getValue(record, [
      'phone',
      'Phone',
      'phoneNumber',
      'phone_number',
      'Phone Number',
      'mobile',
      'Mobile',
      'telephone',
      'Telephone',
      'whatsapp',
      'WhatsApp',
    ])),
    eventType: cleanValue(getValue(record, [
      'eventType',
      'Event Type',
      'event_type',
      'occasion',
      'Occasion',
      'whatDoYouWantToCelebrate',
      'What do you want to celebrate?',
    ])),
    experience: cleanValue(getValue(record, [
      'experience',
      'Experience',
      'activity',
      'Activity',
      'game',
      'Game',
      'package',
      'Package',
    ])),
    groupSize: cleanValue(getValue(record, [
      'groupSize',
      'Group Size',
      'guestCount',
      'Guest Count',
      'guests',
      'Guests',
      'numberOfGuests',
      'No. of Pax',
      'pax',
      'Pax',
    ])),
    date: cleanValue(getValue(record, [
      'eventDate',
      'Event Date',
      'preferredDate',
      'Preferred Date',
      'date',
      'Date',
    ])),
    time: cleanValue(getValue(record, [
      'eventTime',
      'Event Time',
      'preferredTime',
      'Preferred Time',
      'time',
      'Time',
    ])),
    companyName: cleanValue(getValue(record, ['companyName', 'Company Name', 'company', 'Company'])),
    celebrantName: cleanValue(getValue(record, ['celebrantName', 'Celebrant Name', 'birthdayName', 'Birthday Name'])),
    celebrantAge: cleanValue(getValue(record, ['celebrantAge', 'Celebrant Age', 'birthdayAge', 'Birthday Age', 'age', 'Age'])),
    notes: notesFields.join('\n\n'),
  };
}

function parseFormspreeForms(env) {
  if (env.FORMSPREE_FORMS) {
    try {
      const parsed = JSON.parse(env.FORMSPREE_FORMS);
      if (Array.isArray(parsed)) return parsed;
    } catch (error) {
      throw new Error(`FORMSPREE_FORMS must be a JSON array: ${error.message}`);
    }
  }

  if (env.FORMSPREE_FORM_ID && env.FORMSPREE_API_KEY) {
    return [{
      hashid: env.FORMSPREE_FORM_ID,
      apiKey: env.FORMSPREE_API_KEY,
      name: env.FORMSPREE_FORM_NAME || 'formspree',
      source: env.FORMSPREE_DEFAULT_SOURCE || 'Website Form',
    }];
  }

  return [];
}

function parseGoogleSources(env) {
  const urls = [
    ...splitList(env.GOOGLE_SHEET_CSV_URLS),
    ...splitList(env.GOOGLE_SHEET_CSV_URL),
    ...splitList(env.GOOGLE_SHEET_INQUIRIES_CSV_URL),
  ];

  return urls.map((url, index) => ({
    url,
    name: `google-sheet-${index + 1}`,
    source: env.GOOGLE_SHEET_DEFAULT_SOURCE || 'Website Form',
  }));
}

function getBaseUrl(req) {
  const configured = process.env.PUBLIC_APP_URL || process.env.APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (configured) {
    return configured.startsWith('http') ? configured : `https://${configured}`;
  }

  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  const proto = getHeader(req, 'x-forwarded-proto') || 'https';
  if (!host) throw new Error('Cannot determine deployment URL for webhook forwarding');
  return `${proto}://${host}`;
}

function assertAuthorized(req) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = getHeader(req, 'authorization') || '';
  const manualSecret = getHeader(req, 'x-webhook-secret') || req.query?.secret;

  if (!cronSecret && process.env.NODE_ENV === 'production') {
    throw new Error('CRON_SECRET is missing; refusing to run production cron without authentication');
  }

  if (!cronSecret) return;

  const validCron = authHeader === `Bearer ${cronSecret}`;
  const validManual =
    manualSecret &&
    (manualSecret === cronSecret ||
      manualSecret === process.env.WEBHOOK_SECRET ||
      manualSecret === process.env.CHATBASE_SECRET);

  if (!validCron && !validManual) {
    const error = new Error('Unauthorized');
    error.statusCode = 401;
    throw error;
  }
}

async function fetchGoogleRows(source) {
  const response = await fetch(source.url, {
    headers: { 'User-Agent': 'active-games-inquiry-importer/1.0' },
  });

  if (!response.ok) {
    throw new Error(`Google Sheet fetch failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
  }

  const csv = await response.text();
  return parseCsv(csv).map(record => ({
    record,
    context: {
      provider: 'Google Sheet',
      defaultSource: source.source,
      sourceKey: source.name,
    },
  }));
}

async function fetchFormspreeRows(form, sinceIso) {
  const hashid = form.hashid || form.formId || form.id;
  const apiKey = form.apiKey || form.key || form.token;
  if (!hashid || !apiKey) throw new Error('Formspree source requires hashid and apiKey');

  const params = new URLSearchParams({
    order: 'asc',
    limit: String(form.limit || process.env.FORMSPREE_LIMIT || DEFAULT_FORMSPREE_LIMIT),
  });
  if (sinceIso) params.set('since', sinceIso);

  const response = await fetch(`https://formspree.io/api/0/forms/${encodeURIComponent(hashid)}/submissions?${params}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
      'User-Agent': 'active-games-inquiry-importer/1.0',
    },
  });

  if (!response.ok) {
    throw new Error(`Formspree fetch failed for ${hashid} (${response.status}): ${(await response.text()).slice(0, 300)}`);
  }

  const data = await response.json();
  const submissions = Array.isArray(data.submissions) ? data.submissions : [];
  return submissions.map(record => ({
    record,
    context: {
      provider: 'Formspree',
      defaultSource: form.source || 'Website Form',
      sourceKey: form.name || hashid,
    },
  }));
}

async function forwardToInquiryWebhook(req, payload) {
  const secret = process.env.WEBHOOK_SECRET || process.env.CHATBASE_SECRET;
  if (!secret) throw new Error('WEBHOOK_SECRET or CHATBASE_SECRET is required to forward imported inquiries');

  const baseUrl = getBaseUrl(req);
  const response = await fetch(`${baseUrl}/api/webhook-inquiry`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-webhook-secret': secret,
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (_) {
    body = text;
  }

  if (!response.ok) {
    throw new Error(`Webhook insert failed (${response.status}): ${typeof body === 'string' ? body : JSON.stringify(body)}`);
  }

  return body;
}

export async function runInquiryImport(req) {
  const startedAt = new Date();
  const lookbackHours = Number(process.env.IMPORT_LOOKBACK_HOURS || DEFAULT_LOOKBACK_HOURS);
  const sinceIso = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString();

  const googleSources = parseGoogleSources(process.env);
  const formspreeForms = parseFormspreeForms(process.env);
  const configuredSources = googleSources.length + formspreeForms.length;

  if (configuredSources === 0) {
    return {
      ok: true,
      configured: false,
      message: 'No import sources configured. Set GOOGLE_SHEET_CSV_URL(S) and/or FORMSPREE_FORM_ID/FORMSPREE_API_KEY.',
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
    };
  }

  const sourceResults = [];
  const sourceItems = [];

  for (const source of googleSources) {
    try {
      const rows = await fetchGoogleRows(source);
      sourceItems.push(...rows);
      sourceResults.push({ source: source.name, type: 'google_sheet_csv', fetched: rows.length });
    } catch (error) {
      sourceResults.push({ source: source.name, type: 'google_sheet_csv', fetched: 0, error: error.message });
    }
  }

  for (const form of formspreeForms) {
    const sourceName = form.name || form.hashid || form.id || 'formspree';
    try {
      const rows = await fetchFormspreeRows(form, sinceIso);
      sourceItems.push(...rows);
      sourceResults.push({ source: sourceName, type: 'formspree', fetched: rows.length });
    } catch (error) {
      sourceResults.push({ source: sourceName, type: 'formspree', fetched: 0, error: error.message });
    }
  }

  const results = [];
  for (const item of sourceItems) {
    const payload = buildInquiryPayload(item.record, item.context);
    try {
      const webhookResult = await forwardToInquiryWebhook(req, payload);
      results.push({ id: payload.inquiryId, status: 'ok', webhook: webhookResult?.message || webhookResult?.id || null });
    } catch (error) {
      results.push({ id: payload.inquiryId, status: 'failed', error: error.message });
    }
  }

  const failedSources = sourceResults.filter(result => result.error).length;
  const failedRows = results.filter(result => result.status === 'failed').length;

  return {
    ok: failedSources === 0 && failedRows === 0,
    configured: true,
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    sinceIso,
    sources: sourceResults,
    fetched: sourceItems.length,
    imported: results.filter(result => result.status === 'ok').length,
    failed: failedSources + failedRows,
    failures: [
      ...sourceResults.filter(result => result.error),
      ...results.filter(result => result.status === 'failed'),
    ].slice(0, 20),
  };
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    assertAuthorized(req);
    const result = await runInquiryImport(req);
    return res.status(result.ok ? 200 : 207).json(result);
  } catch (error) {
    console.error('[cron-import-inquiries] error:', error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      error: error.message,
    });
  }
}
