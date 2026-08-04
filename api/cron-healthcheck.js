/**
 * Scheduled production health check.
 *
 * Probes a handful of high-signal production behaviours and emails when the
 * overall verdict CHANGES (ok -> degraded, or degraded -> ok). It deliberately
 * does not email on every failing run: a sustained outage would flood the inbox
 * and train everyone to ignore the alerts.
 *
 * Motivated by a real incident: rate limiting keyed on `req.ip` behind Vercel's
 * proxy, so every visitor shared one bucket and customers hit "Too many
 * requests" at checkout. Nothing alerted; it was found by reading logs for an
 * unrelated reason. `checkRateLimitHealth` below watches for that exact
 * fingerprint.
 *
 * Schedule lives in vercel.json. Auth: Vercel sends `Authorization: Bearer
 * $CRON_SECRET`.
 */
import nodemailer from 'nodemailer';
import { supabaseAdmin as adminDb } from '../lib/supabase-admin.js';

export const maxDuration = 30;

const STATE_ID = 'production';
const BASE_URL = process.env.HEALTHCHECK_BASE_URL || 'https://activegamesevents.com';

/**
 * A fresh request should see almost the whole rate-limit budget available.
 * If a first request already sees most of the budget consumed, requests from
 * different clients are landing in the same bucket — the incident above.
 * 0.5 is deliberately loose: it will not trip on ordinary shared-NAT traffic,
 * only on a bucket being drained by aggregate load.
 */
export const RATE_LIMIT_HEALTHY_RATIO = 0.5;

/**
 * Both fields are optional on purpose: absent headers are a failure mode we
 * must report, not a call signature we can rule out.
 * @param {{ limit?: unknown, remaining?: unknown }} [headers]
 */
/**
 * bookings' RLS policies (supabase/migrations/20260708000001_lockdown_bookings_anon_access.sql)
 * grant any *authenticated* Supabase session unrestricted read/write on the
 * whole table — there is no staff-specific role claim, because none of the
 * real staff accounts carry one. The only thing standing between that and
 * full public exposure is this project's GoTrue "disable signup" setting,
 * which lives outside version control and isn't covered by RLS, CI, or any
 * other check. If it's ever flipped — by mistake, or during a project
 * restore — this is what notices.
 * @param {{ disableSignup?: unknown, error?: string }} [settings]
 */
export function checkAuthSignupHealth({ disableSignup, error } = {}) {
  if (error) return { ok: false, detail: `request failed: ${error}` };
  if (disableSignup === true) return { ok: true, detail: 'disable_signup=true' };
  return {
    ok: false,
    detail: `disable_signup=${disableSignup} — PUBLIC SIGNUP MAY BE OPEN; bookings RLS treats any authenticated user as staff`,
  };
}

export function checkRateLimitHealth({ limit, remaining } = {}) {
  const lim = Number(limit);
  const rem = Number(remaining);
  if (!Number.isFinite(lim) || !Number.isFinite(rem)) {
    return { ok: false, detail: 'rate-limit headers missing (standardHeaders disabled?)' };
  }
  if (lim <= 0) return { ok: false, detail: `nonsensical rate limit: ${lim}` };
  const ratio = rem / lim;
  if (ratio < RATE_LIMIT_HEALTHY_RATIO) {
    return {
      ok: false,
      detail: `fresh request saw remaining=${rem}/${lim} — clients may be sharing one bucket`,
    };
  }
  return { ok: true, detail: `remaining=${rem}/${lim}` };
}

/**
 * Turn raw observations into per-check verdicts. Pure: no I/O, no clock.
 * `obs` shape: { site, calendarFeed, stripeWebhook: {status|error}, rateLimit: {limit, remaining} }
 */
export function evaluateProbes(obs = {}) {
  const results = [];

  const statusCheck = (name, got, want, describe) => {
    if (got?.error) return { name, ok: false, detail: `request failed: ${got.error}` };
    const ok = got?.status === want;
    return { name, ok, detail: ok ? `HTTP ${got?.status}` : describe(got?.status) };
  };

  results.push(statusCheck('site', obs.site, 200, (s) => `expected HTTP 200, got ${s}`));

  // 401 is the healthy answer: the feed exists and is refusing unauthenticated
  // access. 500 means CALENDAR_FEED_TOKEN is unset; 200 would mean a PII feed
  // is being served to anyone.
  results.push(
    statusCheck('calendar-feed-auth', obs.calendarFeed, 401, (s) =>
      s === 500
        ? 'HTTP 500 — CALENDAR_FEED_TOKEN not configured'
        : s === 200
          ? 'HTTP 200 — PII FEED IS UNPROTECTED'
          : `expected HTTP 401, got ${s}`,
    ),
  );

  // 400 = alive and rejecting an unsigned payload. 200 would mean it accepted one.
  results.push(
    statusCheck('stripe-webhook', obs.stripeWebhook, 400, (s) =>
      s === 200
        ? 'HTTP 200 — accepted an UNSIGNED payload'
        : `expected HTTP 400, got ${s}`,
    ),
  );

  const rl = checkRateLimitHealth(obs.rateLimit || {});
  results.push({ name: 'rate-limit-isolation', ...rl });

  const auth = checkAuthSignupHealth(obs.authSettings || {});
  results.push({ name: 'auth-signup-disabled', ...auth });

  return results;
}

export function summarize(results = []) {
  const failing = results.filter((r) => !r.ok);
  return { status: failing.length ? 'degraded' : 'ok', failing };
}

