# Security

## ⚠️ Action required: rotate the secrets that were committed to git

Two environment files with **live** secrets were tracked in this repository and
are present in git **history**: `.env.vercel.production` and `server/.env`.
This branch removes them from tracking and blocks them via `.gitignore`, but
**removing a file from the current commit does not remove it from history.**
Anyone with clone access (past or present) can still read the old values, so
every secret below must be **rotated**. Removing from tracking is necessary but
not sufficient.

### Rotate these now (in the upstream system, then update Vercel env vars)

| Secret | Where to rotate | Notes |
|---|---|---|
| `STRIPE_SECRET_KEY` (`sk_live_…`) | Stripe Dashboard → Developers → API keys → **Roll key** | This is a **live** key — it can create charges & refunds. Prefer a **restricted** key scoped to only the operations this app needs. |
| `STRIPE_WEBHOOK_SECRET` (`whsec_…`) | Stripe Dashboard → Webhooks → endpoint → **Roll signing secret** | |
| `EMAIL_PASS` (Gmail app password) | Google Account → Security → App passwords → **revoke & recreate** | Not the account password; revoke the leaked app password. |
| `WEBHOOK_SECRET`, `CHATBASE_SECRET`, `REVIO_WEBHOOK_SECRET`, `CRON_SECRET` | Generate new: `openssl rand -hex 32` | Update every inbound integration (Chatbase/Revio/website/cron) with the new value. |
| `FIREBASE_SERVICE_ACCOUNT` (RSA private key) | Google Cloud Console → IAM → Service Accounts → **delete the leaked key, create a new one** | The committed JSON contains a live `-----BEGIN PRIVATE KEY-----` granting admin access to the Firebase/GCP project. High priority. |
| `BROWSERLESS` token | browserless.io dashboard → regenerate API token | |
| `FEVER_USERNAME` / `FEVER_PASSWORD` | FeverUp partner account → change password | |
| `GEMINI_API_KEY` | Google AI Studio / Cloud → regenerate key | |

These were confirmed present in `.env.vercel.production` / `server/.env` by direct
inspection of the git history of those two files (`git show <commit>:<path>`).

### `SUPABASE_SERVICE_ROLE_KEY` — rotate, but for a different reason than the table above

An earlier pass of this audit incorrectly stated this key was found in
`.env.vercel.production` / `server/.env`. That was **not verified and does not hold
up** — neither file, at any commit in history, contains any Supabase reference.
That claim has been corrected here and should not be repeated.

What direct inspection *did* find, and is real:

- `lib/supabase-admin.js` and `api/webhook-inquiry.js` (both live, currently-deployed
  files) hardcoded a Supabase key as a local-dev fallback. Decoding the JWT claims
  (metadata only) showed `role: anon` — the anon key is meant to be public, so this
  wasn't a new secret, but hardcoding any real key in tracked source is bad practice.
  **Fixed on this branch** — both now throw if the env var isn't set, no embedded
  literal.
- An older, now-replaced line in `lib/supabase-admin.js`'s git history hardcoded a
  literal in Supabase's `sb_secret_…` service-key format (not a placeholder — that's
  a real credential shape) as a fallback for `SUPABASE_SERVICE_ROLE_KEY`. That value
  is still sitting in git history for a currently-tracked file.
- A committed `.specstory/history/2026-04-30_12-01-06Z.md` AI-chat transcript (still
  tracked) has the anon key pasted into it.
- A number of files under `dev-scripts/` and `server/test-supa.js` reference
  `sb_secret_`-shaped strings; whether these are real values or incidental text was
  **not fully verified** — grepping/printing them was correctly blocked by this
  environment's safety tooling (even masked, a live credential fragment shouldn't hit
  a transcript). Review these files directly before assuming they're clean.

