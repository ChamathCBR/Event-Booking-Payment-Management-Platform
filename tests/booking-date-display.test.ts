import { describe, expect, it } from 'vitest';
import {
  formatEventDateTime,
  formatReceivedDateTime,
  getReceivedTimestampMs,
} from '../lib/bookingDateDisplay';

describe('booking date display helpers', () => {
  it('uses createdAt time when older automated leads only stored a received date', () => {
    expect(formatReceivedDateTime('2026-05-22', '2026-05-21T21:13:29.232Z')).toBe('22 May 2026, 01:13');
  });

  it('does not invent a received time when only a date is available', () => {
    expect(formatReceivedDateTime('2026-05-22')).toBe('22 May 2026');
  });

  it('does not display dangling event time text when the event date or time is missing', () => {
    expect(formatEventDateTime({ date: '', time: '' })).toBe('Date TBD');
    expect(formatEventDateTime({ date: '2026-06-22T00:00:00.000Z', time: '' })).toBe('22 Jun 2026');
    expect(formatEventDateTime({ date: '2026-06-22', time: '16:00' })).toBe('22 Jun 2026 at 16:00');
  });

  it('sorts date-only automated leads by their real createdAt timestamp', () => {
    const older = getReceivedTimestampMs({
      inquiryReceivedDate: '2026-05-22',
      createdAt: '2026-05-21T21:13:29.232Z',
      date: '',
    });
    const newer = getReceivedTimestampMs({
      inquiryReceivedDate: '2026-05-21T21:36:58.097Z',
      createdAt: '2026-05-21T21:36:58.095Z',
      date: '',
    });

    expect(newer).toBeGreaterThan(older);
  });
});
