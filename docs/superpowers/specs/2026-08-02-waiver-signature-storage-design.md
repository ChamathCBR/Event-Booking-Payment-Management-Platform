# Migrate waiver signatures to Supabase Storage

**Date:** 2026-08-02
**Status:** Approved — ready for implementation planning

## Problem

`Waiver.signatureDataUrl` ([types.ts:44](../../../types.ts)) stores every participant
signature as a base64 PNG data URL embedded in the `waivers[]` JSON array inside the
booking row. The `bookings` table is 1,965 rows totalling ~40 MB, with the largest single
row at 1.9 MB — overwhelmingly signature images.

Because the data model is denormalized (one `bookings` table, everything embedded), this
cost is paid repeatedly:

- **Supabase egress** — every `select('*')` pulls the full base64 payload.
- **localStorage persistence** — the Zustand `persist` layer writes fat rows on every change.
- **Realtime payloads** — each `postgres_changes` broadcast carries whole rows.
- **Sync CPU** — `stableStringify` in `store/shared.ts` re-serializes the full payload on
  every outbound dedup comparison, and the merge guard in `store.ts` explicitly
  `select`s the `waivers` column before *every* outbound write.

## Goal

Store signature images as objects in a Supabase Storage bucket; keep only a short path
string in the booking row. Old data URLs must keep rendering throughout the rollout.

## Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Bucket access | **Public bucket, unguessable object paths** | `<img src>` works synchronously — no async URL minting in render, print, or the client dashboard. Exposure is not a regression: `anon` already has open `SELECT` on `bookings`, so signatures are broadly readable today. |
| Upload failure at signing time | **Fall back to inline data URL** | A customer standing at the venue on flaky mobile data must never be hard-blocked from signing. The backward-compat renderer handles the fallback, and the backfill sweeps up stragglers. |
| Stored field | **`signaturePath` (bucket-relative), URL built at render** | Does not bake the Supabase project ref into 1,965 rows; works unchanged if the bucket later moves to signed URLs. |
| Backfill | **Uploads, sets `signaturePath`, deletes `signatureDataUrl`** | Deleting the base64 *is* the egress win. A two-phase "strip later" approach defers the entire benefit to a second pass that tends never to run. |

## Architecture

### 1. Storage bucket and RLS

New migration `supabase/migrations/20260802000000_waiver_signatures_storage.sql`.

Bucket `waiver-signatures`:

- `public = true`
- `file_size_limit` = 1 MB (a trimmed signature PNG is a few KB; this is an abuse ceiling)
- `allowed_mime_types = ['image/png']`
- Created with `on conflict (id) do update` so the migration is re-runnable.

Policies on `storage.objects` — exactly **one**:

| Operation | Roles | Reason |
|---|---|---|
| `INSERT` | `anon`, `authenticated` | Customer signing at `?view=client-waiver` runs on the anon key. Staff signing via `ParticipantWaiverModal` is authenticated. Constrained to `bucket_id` **and** a `name` regex mirroring `buildSignaturePath`. |
| `SELECT` | *none* | See below — adding one opens bucket enumeration. |
| `UPDATE` | *none* | — |
| `DELETE` | *none* | — |

> **Revised 2026-08-02.** This section originally specified a permissive `SELECT` policy for
> `public`. Probing the live project with the real anon key showed that policy is unnecessary
> *and* harmful. The findings below are empirical, not inferred.

**Why no `SELECT` policy.** It looks like an omission; it is the security control:

- **Uploads don't need one.** The common claim that the Storage API's `INSERT … RETURNING`
  requires a SELECT policy does not hold here — upload succeeds with an INSERT policy alone.
- **Public reads don't need one.** The bucket is public, so `/storage/v1/object/public/...`
  bypasses RLS entirely (verified: `HTTP 200 image/png`).
- **Adding one opens enumeration.** `storage.search()` is SECURITY INVOKER, so RLS governs
  `.list()`. With no SELECT policy, anon `.list('')` returns `[]`. With a permissive one it
  returns every folder — and folder names are booking IDs, i.e. the capability tokens behind
  `?bookingId=...&view=client-dashboard` and `?action=confirm|decline`. That would publish an
  index of every booking in the business, and would matter most precisely when the staged
  `lockdown_bookings_anon_access` migration lands.

