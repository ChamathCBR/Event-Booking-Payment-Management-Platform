import { describe, expect, it } from 'vitest';
import { getLeadOpsStatus } from '../lib/leadOps';
import { Booking } from '../types';

const baseBooking: Booking = {
  id: 'lead-1',
  createdAt: '2026-05-22T08:00:00.000Z',
  inquiryReceivedDate: '2026-05-22T08:00:00.000Z',
  customer: { name: 'Aisha', email: 'aisha@example.com', telephone: '+971501234567' },
  celebrantName: '',
  celebrantAge: '',
  celebrantGender: '',
  date: '2026-06-14',
  time: '14:00',
  eventType: 'Birthday',
  groupSize: 12,
  experience: 'Chaos Karts',
  source: 'Instagram',
  totalPrice: 3630,
  status: 'inquiry',
  timeline: [],
};

describe('getLeadOpsStatus', () => {
  it('marks a fresh inquiry as needing first reply before SLA expiry', () => {
    const status = getLeadOpsStatus(baseBooking, new Date('2026-05-22T08:02:00.000Z'));

    expect(status.slaState).toBe('due');
    expect(status.minutesUntilSlaDue).toBe(3);
  });

  it('marks an unreplied inquiry as SLA overdue after five minutes', () => {
    const status = getLeadOpsStatus(baseBooking, new Date('2026-05-22T08:07:00.000Z'));

    expect(status.slaState).toBe('overdue');
    expect(status.minutesPastSla).toBe(2);
  });

  it('does not count a drafted reply as a sent first response', () => {
    const status = getLeadOpsStatus({
      ...baseBooking,
      activityLog: [{
        id: 'draft-1',
        date: '2026-05-22T08:01:00.000Z',
        user: 'System',
        action: 'First Response Drafted',
        details: 'Hi Aisha, thanks for reaching out.',
      }],
    }, new Date('2026-05-22T08:07:00.000Z'));

    expect(status.firstResponseLogged).toBe(false);
    expect(status.slaState).toBe('overdue');
  });

  it('does not require first reply once a proposal has been sent', () => {
    const status = getLeadOpsStatus({
      ...baseBooking,
      status: 'proposal sent',
      activityLog: [{
        id: 'log-1',
        date: '2026-05-22T08:03:00.000Z',
        user: 'Staff',
        action: 'Proposal Sent',
      }],
    }, new Date('2026-05-22T08:07:00.000Z'));

    expect(status.firstResponseLogged).toBe(true);
    expect(status.slaState).toBe('met');
  });

  it('marks follow-up due after silence from a sent proposal', () => {
    const status = getLeadOpsStatus({
      ...baseBooking,
      status: 'proposal sent',
      activityLog: [{
        id: 'log-proposal',
        date: '2026-05-22T08:03:00.000Z',
        user: 'Staff',
        action: 'Proposal Sent',
      }],
    }, new Date('2026-05-23T08:04:00.000Z'));

    expect(status.firstResponseLogged).toBe(true);
    expect(status.needsFollowUp).toBe(true);
  });

  it('flags customer questions for reply quality review', () => {
    const status = getLeadOpsStatus({
      ...baseBooking,
      specialNotes: 'Can you do a 4pm slot? Is food included?',
    }, new Date('2026-05-22T08:01:00.000Z'));

    expect(status.qualityState).toBe('needs_check');
  });

  it('keeps webhook quality checks in review when the audit log names gaps', () => {
    const status = getLeadOpsStatus({
      ...baseBooking,
      specialNotes: 'Can you do a 4pm slot?',
      activityLog: [{
        id: 'qc-1',
        date: '2026-05-22T08:01:00.000Z',
        user: 'System',
        action: 'Reply Quality Check',
        details: '1 customer question(s) need staff review',
      }],
    }, new Date('2026-05-22T08:01:00.000Z'));

    expect(status.qualityState).toBe('needs_check');
  });
});
