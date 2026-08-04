import { describe, it, expect, vi } from 'vitest';

// The module initialises a Supabase client at import time.
vi.mock('../lib/supabase-admin.js', () => ({ supabaseAdmin: null }));
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }));

import {
  checkRateLimitHealth,
  checkAuthSignupHealth,
  evaluateProbes,
  summarize,
  decideAlert,
  buildAlertEmail,
  RATE_LIMIT_HEALTHY_RATIO,
} from '../api/cron-healthcheck.js';

const healthy = {
  site: { status: 200 },
  calendarFeed: { status: 401 },
  stripeWebhook: { status: 400 },
  rateLimit: { limit: '60', remaining: '59' },
  authSettings: { disableSignup: true },
};

describe('checkRateLimitHealth', () => {
  it('accepts a fresh request seeing nearly the full budget', () => {
    expect(checkRateLimitHealth({ limit: 60, remaining: 59 }).ok).toBe(true);
  });

  // This is the incident: every client keyed to one bucket, so a first
  // request already finds the budget drained.
  it('flags a drained bucket on a fresh request', () => {
    const r = checkRateLimitHealth({ limit: 60, remaining: 2 });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/sharing one bucket/);
  });

  it('flags an entirely exhausted budget', () => {
    expect(checkRateLimitHealth({ limit: 60, remaining: 0 }).ok).toBe(false);
  });

  it('accepts string headers (fetch returns strings)', () => {
    expect(checkRateLimitHealth({ limit: '60', remaining: '59' }).ok).toBe(true);
  });

  it('flags missing headers rather than silently passing', () => {
    expect(checkRateLimitHealth({}).ok).toBe(false);
    expect(checkRateLimitHealth({ limit: undefined, remaining: undefined }).detail).toMatch(/missing/);
  });

  it('flags a nonsensical limit', () => {
    expect(checkRateLimitHealth({ limit: 0, remaining: 0 }).ok).toBe(false);
  });

  it('sits exactly on the documented threshold', () => {
    const atThreshold = { limit: 100, remaining: 100 * RATE_LIMIT_HEALTHY_RATIO };
    expect(checkRateLimitHealth(atThreshold).ok).toBe(true);
    expect(checkRateLimitHealth({ limit: 100, remaining: 49 }).ok).toBe(false);
  });
});

describe('checkAuthSignupHealth', () => {
  it('passes when signup is disabled', () => {
    expect(checkAuthSignupHealth({ disableSignup: true }).ok).toBe(true);
  });

  it('fails when signup is enabled', () => {
    const r = checkAuthSignupHealth({ disableSignup: false });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/PUBLIC SIGNUP/);
  });

  it('fails on a request error rather than assuming the safe default', () => {
    const r = checkAuthSignupHealth({ error: 'timeout' });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/timeout/);
  });

  it('fails when disableSignup is missing from the response', () => {
    expect(checkAuthSignupHealth({}).ok).toBe(false);
  });
});