`storage.allow_only_operation('object.list')` is **not** an adequate substitute: it resolves via
`current_setting('storage.operation', true)`, which returns NULL when the GUC is unset — the
check fails *open*.

Granting no `UPDATE`/`DELETE` policy makes client-side signature writes append-only. Verified:
`upsert: true` → `new row violates row-level security policy`; `remove()` → silent no-op, object
survives. The service role bypasses RLS (so the backfill is unaffected) but **not** the bucket's
mime/size validation.

**Upload contract.** `contentType: 'image/png'` must be passed explicitly. `@supabase/storage-js`
defaults a non-Blob body to `text/plain;charset=UTF-8`, which `allowed_mime_types` rejects
(verified). This binds both the browser upload and the service-role backfill.

The migration includes a commented `ROLLBACK` block, matching the convention in
`20260708000000_harden_bookings_delete_policy.sql`.

### 2. New module: `lib/waiverSignature.ts`

```ts
export const WAIVER_SIGNATURE_BUCKET = 'waiver-signatures';

// Pure — unit tested directly
export function dataUrlToBytes(dataUrl: string): Uint8Array;
export function buildSignaturePath(bookingId: string, waiverId: string, token: string): string;

// Thin wrappers over the supabase client — tested with `vi.mock('./supabase')`
export function resolveSignatureSrc(waiver: Waiver): string;
export async function uploadWaiverSignature(
  bookingId: string,
  waiverId: string,
  dataUrl: string,
): Promise<string | null>;
```

**Path format:** `<sanitizedBookingId>/<waiverId>-<token>.png`

- `sanitizedBookingId` = `String(bookingId).replace(/[^a-zA-Z0-9_-]/g, '')`, guarding against
  path traversal and Storage key charset violations.
- `token` = `crypto.randomUUID().slice(0, 8)`. The waiver id's own random segment is
  generated with `Math.random()` (see `waiverSlice` callers), which is **not** cryptographic —
  the UUID token is what actually makes the object URL unguessable. This matters because the
  bucket is public.

**`resolveSignatureSrc` precedence** — this is the backward-compatibility contract:

1. `waiver.signaturePath` present → `supabase.storage.from(BUCKET).getPublicUrl(path)`
2. else `waiver.signatureDataUrl` present → return it unchanged (legacy row)
3. else → `''` (caller renders the existing "No signature provided" state)

**`uploadWaiverSignature`** returns the path on success and `null` on any failure (network,
policy rejection, malformed data URL). It never throws — the caller's fallback path depends
on that. Failures are `console.warn`ed with the booking and waiver id for diagnosis.

### 3. Type change (`types.ts`)

```ts
export interface Waiver {
  // ...
  /** @deprecated Legacy inline base64 PNG. New waivers use `signaturePath`.
   *  Still populated when a Storage upload fails at signing time. */
  signatureDataUrl?: string;
  /** Object path within the `waiver-signatures` Storage bucket. */
  signaturePath?: string;
  // ...
}
```

