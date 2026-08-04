import { describe, it, expect } from 'vitest';
import { ACTIVITY_EVENTS, isIdleExpired } from '../hooks/useIdleLogout';
import { SESSION_INACTIVITY_MS, SESSION_TIMEBOX_MS } from '../lib/sessionPolicy';

const HOUR = 60 * 60 * 1000;
const NOW = 1_785_000_000_000; // fixed epoch; no wall-clock dependence

describe('session policy constants', () => {
  it('matches the server-side rules configured in Supabase Auth', () => {
    // If these change, update Authentication → Sessions in the Supabase
    // dashboard to match, or the client and server will expire out of step.
    expect(SESSION_INACTIVITY_MS).toBe(8 * HOUR);
    expect(SESSION_TIMEBOX_MS).toBe(4 * 24 * HOUR);
  });
});

describe('isIdleExpired', () => {
  it('keeps the session while the user is interacting', () => {
    expect(isIdleExpired(NOW - 5 * HOUR, NOW)).toBe(false);
  });

  it('expires exactly at the inactivity threshold', () => {
    expect(isIdleExpired(NOW - SESSION_INACTIVITY_MS, NOW)).toBe(true);
    expect(isIdleExpired(NOW - SESSION_INACTIVITY_MS + 1, NOW)).toBe(false);
  });

  it('expires an unattended machine left overnight', () => {
    expect(isIdleExpired(NOW - 14 * HOUR, NOW)).toBe(true);
  });

  it('expires after a long sleep/wake jump rather than silently rearming', () => {
    // Machine suspended for three days: the interval fires late and must see
    // the full elapsed delta, not a fresh clock.
    expect(isIdleExpired(NOW - 72 * HOUR, NOW)).toBe(true);
  });

  it('fails closed when the stored timestamp is missing or corrupt', () => {
    // readLastActivity() returns 0 for absent/NaN values.
    expect(isIdleExpired(0, NOW)).toBe(true);
  });
});

describe('activity events', () => {
  it('counts only genuine human interaction', () => {
    expect([...ACTIVITY_EVENTS]).toEqual([
      'pointerdown',
      'keydown',
      'wheel',
      'touchstart',
    ]);
  });

  // This is the regression that would silently reintroduce the always-on-tab
  // problem: a tab regaining focus is the window manager's doing, not a
  // person's, so it must never renew an idle session.
  it.each(['visibilitychange', 'focus', 'blur', 'mousemove'])(
    'does not treat %s as activity',
    event => {
      expect(ACTIVITY_EVENTS).not.toContain(event);
    }
  );
});
