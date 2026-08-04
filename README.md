# Active Games Booking

> Built by [Chamath Ratnayake](https://www.upwork.com/freelancers/~01d43aed89b25923e0) — full-stack developer available for booking/POS platforms, analytics tracking, and SaaS engineering work.

> **License:** Shown for portfolio/demonstration purposes only. All rights reserved — see [LICENSE](LICENSE). No permission is granted to copy, reuse, or redistribute this code.



Internal booking-management CRM and client-facing proposal/waiver/payment pages for **Active Games Events** (activegamesevents.com) — a Dubai experiential-events venue (Chaos Karts, Pac-Man Live, Hyper Tag).

A single React SPA serves both the staff dashboard and the public client pages. See [CLAUDE.md](CLAUDE.md) for architecture and [technical_specification.md](technical_specification.md) for the integration/data-model spec.

## Stack

React 19 + Vite + TypeScript · Tailwind CSS · Zustand · Supabase (Postgres) · Stripe · nodemailer · Express + Vercel serverless functions · deployed on Vercel.

## Run locally

**Prerequisites:** Node.js 20+

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment:
   - Client (`.env.local`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - Server (`server/.env`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `WEBHOOK_SECRET`, `CHATBASE_SECRET`, `FEVER_USERNAME`, `FEVER_PASSWORD`, and a Gemini API key.
3. Run (starts Vite on :3000 and the Express API on :3005):
   ```bash
   npm run dev
   ```

## Scripts

```bash
npm run dev       # Vite + Express API concurrently
npm run build     # production build → dist/
npm run preview   # preview the production build
npm run lint      # type-check (tsc --noEmit)
npm test          # vitest run
```
