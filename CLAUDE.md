# CLAUDE.md

Guidance for AI agents working in this repository. This app was originally scaffolded in Google AI Studio / Antigravity and has since grown into a production booking-management system for **Active Games Events** (activegamesevents.com / activegames.ae) — a Dubai-based experiential events venue (Chaos Karts, Pac-Man Live, Hyper Tag).

---

## What this app is

An internal **CRM / booking-management dashboard** plus the **client-facing pages** that customers see. Staff manage the full lifecycle of an event booking; customers view proposals, pay a deposit, and sign waivers through public links. One React SPA serves both audiences; which UI you see is decided by URL query params and Supabase auth state.

**Booking lifecycle (a single `Booking` document moving through statuses):**
`inquiry` → `proposal sent` → `confirmed` → (`declined` | `cancelled`)

A booking starts as an inquiry (created by staff or an inbound webhook), a staff member builds and sends a proposal with pricing + add-ons, the customer pays a Stripe deposit (which flips it to `confirmed`), then waivers are signed and an event timeline / kitchen schedule is generated.

## Tech stack

- **Frontend:** React 19 + Vite 6 + TypeScript, Tailwind CSS 3, Zustand 5 (state), Framer Motion / `motion`, `three` (background effects), lucide-react + @tabler/icons-react.
- **Backend:** two runtimes, both serving `/api/*`:
  - **Express app** (`server/app.js`) — the main API (Stripe checkout, email, user admin, Gemini proxy). Runs standalone in dev (port 3005) and is re-exported as a single Vercel function via `api/index.js`.
  - **Standalone Vercel serverless functions** (`api/*.js`) — webhooks and crons that need their own config (raw body, longer duration): `stripe-webhook.js`, `webhook-inquiry.js`, `website-inquiry.js`, `revio-instagram-lead.js`, `cron-import-inquiries.js`, `calendar-feed.js`.
- **Database:** Supabase (PostgreSQL). Client uses the anon key; server functions use the service-role key via `lib/supabase-admin.js`.
- **Payments:** Stripe (Checkout + webhook fulfillment). **Email:** nodemailer. **AI:** Google Gemini (`@google/genai`) proxied server-side.
- **Hosting:** Vercel, region `iad1`. Deploys on push to `main`.

## Data model — read this first

The data model is **highly denormalized**: there is essentially **one table, `bookings`**, and every related entity (customer, proposal/quote, transactions, waivers, timeline, activity log, add-ons) is embedded **inside** the booking row as JSON. There are no separate Customers/Quotes/Waivers tables. The canonical shape is `types.ts` → `interface Booking`. Sub-entities: `proposalData`, `transactions[]`, `waivers[]`, `timeline[]`, `activityLog[]`, `addons`/`pendingAddons`.

Notable conventions:
- Dates are stored as **`YYYY-MM-DD` strings** (not epochs/ISO) — except `signedAt` / `activityLog.timestamp` which are ISO. Date filtering normalizes both; be careful with UTC vs local (see `getLocalDateStr` / `isDateInFilter` in `components/App.tsx`).
- `isHistorical: true` bookings only appear in the History & Forecast view (imported past data, see `data/*-historical.ts` and `historical_data_*.csv`).
- Status transitions are **not** enforced at the DB level — the UI and webhooks drive them.
- A secondary **"lead ops"** subsystem has its own tables (`lead_source_events`, `message_threads`, `lead_tasks`, `agent_response_audits`) — see `supabase/migrations/20260522000000_lead_ops_tables.sql`, `api/lead-ops-support.js`, and `lib/leadOps.ts`. This tracks inbound-lead SLA (5-min first-response) and follow-ups.

## State management & the sync engine (the tricky part)

State lives in a single Zustand store, split into slices under `store/slices/` and assembled in `store.ts`:
`uiSlice` (navigation/filters/modals), `bookingSlice` (CRUD + status transitions), `billingSlice` (transactions/deposits), `timelineSlice` (event schedule generation), `addonsSlice`, `waiverSlice`, `syncSlice` (Supabase realtime).

`store.ts` and `store/slices/syncSlice.ts` implement a **bidirectional Supabase sync** that is the single most delicate part of the codebase. Key mechanics:
- The store persists to `localStorage` (`active-games-storage-v5`) via Zustand `persist`, but **public routes persist nothing** (mobile WebViews have tiny quotas — see `_isPublicRoute`).
- **Outbound:** a `useStore.subscribe` in `store.ts` watches `bookings` and upserts changes to Supabase. Before writing, a **merge guard** reads the remote row and merges in transactions / waivers / activity logs / higher-priority status the local copy is missing — this prevents a full-object overwrite from erasing a webhook payment or another tab's edit.
- **Inbound:** `syncSlice` subscribes to Supabase realtime and merges rows back in, deduping via `stableStringify` caches (`_lastSyncedToBackend`, `_outboundDedup`) and skipping rows with a pending outbound write (`_pendingOutboundIds`).
- If you touch sync, understand the dedup/echo-rejection flow in `store/shared.ts` first, or you will create infinite update loops or lost writes.