**Bottom line:** rotate `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings →
API → rotate service_role) — the evidence for it is different from what was
originally claimed, but real key material for this project has demonstrably been
hardcoded in tracked source at least once. Rotating the env var alone does not help
against literals hardcoded in *other* files — check `dev-scripts/` for the same
pattern before considering this closed.

### Optional but recommended: purge from git history

After rotating, scrub the old values from history so they can't be mined:

```bash
# with git-filter-repo (preferred)
git filter-repo --path .env.vercel.production --path server/.env --invert-paths
# then force-push and have all collaborators re-clone
```

(Rotation is what actually neutralizes the leak; history purge is defense in depth.)

## Row-Level Security (RLS) on `public.bookings`

`bookings` is a single denormalized table holding all customer PII, payments and
signed waivers. The browser uses the **public anon key**, so RLS is the only
thing standing between an anonymous visitor and the whole database.

- **Applied fix (this branch):** `supabase/migrations/20260708000000_harden_bookings_delete_policy.sql`
  removes anonymous `DELETE` (nothing in the app hard-deletes bookings). Apply it:
  `supabase db push` (or run it via the Supabase SQL editor / MCP).
- **Staged fix:** `supabase/migrations/20260708000001_lockdown_bookings_anon_access.sql.staged`
  removes anonymous `SELECT/INSERT/UPDATE` too. It is **not** applied because the
  public customer pages currently read/write `bookings` directly via anon. Do the
  server-endpoint refactor described in that file's header first, deploy, verify a
  real proposal → waiver → deposit flow, **then** rename to `.sql` and apply.

## Supabase project configuration (dashboard, not code)

- **`bookings` RLS is now scoped to staff on all four verbs — DONE** (2026-08-04). The policies were
  `TO authenticated USING (true)`, which authorizes any valid GoTrue session rather than
  staff specifically; `20260804000001_scope_bookings_rls_to_staff.sql` narrows them to an
  `app_metadata.role` lookup via `public.is_staff_session()`, with an owner-address
  break-glass. SELECT/INSERT/UPDATE were narrowed first; DELETE followed in
  `20260804000003` once confirmed that nothing in the app hard-deletes a booking (deletions
  are soft — a status change), so the policy guarded an unexercised capability. The role is read from `auth.users` keyed on `auth.uid()`, **not** from the
  JWT — a claim is a snapshot taken at sign-in, so a JWT-reading policy would have refused
  every session issued before the backfill (68 live, 0 re-issued at the time).
- **Lead-ops table grants — DONE** (2026-08-04). `lead_source_events`, `lead_tasks`,
  `message_threads` and `agent_response_audits` were created with RLS enabled but kept
  Supabase's default grants, so `anon` and `authenticated` held full privileges including
  TRUNCATE. Note that "RLS with no policies denies everything" is **not** true of TRUNCATE —
  RLS does not mediate it, the grant is the only control (verified empirically). Revoked in
  `20260804000004`; only `service_role` reaches these tables, which is all the server ever used.
- **Disable public sign-ups — DONE** (verified 2026-08-04: `/auth/v1/settings` reports
  `disable_signup: true`). This is load-bearing, not cosmetic: the `bookings` RLS policies
  grant full read/write to `TO authenticated USING (true)`, with no predicate narrowing that to
  staff, so anyone who could self-register would get the whole customer database. Because it is
  a dashboard setting — not version controlled, not covered by RLS or CI — the healthcheck cron
  (`api/cron-healthcheck.js`, probe `auth-signup-disabled`) now alerts if it is ever flipped
  back. Staff accounts should still be created via the admin API / dashboard only.
- **Leaked Password Protection — DONE.** Confirmed enabled in the dashboard on 2026-08-04
  ("Prevent use of leaked passwords", Auth → Providers → Email). Rejects passwords found in the
  HaveIBeenPwned corpus, on sign-up and password change.
  <br>Two things to keep in mind about this one. It is **not readable programmatically** —
  GoTrue's public `/auth/v1/settings` exposes no password-policy fields (only `disable_signup`,
  `mailer_autoconfirm`, `phone_autoconfirm`, `passkeys_enabled`, `saml_*`, `sms_provider`,
  `external`), and reading the real value needs a Management API personal access token, a
  different credential from the service-role key. The dashboard is the only source of truth.
  And it is **not advisor-flagged**, so nothing alerts if it is ever switched back off.
  (An earlier version of this entry claimed the advisor flagged it and that it was outstanding;
  both were wrong.)
- **Remaining password-policy gaps (same dashboard page) — OUTSTANDING.** Observed 2026-08-04:
  * **Minimum password length is 6.** Supabase's own guidance is that "anything less than 8
    characters is not recommended". These 15 accounts hold read/write over the entire customer
    database, so this is the weakest link in the set.
  * **Password requirements are unset** ("Select an option"). The recommended setting requires
    digits, lower- and upper-case letters, and symbols.
  * **"Secure password change" is OFF and "Require current password when updating" is OFF.**
    Together these mean a signed-in session can change the account's password without
    reauthenticating or knowing the current one. That compounds badly with this project's
    session history: sessions never expired until 2026-08-02 (the oldest was 89 days), and
    long-lived unattended dashboard tabs are a documented pattern here — see
    `20260802` session-expiry work and the egress investigation. The practical effect is that
    reaching an unattended logged-in tab lets someone silently take the account over, not just
    use it while they are sat there.
  <br>All four are dashboard-only settings; there is no migration or API path from this repo.
- `public.set_updated_at()` mutable `search_path` — **DONE**. All three functions in `public`
  (`set_updated_at`, `set_bookings_updated_at`, `record_stripe_payment`) now pin
  `set search_path = ''`, verified against production.

## Authorization gaps

- **`verifyAdmin` authenticates but does not authorize — FIXED (code).** `verifyAdmin`
  accepts any valid Supabase user token, so on its own *every* signed-in user could call the
  user-management endpoints. The `/api/users*` routes are now additionally gated on
  `requireAdminRole` (accepts `app_metadata.role === 'admin'` **or** an `ADMIN_EMAILS`
  allow-list; falls back to `ADMIN_EMAIL` / the owner address so the owner is never locked
  out, everyone else is denied). **Action for you:** set `ADMIN_EMAILS` (comma-separated) in
  Vercel to the exact staff who may manage accounts, and **disable public sign-ups** (above)
  — otherwise anyone can still self-register a non-admin staff login.
- **`/api/gemini/generate` proxy — FIXED (code).** Now requires a valid Supabase session
  (`verifyAdmin`); the staff `TimelineView` sends the token via `authFetch`. Closes the
  anonymous cost-abuse of the paid Gemini key (also rate-limited by `aiLimiter`).
- **`/api/send-proposal` mail relay — FIXED (code).** It sends from the company Gmail and
  takes a client-supplied `to`, so while it was unauthenticated it was a relay from the
  company mailbox. The remaining hardening described here previously — move the customer
  confirmation email server-side and drop the client-side `send-proposal` calls — is done:
  payment confirmations are sent by `/api/proposal-response` and `verify-stripe-session`, and
  customer invoices go through `/api/public-invoice-email`, which resolves the recipient from
  the database. The route now requires `verifyAdmin`. The single-recipient validation, bounded
  subject/body, 8MB attachment cap and 10/min limit are kept as defence in depth.
- **`/api/public-invoice-email` body relay — FIXED (code).** The customer-facing replacement
  above initially took `htmlContent` from the caller and passed it to nodemailer unsanitised.
  Because the endpoint is unauthenticated and the company mailbox is SPF/DKIM-aligned, anyone
  holding a booking id could send arbitrary markup to that booking's real customer wearing the
  company's identity — recipient pinning bounded *who* could be reached, not *what* was sent.
  The body is now built server-side from the booking row (`buildInvoiceEmailHtml`), so the
  endpoint accepts no markup at all. Attachment filenames are extension-pinned to `.pdf` so
  they cannot disagree with the declared content type.
- **Anonymous booking writes — FIXED (code + DB).** Customer writes now go through dedicated
  server endpoints using the service-role key, and `20260708000001_lockdown_bookings_anon_access.sql`
  removed every `anon` policy and table grant on `public.bookings`. Waiver submission appends
  inside the database under a row lock (`append_booking_waiver`), so simultaneous signers at
  check-in can no longer overwrite each other's signed waivers.

## Content-Security-Policy (recommended)

A CSP is intentionally NOT added yet (a wrong policy breaks the SPA). Roll one out in
`Content-Security-Policy-Report-Only` mode first via `vercel.json` headers, confirm no
violations for Supabase/Stripe/asset origins, then enforce.

## Secrets handling going forward

- Never commit any `.env*` file with real values. Only `.env.example` (placeholders) belongs in git; `.gitignore` now enforces this.
- Keep production secrets in the Vercel dashboard / a secrets manager.
- Server-only secrets must never be `VITE_`-prefixed (that ships them to the browser).

## Reporting

Email security concerns to events@activegames.ae.
