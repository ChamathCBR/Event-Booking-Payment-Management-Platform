import crypto from 'node:crypto';
import { generateFirstResponseDraft } from './webhook-inquiry.js';

const FIRST_RESPONSE_SLA_MINUTES = 5;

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

  if (/^\+0?5\d{8}$/.test(normalized)) {
    normalized = normalized.replace(/^\+0?/, '+971');
  }

  return normalized;
}

function buildCustomerIdentity(booking) {
  return {
    name: booking.customer?.name || '',
    email: normalizeIdentity(booking.customer?.email),
    phone: normalizePhone(booking.customer?.telephone),
  };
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

function buildLog(bookingId, sourceThreadId, action, details) {
  return {
    id: `log-${stableHash({ bookingId, sourceThreadId, action, details }, 20)}`,
    date: new Date().toISOString(),
    user: 'System',
    action,
    details,
  };
}

function appendUniqueLogs(existingLogs = [], incomingLogs = []) {
  const seen = new Set();
  return [...existingLogs, ...incomingLogs].filter((log) => {
    const key = log.id || `${log.date}|${log.user}|${log.action}|${log.details}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function buildLeadOpsContext(booking, {
  channel = booking.source || 'Website Form',
  sourceThreadId = booking.id,
  inboundMessage = booking.specialNotes || '',
} = {}) {
  const receivedAt = booking.inquiryReceivedDate || booking.createdAt || new Date().toISOString();
  const receivedDate = new Date(receivedAt);
  const dueBase = Number.isNaN(receivedDate.getTime()) ? new Date() : receivedDate;
  const firstResponseDueAt = new Date(dueBase.getTime() + FIRST_RESPONSE_SLA_MINUTES * 60 * 1000).toISOString();
  const replyDraft = generateFirstResponseDraft(booking);
  const qualityCheck = buildQualityCheck(inboundMessage, replyDraft);

  return {
    channel,
    sourceThreadId,
    inboundMessage,
    receivedAt,
    firstResponseDueAt,
    replyDraft,
    qualityCheck,
    customerIdentity: buildCustomerIdentity(booking),
  };
}

export function withLeadOpsLogs(booking, context) {
  const logs = [
    buildLog(booking.id, context.sourceThreadId, 'Inbound Customer Message', context.inboundMessage || 'No message body captured'),
    buildLog(booking.id, context.sourceThreadId, 'First Response Drafted', context.replyDraft),
    buildLog(
      booking.id,
      context.sourceThreadId,
      'Reply Quality Check',
      context.qualityCheck.reviewReasons.length > 0
        ? context.qualityCheck.reviewReasons.join('; ')
        : 'Draft covers the captured inquiry fields. Staff review recommended before sending.'
    ),
    buildLog(booking.id, context.sourceThreadId, 'First Response SLA Started', `Contact by ${context.firstResponseDueAt}`),
  ];

  return {
    ...booking,
    activityLog: appendUniqueLogs(booking.activityLog || [], logs),
  };
}

async function safePost(config, table, row) {
  try {
    const response = await fetch(`${config.url}/rest/v1/${table}`, {
      method: 'POST',
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify([row]),
    });
    if (!response.ok) {
      console.warn(`[lead-ops-support] Optional ${table} write skipped: ${response.status} ${(await response.text()).slice(0, 200)}`);
    }
  } catch (error) {
    console.warn(`[lead-ops-support] Optional ${table} write skipped:`, error.message);
  }
}

export async function writeLeadOpsSideTables(config, booking, context, rawPayload = {}) {
  await Promise.all([
    safePost(config, 'lead_source_events', {
      source: context.channel,
      source_event_id: context.sourceThreadId,
      source_thread_id: context.sourceThreadId,
      received_at: context.receivedAt,
      customer_identity: context.customerIdentity,
      raw_payload: rawPayload,
      normalized: {
        bookingId: booking.id,
        eventType: booking.eventType,
        experience: booking.experience,
        groupSize: booking.groupSize,
        eventDate: booking.date,
        eventTime: booking.time,
        inboundMessage: context.inboundMessage,
      },
      parse_status: 'parsed',
      inquiry_booking_id: booking.id,
    }),
    safePost(config, 'message_threads', {
      source: context.channel,
      source_thread_id: context.sourceThreadId,
      inquiry_booking_id: booking.id,
      customer_identity: context.customerIdentity,
      latest_customer_message: context.inboundMessage || null,
      latest_agent_response: context.replyDraft,
      latest_summary: `${booking.eventType} ${booking.experience} inquiry${booking.date ? ` for ${booking.date}` : ''}`,
      last_message_at: context.receivedAt,
      status: 'waiting_on_staff',
      next_action: `First response due by ${context.firstResponseDueAt}`,
    }),
    safePost(config, 'lead_tasks', {
      inquiry_booking_id: booking.id,
      source_thread_id: context.sourceThreadId,
      task_type: 'reply_due',
      title: `Contact ${booking.customer?.name || 'new lead'} within 5 minutes`,
      details: `Source: ${context.channel}. Draft: ${context.replyDraft}`,
      due_at: context.firstResponseDueAt,
      priority: 'urgent',
      status: 'open',
    }),
    safePost(config, 'agent_response_audits', {
      inquiry_booking_id: booking.id,
      source: context.channel,
      source_thread_id: context.sourceThreadId,
      channel: context.channel,
      customer_message: context.inboundMessage || null,
      knowledge_fact_keys: [],
      knowledge_snapshot: {},
      draft_response: context.replyDraft,
      confidence: context.qualityCheck.confidence,
      review_reasons: context.qualityCheck.reviewReasons,
    }),
  ]);
}