## Request routing

`vercel.json` rewrites: dedicated webhook/cron paths map to their own functions; everything else under `/api/*` falls through to `api/index.js` (the Express app); all non-API routes serve `index.html` (SPA). In dev, Vite (port 3000) proxies `/api` → `localhost:3005` (the Express server).

**Public client pages** are selected in `components/App.tsx` from URL params: `?bookingId=...&view=client-proposal|client-waiver|client-dashboard`, `?action=confirm|decline|stripe_success`, or a self-contained `?data=<encoded booking>`. Stripe success returns hit `/api/verify-stripe-session` for server-side fulfillment, with client-side fallback logic in `App.tsx`.

## Key directories

- `components/` — all React views (flat) + `ui/` (reusable + fancy animated backgrounds), `proposal/`, `timeline/`. `App.tsx` is the router + dashboard; `MainLayout.tsx` is the shell.
- `store/` — Zustand slices, shared sync helpers (`shared.ts`), types.
- `lib/` — pure helpers: `pricingHelper.ts` (AED pricing rules — Chaos Karts/Pac-Man AED 330, Hyper Tag AED 180), `scheduling.ts` (event end-time / timeline math), `timelineHelper.ts`, `leadOps.ts`, `supabase.ts` (client), `supabase-admin.js` (server), `utils.ts` (`encodeData`/`decodeData` for URL-embedded bookings).
- `services/` — `gemini.ts` (AI timeline/content), `email.ts` (proposal/confirmation HTML), `invoice.ts` (invoice HTML).
- `api/` — Vercel serverless functions (webhooks/crons); `server/` — the Express app they share for the main API.
- `data/` — hardcoded historical booking data. `supabase/migrations/` — SQL migrations.
- `tests/` — Vitest unit tests (webhooks, pricing, lead ops, date display).

## Commands

```bash
npm run dev      # concurrently: Vite (3000) + Express API server (3005)
npm run build    # vite build → dist/
npm run preview  # preview the production build
npm run lint     # tsc (type-check only, noEmit) — this is the "lint" step
npm test         # vitest run
npm run test:watch
```

CI (`.github/workflows/ci.yml`) runs on push/PR to `main`: `npm ci` → lint (`tsc`) → test → build. **Keep all four green.** Type errors fail CI because `lint` is `tsc`.

## Environment variables

Client (Vite, `.env.local`, must be `VITE_`-prefixed): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
Server (Vercel env / `server/.env`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CHATBASE_SECRET`, `WEBHOOK_SECRET`, `FEVER_USERNAME`, `FEVER_PASSWORD`, plus a Gemini API key. `.env*` files hold real secrets — **never commit or echo them.**

See `technical_specification.md` for the full third-party-integration schema (webhook payloads, auth headers, status transitions).

## Repo hygiene notes for agents

- The repo **root is cluttered** with dozens of ad-hoc `test_*.mjs/js/ts`, `query_*.js`, `check_*.mjs`, and `*.json`/`*.csv` dumps — these are throwaway debugging/one-off migration scripts from development, **not** the test suite. The real tests live in `tests/` and run via Vitest. Don't treat root scripts as canonical; prefer adding new tests under `tests/`.
- Frequent `chore: update last_updated timestamps in statistics.json` commits come from `.specstory` tooling — ignore.
- When changing booking shape, update `types.ts` **and** check the sync merge guard (`store.ts`), `syncSlice.ts`, and `sanitizeForSupabase` in `store/shared.ts`.

---

## Skills

When working on tasks, reference the superpowers skills at `~/.gemini/superpowers/skills/`. Read the relevant `SKILL.md` before starting any matching task.

- **brainstorming** — before planning or starting any new feature/task
- **systematic-debugging** — when fixing bugs or investigating issues
- **test-driven-development** — when writing tests / test-first
- **writing-plans** / **executing-plans** — creating / following implementation plans
- **subagent-driven-development** / **dispatching-parallel-agents** — complex or parallel work
- **verification-before-completion** — before reporting a task complete
- **requesting-code-review** / **receiving-code-review** — around code review
- **finishing-a-development-branch** — wrapping up a branch
- **using-git-worktrees** — working with git worktrees
- **writing-skills** — creating new skills
- **karpathy-guidelines** — behavioral guidelines to reduce common LLM coding mistakes; use when writing/reviewing/refactoring code
