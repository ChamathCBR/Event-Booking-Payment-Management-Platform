import { ActivityLog, Booking } from '../types';

export const FIRST_RESPONSE_SLA_MINUTES = 5;
export const FOLLOW_UP_AFTER_HOURS = 24;

type LeadSlaState = 'met' | 'due' | 'overdue' | 'not_applicable';
type LeadQualityState = 'passed' | 'needs_check' | 'failed' | 'not_applicable';

export interface LeadOpsStatus {
  isOpenLead: boolean;
  receivedAt: Date | null;
  firstResponseDueAt: Date | null;
  firstResponseLogged: boolean;
  slaState: LeadSlaState;
  minutesUntilSlaDue: number | null;
  minutesPastSla: number | null;
  followUpDueAt: Date | null;
  needsFollowUp: boolean;
  conversationCount: number;
  hasSafeFailure: boolean;
  qualityState: LeadQualityState;
  priorityScore: number;
}

const OPEN_LEAD_STATUSES = new Set<Booking['status']>(['inquiry', 'proposal sent']);
const OUTBOUND_RESPONSE_PATTERN =
  /first response (sent|logged|delivered)|reply sent|response sent|customer contacted|proposal sent|email sent|whatsapp reply sent|instagram reply sent|outbound reply/i;

const toDate = (value?: string | null): Date | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const latestMatchingLogDate = (logs: ActivityLog[], pattern: RegExp): Date | null => {
  const matches = logs
    .filter((log) => pattern.test(`${log.action || ''} ${log.details || ''}`))
    .map((log) => toDate(log.date))
    .filter((date): date is Date => Boolean(date))
    .sort((a, b) => b.getTime() - a.getTime());

  return matches[0] || null;
};

const hasMatchingLog = (logs: ActivityLog[], pattern: RegExp): boolean =>
  logs.some((log) => pattern.test(`${log.action || ''} ${log.details || ''}`));

const getReceivedAt = (booking: Booking): Date | null =>
  toDate(booking.inquiryReceivedDate) || toDate(booking.createdAt) || toDate(booking.date);

const getFirstResponseLogged = (booking: Booking, logs: ActivityLog[]): boolean => {
  if (booking.status === 'proposal sent' || booking.status === 'confirmed' || booking.status === 'declined' || booking.status === 'cancelled') {
    return true;
  }

  return hasMatchingLog(logs, OUTBOUND_RESPONSE_PATTERN);
};

const getConversationCount = (booking: Booking, logs: ActivityLog[]): number => {
  const logCount = logs.filter((log) =>
    /inquiry created|customer message|inbound|reply|response|proposal sent|email|whatsapp|instagram|conversation/i.test(`${log.action || ''} ${log.details || ''}`)
  ).length;

  return Math.max(logCount, booking.specialNotes ? 1 : 0);
};

const getQualityState = (booking: Booking, logs: ActivityLog[]): LeadQualityState => {
  if (!booking.specialNotes && !hasMatchingLog(logs, /customer message|inbound/i)) return 'not_applicable';
  if (hasMatchingLog(logs, /quality check failed|reply qc failed/i)) return 'failed';
  if (hasMatchingLog(logs, /quality check passed|reply qc passed/i)) return 'passed';

  const latestQualityLog = logs
    .filter((log) => /reply quality check|quality check/i.test(log.action || ''))
    .slice()
    .sort((a, b) => (toDate(b.date)?.getTime() || 0) - (toDate(a.date)?.getTime() || 0))[0];

  if (latestQualityLog) {
    const details = latestQualityLog.details || '';
    if (/need staff review|no customer message|too short|unanswered|missing/i.test(details)) return 'needs_check';
    return 'passed';
  }

  const customerText = [
    booking.specialNotes || '',
    ...logs
      .filter((log) => /customer message|inbound|inquiry created/i.test(log.action || ''))
      .map((log) => log.details || ''),
  ].join('\n');

  return customerText.includes('?') ? 'needs_check' : 'not_applicable';
};

export const getLeadOpsStatus = (booking: Booking, now: Date = new Date()): LeadOpsStatus => {
  const logs = booking.activityLog || [];
  const isOpenLead = OPEN_LEAD_STATUSES.has(booking.status);
  const receivedAt = getReceivedAt(booking);
  const firstResponseDueAt = receivedAt
    ? new Date(receivedAt.getTime() + FIRST_RESPONSE_SLA_MINUTES * 60 * 1000)
    : null;
  const firstResponseLogged = getFirstResponseLogged(booking, logs);
  const minutesUntilSlaDue = firstResponseDueAt
    ? Math.ceil((firstResponseDueAt.getTime() - now.getTime()) / 60000)
    : null;
  const minutesPastSla = firstResponseDueAt && now.getTime() > firstResponseDueAt.getTime()
    ? Math.floor((now.getTime() - firstResponseDueAt.getTime()) / 60000)
    : null;

  let slaState: LeadSlaState = 'not_applicable';
  if (isOpenLead && firstResponseDueAt) {
    if (firstResponseLogged) {
      slaState = 'met';
    } else if (now.getTime() > firstResponseDueAt.getTime()) {
      slaState = 'overdue';
    } else {
      slaState = 'due';
    }
  }

  const latestOutboundAt =
    latestMatchingLogDate(logs, OUTBOUND_RESPONSE_PATTERN) ||
    (booking.status === 'proposal sent' ? toDate(booking.inquiryReceivedDate) || toDate(booking.createdAt) : null);
  const followUpDueAt = isOpenLead && firstResponseLogged && latestOutboundAt
    ? new Date(latestOutboundAt.getTime() + FOLLOW_UP_AFTER_HOURS * 60 * 60 * 1000)
    : null;

  const needsFollowUp = Boolean(followUpDueAt && now.getTime() >= followUpDueAt.getTime());
  const hasSafeFailure = hasMatchingLog(logs, /safe failure|integration failure|webhook failure|failed to create inquiry/i);
  const qualityState = getQualityState(booking, logs);

  const priorityScore =
    (hasSafeFailure ? 1000 : 0) +
    (slaState === 'overdue' ? 800 + Math.min(minutesPastSla || 0, 240) : 0) +
    (needsFollowUp ? 400 : 0) +
    (qualityState === 'failed' ? 250 : qualityState === 'needs_check' ? 100 : 0);

  return {
    isOpenLead,
    receivedAt,
    firstResponseDueAt,
    firstResponseLogged,
    slaState,
    minutesUntilSlaDue,
    minutesPastSla,
    followUpDueAt,
    needsFollowUp,
    conversationCount: getConversationCount(booking, logs),
    hasSafeFailure,
    qualityState,
    priorityScore,
  };
};

export const formatLeadDuration = (minutes: number): string => {
  const absoluteMinutes = Math.max(0, Math.abs(minutes));
  if (absoluteMinutes < 60) return `${absoluteMinutes}m`;

  const hours = Math.floor(absoluteMinutes / 60);
  const mins = absoluteMinutes % 60;
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;

  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours > 0 ? `${days}d ${remainingHours}h` : `${days}d`;
};