describe('evaluateProbes', () => {
  it('reports all green for a healthy production', () => {
    expect(summarize(evaluateProbes(healthy)).status).toBe('ok');
  });

  it('flags the site being down', () => {
    const r = evaluateProbes({ ...healthy, site: { status: 503 } });
    expect(r.find((x) => x.name === 'site')?.ok).toBe(false);
  });

  it('flags a missing calendar token (500) with a specific cause', () => {
    const r = evaluateProbes({ ...healthy, calendarFeed: { status: 500 } });
    const c = r.find((x) => x.name === 'calendar-feed-auth');
    expect(c?.ok).toBe(false);
    expect(c?.detail).toMatch(/CALENDAR_FEED_TOKEN not configured/);
  });

  // Worse than an outage: a PII feed served to anyone.
  it('loudly flags an unprotected calendar feed (200)', () => {
    const c = evaluateProbes({ ...healthy, calendarFeed: { status: 200 } })
      .find((x) => x.name === 'calendar-feed-auth');
    expect(c?.ok).toBe(false);
    expect(c?.detail).toMatch(/UNPROTECTED/);
  });

  it('flags the webhook accepting an unsigned payload', () => {
    const c = evaluateProbes({ ...healthy, stripeWebhook: { status: 200 } })
      .find((x) => x.name === 'stripe-webhook');
    expect(c?.ok).toBe(false);
    expect(c?.detail).toMatch(/UNSIGNED/);
  });

  it('treats a network failure as a failed check, not a pass', () => {
    const c = evaluateProbes({ ...healthy, site: { error: 'ECONNREFUSED' } })
      .find((x) => x.name === 'site');
    expect(c?.ok).toBe(false);
    expect(c?.detail).toMatch(/ECONNREFUSED/);
  });

  it('returns a verdict for every probe even with empty input', () => {
    const names = evaluateProbes({}).map((r) => r.name);
    expect(names).toEqual(['site', 'calendar-feed-auth', 'stripe-webhook', 'rate-limit-isolation', 'auth-signup-disabled']);
    expect(summarize(evaluateProbes({})).status).toBe('degraded');
  });

  // The bookings RLS policy grants any *authenticated* Supabase session full
  // read/write (see supabase/migrations/20260708000001_lockdown_bookings_anon_access.sql)
  // — it has no staff-specific role claim. The only thing standing between that
  // and "anyone on the internet can self-register and pull the whole customer
  // database" is this single GoTrue project setting, which is not version
  // controlled, not covered by RLS, and not otherwise monitored.
  it('passes when public signup is confirmed disabled', () => {
    const c = evaluateProbes({ ...healthy, authSettings: { disableSignup: true } })
      .find((x) => x.name === 'auth-signup-disabled');
    expect(c?.ok).toBe(true);
  });

  it('loudly flags public signup being enabled — bookings RLS has no other defense', () => {
    const c = evaluateProbes({ ...healthy, authSettings: { disableSignup: false } })
      .find((x) => x.name === 'auth-signup-disabled');
    expect(c?.ok).toBe(false);
    expect(c?.detail).toMatch(/PUBLIC SIGNUP/);
  });

  it('treats a failed settings request as a failed check, not a pass', () => {
    const c = evaluateProbes({ ...healthy, authSettings: { error: 'ECONNREFUSED' } })
      .find((x) => x.name === 'auth-signup-disabled');
    expect(c?.ok).toBe(false);
    expect(c?.detail).toMatch(/ECONNREFUSED/);
  });

  it('does not pass on a missing/undefined disableSignup value', () => {
    // Absent field is not proof signup is disabled — GoTrue always returns this
    // field today, so its absence means the response shape changed and we
    // should fail loud rather than assume the safe default.
    const c = evaluateProbes({ ...healthy, authSettings: {} })
      .find((x) => x.name === 'auth-signup-disabled');
    expect(c?.ok).toBe(false);
  });
});

describe('decideAlert', () => {
  it('alerts when healthy turns degraded', () => {
    expect(decideAlert('ok', 'degraded')).toBe('broke');
  });

  it('alerts once on recovery', () => {
    expect(decideAlert('degraded', 'ok')).toBe('recovered');
  });

  // The whole point of the state latch: no inbox flood during an outage.
  it('stays silent while a known outage continues', () => {
    expect(decideAlert('degraded', 'degraded')).toBeNull();
  });

  it('stays silent while healthy', () => {
    expect(decideAlert('ok', 'ok')).toBeNull();
  });

  it('treats an unknown previous state as healthy', () => {
    expect(decideAlert(undefined, 'ok')).toBeNull();
    expect(decideAlert(undefined, 'degraded')).toBe('broke');
    expect(decideAlert(null, 'degraded')).toBe('broke');
  });
});

describe('buildAlertEmail', () => {
  it('names the failing checks in the subject', () => {
    const results = evaluateProbes({ ...healthy, site: { status: 500 } });
    const { subject } = buildAlertEmail('broke', results);
    expect(subject).toMatch(/degraded/);
    expect(subject).toContain('site');
  });

  it('uses a recovery subject and drops the suppression note', () => {
    const { subject, html } = buildAlertEmail('recovered', evaluateProbes(healthy));
    expect(subject).toMatch(/recovered/i);
    expect(html).not.toMatch(/until it recovers/);
  });

  it('explains that no further emails will arrive until recovery', () => {
    const { html } = buildAlertEmail('broke', evaluateProbes({ ...healthy, site: { status: 500 } }));
    expect(html).toMatch(/until it recovers/);
  });

  it('lists every probe with its verdict', () => {
    const { html } = buildAlertEmail('broke', evaluateProbes({ ...healthy, site: { status: 500 } }));
    for (const n of ['site', 'calendar-feed-auth', 'stripe-webhook', 'rate-limit-isolation']) {
      expect(html).toContain(n);
    }
    expect(html).toContain('❌');
    expect(html).toContain('✅');
  });
});