/**
 * Alert only when the verdict changes. Returns 'broke', 'recovered', or null.
 * An unknown previous state (first ever run) counts as 'ok' so a healthy first
 * run stays silent, but a broken first run still alerts.
 */
export function decideAlert(previousStatus, currentStatus) {
  const prev = previousStatus === 'degraded' ? 'degraded' : 'ok';
  if (prev === currentStatus) return null;
  return currentStatus === 'degraded' ? 'broke' : 'recovered';
}

export function buildAlertEmail(transition, results, baseUrl = BASE_URL) {
  const { failing } = summarize(results);
  const broke = transition === 'broke';
  const subject = broke
    ? `[Active Games] Production degraded: ${failing.map((f) => f.name).join(', ')}`
    : '[Active Games] Production recovered';

  const rows = results
    .map(
      (r) =>
        `<tr><td style="padding:4px 10px">${r.ok ? '✅' : '❌'}</td>` +
        `<td style="padding:4px 10px"><code>${r.name}</code></td>` +
        `<td style="padding:4px 10px">${r.detail}</td></tr>`,
    )
    .join('');

  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif">
  <h2>${broke ? 'Production check failing' : 'Production check recovered'}</h2>
  <p>Target: <code>${baseUrl}</code></p>
  <table style="border-collapse:collapse;font-size:14px">${rows}</table>
  ${broke ? '<p style="color:#666">You will not get another email about this until it recovers.</p>' : ''}
</div>`;

  return { subject, html };
}

async function probe(url, init) {
  try {
    const res = await fetch(url, { redirect: 'manual', ...init });
    return { status: res.status, headers: res.headers };
  } catch (err) {
    return { error: err?.message || String(err) };
  }
}

// GoTrue's settings endpoint is unauthenticated in the sense that it needs no
// user session — but it still requires a project API key in `apikey`. Any
// valid key works (this only reads project-level config, same tier of
// sensitivity as the anon key that already ships in the client bundle), so
// the service-role key already available to this cron is fine to reuse here
// rather than wiring in a second credential just for this probe.
async function probeAuthSettings() {
  const url = `${process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''}/auth/v1/settings`;
  try {
    const res = await fetch(url, {
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY || '' },
    });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const json = await res.json();
    return { disableSignup: json?.disable_signup };
  } catch (err) {
    return { error: err?.message || String(err) };
  }
}

async function runProbes() {
  // Sequential and rate-limit probe FIRST: later probes consume budget from the
  // same bucket, which would make the isolation check read low for the wrong reason.
  const rateLimitRes = await probe(`${BASE_URL}/api/health`);
  const rateLimit = {
    limit: rateLimitRes.headers?.get?.('ratelimit-limit'),
    remaining: rateLimitRes.headers?.get?.('ratelimit-remaining'),
  };

  const site = await probe(`${BASE_URL}/`);
  const calendarFeed = await probe(`${BASE_URL}/api/calendar-feed`);
  const stripeWebhook = await probe(`${BASE_URL}/api/stripe-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'healthcheck.probe' }),
  });
  const authSettings = await probeAuthSettings();

  return { site, calendarFeed, stripeWebhook, rateLimit, authSettings };
}

async function sendAlert(transition, results) {
  const emailUser = process.env.EMAIL_USER;
  const emailPass = process.env.EMAIL_PASS;
  if (!emailUser || !emailPass) {
    console.error('[cron-healthcheck] EMAIL_USER/EMAIL_PASS not configured — cannot alert');
    return { success: false, error: 'email not configured' };
  }
  const { subject, html } = buildAlertEmail(transition, results);
  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: emailUser, pass: emailPass },
    });
    const info = await transporter.sendMail({
      from: `"Active Games Monitoring" <${emailUser}>`,
      to: process.env.ALERT_EMAIL_TO || emailUser,
      subject,
      html,
    });
    console.log(`[cron-healthcheck] alert sent (${transition}), messageId: ${info.messageId}`);
    return { success: true };
  } catch (err) {
    console.error('[cron-healthcheck] alert send FAILED:', err?.message || err);
    return { success: false, error: err?.message };
  }
}

export default async function handler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error('[cron-healthcheck] CRON_SECRET not configured — refusing to run');
    return res.status(500).json({ error: 'CRON_SECRET not configured' });
  }
  const auth = req.headers?.authorization || '';
  if (auth !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const results = evaluateProbes(await runProbes());
  const { status, failing } = summarize(results);
  console.log(`[cron-healthcheck] verdict=${status}`, JSON.stringify(results));

  let previousStatus = 'ok';
  if (adminDb) {
    const { data } = await adminDb
      .from('health_state').select('status').eq('id', STATE_ID).maybeSingle();
    if (data?.status) previousStatus = data.status;
  } else {
    console.error('[cron-healthcheck] adminDb unavailable — cannot read previous state');
  }

  const transition = decideAlert(previousStatus, status);
  let alerted = false;

  if (transition) {
    const sent = await sendAlert(transition, results);
    alerted = sent.success;
    // Only latch the new state once the alert actually went out, so a mail
    // failure retries next run instead of silently swallowing the incident.
    if (adminDb && alerted) {
      await adminDb.from('health_state').upsert({
        id: STATE_ID,
        status,
        detail: failing.map((f) => `${f.name}: ${f.detail}`).join('; ') || null,
        changed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  } else if (adminDb) {
    await adminDb.from('health_state')
      .upsert({ id: STATE_ID, status, updated_at: new Date().toISOString() });
  }

  return res.status(200).json({ status, transition, alerted, results });
}