Making `signatureDataUrl` optional is the mechanism that enforces correctness: `tsc` (which
is this repo's `npm run lint`) will flag any read site that still dereferences it directly,
forcing everything through `resolveSignatureSrc`.

### 4. Write paths

Both signing components change identically:

- [components/ClientWaiverView.tsx:141-184](../../../components/ClientWaiverView.tsx) — public/anon
- [components/ParticipantWaiverModal.tsx:42-96](../../../components/ParticipantWaiverModal.tsx) — staff/authenticated

`handleSubmit` becomes `async`. After all existing validation passes and the data URL is
produced from the canvas:

```
const dataUrl = sigCanvas.current.getTrimmedCanvas().toDataURL('image/png');
const waiverId = `wv-...`;                       // hoisted above the upload
const path = await uploadWaiverSignature(currentBooking.id, waiverId, dataUrl);
const signatureFields = path ? { signaturePath: path } : { signatureDataUrl: dataUrl };
```

The waiver id must be generated *before* the upload so it can be part of the object path.

**New `isSubmitting` state (required, not polish).** Neither component currently has one —
today `handleSubmit` is fully synchronous, so a double-submit is impossible. Introducing an
`await` opens that window: without a guard, an impatient double-tap on a slow connection
produces two waivers. `isSubmitting` disables the submit button and short-circuits re-entry,
and is cleared in a `finally`.

`ParticipantWaiverModal` calls `onClose()` at the end of `handleSubmit` (line 95). The modal
must stay open with a disabled/pending submit button for the duration of the upload and close
only after `addWaiver` — closing early would unmount the component mid-await.

### 5. Read path and the print race

The only component that renders signature images is
[components/SignedWaiverDetailsModal.tsx](../../../components/SignedWaiverDetailsModal.tsx),
at two sites: line 111 (the hidden printable document) and line 250 (the on-screen modal).
Both switch to `resolveSignatureSrc(waiver)`.

`ClientDashboardView` and `WaiversView` list participant names only — no signature rendering,
so they need no changes.

**The print race is a genuine new failure mode.** Line 169 is `onClick={() => window.print()}`.
A data URL is decoded synchronously and is guaranteed painted; a remote URL is not. The
printable document lives inside a `hidden print:block` (i.e. `display:none`) container, and
image loading inside a `display:none` subtree is not something to rely on across browsers.

Fix: the print handler becomes async and awaits image readiness before invoking
`window.print()`:

- Query the signature `<img>` elements within the printable document.
- `await Promise.all(imgs.map(img => img.complete ? Promise.resolve() : img.decode().catch(() => {})))`
- Then `window.print()`.

The `.catch(() => {})` is deliberate: a signature that genuinely fails to load must not block
the staff member from printing the rest of the waiver — the printed page will simply show the
image gap, which is a better outcome than an unresponsive Print button.

### 6. Sync-layer checklist (CLAUDE.md "when changing booking shape")

CLAUDE.md requires checking four places. Investigation findings:

| Location | Finding | Action |
|---|---|---|
| `types.ts` | The shape change itself | **Change** — add `signaturePath`, deprecate `signatureDataUrl` |
| `BOOKING_COLUMNS` (`store/shared.ts:119`) | Whitelists `'waivers'` as a whole column. The change is *inside* the JSON value. | **No change** — verify and record |
| `sanitizeForSupabase` (`store/shared.ts:144`) | Iterates `BOOKING_COLUMNS` and copies column values verbatim; never inspects waiver internals. | **No change** — verify and record |
| Merge guard (`store.ts:273-283`) | Merges waivers by `id` set-difference; `signaturePath` rides inside the waiver object untouched. | **No change** — verify and record |
| `syncSlice.ts` | Contains **zero** occurrences of `waiver` or `signature` (grepped). Row-level merge only. | **No change** — verify and record |

"Verified, no change required" is the correct outcome for four of these five. The
implementation must not invent speculative edits to satisfy a checklist.

Worth noting as a side benefit: the merge guard at `store.ts:237` issues
`select('transactions, waivers, status, ...')` before *every* outbound write. That query
currently drags the full base64 payload down on each write; after migration it becomes small.

### 7. Backfill script

`dev-scripts/backfill-waiver-signatures.mjs`, following the existing `dev-scripts/` conventions
(service-role key from env, ESM, run manually with `node`).

**Safety design:**

- **Dry-run by default.** Requires an explicit `--apply` flag to write anything. A dry run
  reports exactly what it *would* do, including total bytes reclaimable.
- **Backup before first write.** Dumps the complete pre-migration JSON of every row it will
  touch to a timestamped file on disk. No write happens until that file is flushed.
- **Idempotent.** Skips any waiver that already has `signaturePath`, and any waiver with no
  `signatureDataUrl`. Safe to re-run any number of times.
- `--limit=N` to migrate a small batch first and eyeball the result in the UI.

**Per-row algorithm:**

1. Page through `bookings` where `waivers` is non-null (service role; explicit pagination —
   PostgREST caps default result size).
2. For each waiver with `signatureDataUrl` and no `signaturePath`:
   decode base64 → upload to `<bookingId>/<waiverId>-<token>.png` → on success set
   `signaturePath` and `delete waiver.signatureDataUrl`.
3. If *any* waiver in the row changed, update only the `waivers` column for that row.
4. If an upload fails, leave that waiver untouched (keeps its data URL) and continue. Report
   failures at the end; a re-run retries them.

**Reporting:** rows scanned, waivers migrated, waivers skipped, uploads failed, bytes before
/ after / reclaimed.

### 8. Tests — `tests/waiverSignature.test.ts`

Vitest runs in the default Node environment (no `test` block in `vite.config.ts`, no jsdom),
so tests cover pure functions plus mocked-client behaviour. No DOM required.

- `dataUrlToBytes` — round-trips a known PNG data URL to the correct byte length; **throws** on
  a malformed / non-data-URL input (`uploadWaiverSignature` is the layer that catches and
  converts that into a `null` return).
- `buildSignaturePath` — strips unsafe characters from the booking id; produces distinct paths
  for the same waiver id across calls (token entropy); always ends in `.png`.
- `resolveSignatureSrc` — with `vi.mock('../lib/supabase')`:
  - `signaturePath` set → returns the public URL (path wins even when a legacy data URL is
    also present, which is the state a partially-migrated row can be in)
  - only `signatureDataUrl` set → returns it unchanged
  - neither set → returns `''`
- `uploadWaiverSignature` — mocked storage returning an error resolves to `null` rather than
  throwing (the fallback contract the signing flow depends on).

## Rollout

1. Apply the Storage migration (bucket + policies exist before any code that writes to it).
2. Deploy the code. From this point new signatures go to Storage; old rows still render from
   their data URLs via `resolveSignatureSrc`.
3. Run the backfill dry-run; review the reported counts and reclaimable bytes.
4. Run with `--limit=10 --apply`; verify those waivers render on-screen and in print.
5. Run the full `--apply`.
6. Re-run once more after traffic settles (see risk below).

## Backfill concurrency

> **Corrected 2026-08-02 during final review.** This section originally described re-inflation
> as the *only* backfill risk. That was wrong, and the more serious risk was the one not
> described: the script fetched every row up front and wrote that snapshot back, so a waiver
> signed during the run — a run takes tens of minutes — was silently deleted, and the backup
> file could not cover it because that waiver did not exist when the backup was written. That
> is unrecoverable loss of a signed liability waiver.
>
> **Fixed.** The script now re-reads each row and merges by waiver `id` immediately before
> writing, mapping over the *live* array so anything added since the snapshot is carried
> through. It also declines to overwrite a `signaturePath` written by a concurrent run.
> Verified by simulation across three scenarios: concurrent insert survives, concurrent
> migration is not clobbered, normal migration still works.

## Known risk: backfill vs. live clients

While the backfill runs, a staff browser tab holding a stale pre-migration copy in
localStorage can push it back. The outbound sync writes the local `waivers` array, and the
merge guard in `store.ts` only merges in waivers whose `id` is *missing* locally — since ids
are preserved by the backfill, the ids match, the local (fat) version wins that write, and the
row re-inflates.

**Mitigation:** run the backfill during low traffic, and re-run it after the rollout settles.
The script is idempotent, so re-running is free and simply re-migrates anything that got
re-inflated.

This is accepted rather than engineered around. Defending against it properly would mean
either a maintenance window or teaching the merge guard about signature fields — both are
disproportionate to a one-off migration whose remedy is re-running a safe script.

## Out of scope

- Migrating any other large embedded field.
- The `bookings` RLS lockdown staged in `20260708000001_lockdown_bookings_anon_access.sql.staged`.
  Storing `signaturePath` rather than a full URL keeps the option of a private bucket open, but
  moving to signed URLs is separate work.
- Deleting orphaned Storage objects (waivers soft-deleted via `isDeleted`). Objects are small;
  a cleanup job can come later if it ever matters.

## CI gate

`npm run lint && npm test && npm run build` must all pass. `lint` is `tsc` with no emit, so the
optional-field type change is enforced at CI time.
