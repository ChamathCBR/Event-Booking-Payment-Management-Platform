# Waiver Signature Storage Migration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move waiver signature images out of the `bookings` row (base64 data URLs inside `waivers[]` JSON) into a Supabase Storage bucket, storing only a short object path — while old data URLs keep rendering.

**Architecture:** A new `lib/waiverSignature.ts` module owns everything signature-storage related: the bucket name, path construction, upload, and a `resolveSignatureSrc()` reader that prefers a Storage path and falls back to a legacy data URL. Both signing components upload before saving the waiver and fall back to the inline data URL if the upload fails, so a customer on bad wifi is never blocked. A one-off `dev-scripts/` script backfills existing rows.

**Tech Stack:** TypeScript, React 19, Zustand, `@supabase/supabase-js` v2 (Storage API), Vitest (Node environment — no jsdom), Postgres migrations under `supabase/migrations/`.

**Design spec:** [`docs/superpowers/specs/2026-08-02-waiver-signature-storage-design.md`](../specs/2026-08-02-waiver-signature-storage-design.md)

---

## File Structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20260802000000_waiver_signatures_storage.sql` | **Create.** Bucket + RLS policies. Append-only from the client. |
| `lib/waiverSignature.ts` | **Create.** The only module that knows the bucket name, path format, upload, and read-side fallback. |
| `tests/waiverSignature.test.ts` | **Create.** Unit tests for the above. |
| `types.ts` | **Modify** (~line 44). Add `signaturePath?`, deprecate `signatureDataUrl` (now optional). |
| `components/SignedWaiverDetailsModal.tsx` | **Modify.** Only component that renders signatures. Read via `resolveSignatureSrc` + fix the print race. |
| `components/ClientWaiverView.tsx` | **Modify** (141-184, 596-601). Async submit + upload + `isSubmitting`. Public/anon path. |
| `components/ParticipantWaiverModal.tsx` | **Modify** (42-96, 296). Same, staff/authenticated path. |
| `dev-scripts/backfill-waiver-signatures.mjs` | **Create.** One-off backfill. Dry-run by default. |

**No changes needed** (verified in Task 4): `store/shared.ts` (`BOOKING_COLUMNS`, `sanitizeForSupabase`), `store.ts` (merge guard), `store/slices/syncSlice.ts`.

---

## Task 1: Storage bucket and RLS policy

**Files:**
- Create: `supabase/migrations/20260802000000_waiver_signatures_storage.sql`

> **Revised 2026-08-02 after empirical verification against the live project.** The original
> draft of this task created a second, permissive SELECT policy. Probing with the real anon key
> showed that policy is both unnecessary (uploads and public CDN reads work without it) and
> actively harmful (it enables anon bucket enumeration, and folder names are booking IDs). The
> task now creates exactly one INSERT policy, with a name constraint. See the migration header.

This is a schema/infrastructure change with no application code, so it has no unit test. It must
land first — the bucket has to exist before any code writes to it.

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/20260802000000_waiver_signatures_storage.sql`:

```sql
-- Migration: Waiver signature images -> Supabase Storage
--
-- WHY
-- ---
-- Waiver.signatureDataUrl stored each participant signature as a base64 PNG
-- inside the booking row's waivers[] JSON. With ~1,965 rows / ~40 MB (largest
-- row 1.9 MB) this inflated Supabase egress, localStorage persistence, realtime
-- payloads, and the sync engine's stringify dedup cost. Signatures now live as
-- objects in this bucket; the row keeps only a short path.
--
-- ACCESS MODEL
-- ------------
-- Public-read bucket with unguessable object paths
-- (<bookingId>/<waiverId>-<random8>.png). This is not a regression: the `anon`
-- role already has open SELECT on public.bookings, so signatures are broadly
-- readable today. A public bucket avoids async signed-URL minting in every
-- render path (staff modal, print, client dashboard).
--
-- Exactly ONE policy is created: INSERT, for anon (the public
-- ?view=client-waiver page signs with the anon key) and authenticated (staff
-- signing via ParticipantWaiverModal). The absence of every other policy is
-- deliberate and load-bearing -- see below.
--
-- !! DO NOT ADD A SELECT POLICY !!
-- --------------------------------
-- It looks like one is missing. It is not. All three of these were verified
-- empirically against this project with the anon key on 2026-08-02:
--
--   * Uploads do NOT need a SELECT policy. (A common claim is that the Storage
--     API's `INSERT ... RETURNING` requires one. Tested: upload succeeds with
--     an INSERT policy alone.)
--   * Public reads do NOT need one either. The bucket is public, so the CDN
--     path /storage/v1/object/public/... bypasses RLS entirely.
--     Tested: HTTP 200 image/png.
--   * Adding one WOULD open bucket enumeration. storage.search() is SECURITY
--     INVOKER (prosecdef = false), so RLS governs .list(). With no SELECT
--     policy, anon .list('') returns []. With a permissive one it returns
--     every folder -- and folder names are booking IDs, which are the
--     capability tokens behind ?bookingId=...&view=client-dashboard and
--     ?action=confirm|decline. Adding a SELECT policy would hand out an index
--     of every booking in the business.
--
-- Note that `storage.allow_only_operation('object.list')` is NOT an adequate
-- guard here: storage.operation() is current_setting('storage.operation', true),
-- which returns NULL when the GUC is unset, making the check fail OPEN.
--
-- No UPDATE and no DELETE policy either, so client-side signature writes are
-- append-only: no holder of the public anon key can overwrite or erase a
-- signature once signed. Verified: upsert:true -> "new row violates row-level
-- security policy"; remove() -> silent no-op, object survives.
--
-- The service role bypasses RLS entirely, so the Task 8 backfill script and any
-- future admin cleanup are unaffected. It does NOT bypass the bucket's mime and
-- size validation.
--
-- UPLOAD CONTRACT (callers must honour this)
-- ------------------------------------------
--   * contentType MUST be set to 'image/png'. @supabase/storage-js defaults a
--     non-Blob body to 'text/plain;charset=UTF-8', which allowed_mime_types
--     rejects. Verified: "mime type text/plain;charset=UTF-8 is not supported".
--     Applies to the browser upload AND the service-role backfill.
--   * The object name must match the regex in the INSERT policy below, which
--     mirrors buildSignaturePath() in lib/waiverSignature.ts. If you change one,
--     change the other -- tests/waiverSignature.test.ts asserts they agree.
--
-- ROLLBACK (if ever needed):
--   DROP POLICY IF EXISTS "Waiver signature insert" ON storage.objects;
--   -- Empty the bucket via the Storage API with the service role
--   -- (supabase.storage.emptyBucket / deleteBucket). Deleting rows from
--   -- storage.objects directly orphans the underlying S3 files, which keep
--   -- billing and leave the Storage API inconsistent.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'waiver-signatures',
  'waiver-signatures',
  true,
  1048576,                      -- 1 MB; a trimmed signature PNG is a few KB
  array['image/png']
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Append-only writes from the browser (anon = public waiver page, authenticated = staff).
-- The `name` constraint bounds what the publicly-shipped anon key can write:
-- without it the key is an unbounded handle for uploading arbitrary 1 MB PNGs.
-- Shape: <bookingId>/<waiverId>-<token8>.png  (see buildSignaturePath).
drop policy if exists "Waiver signature insert" on storage.objects;
create policy "Waiver signature insert" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'waiver-signatures'
    and name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+-[a-z0-9]{8}\.png$'
  );

-- Deliberately NO select, update, or delete policy. See ACCESS MODEL above.
```

- [ ] **Step 2: Verify the policy shape mechanically**

Exactly one policy, INSERT only:

```bash
grep -c "^create policy" supabase/migrations/20260802000000_waiver_signatures_storage.sql
```

Expected output: `1`

```bash
grep -ci "for select|for update|for delete" supabase/migrations/20260802000000_waiver_signatures_storage.sql
```

Expected output: `0` (the "DO NOT ADD A SELECT POLICY" comment uses different wording on purpose,
so this grep stays meaningful.)

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260802000000_waiver_signatures_storage.sql
git commit -m "feat(storage): add waiver-signatures bucket with append-only RLS"
```

**Applied and verified in production on 2026-08-02** (bucket + policy live; probe object removed).
Verification evidence — anon key, all eight probes:

| Probe | Result |
|---|---|
| upload to a valid path, no SELECT policy | ✅ succeeded |
| upload to a path violating the name regex | ❌ `new row violates row-level security policy` |
| upload with `contentType: text/plain` | ❌ `mime type ... is not supported` |
| `list('')` at bucket root | `[]` — enumeration blocked |
| `list('<folder>')` | `[]` |
| overwrite via `upsert: true` | ❌ RLS violation — append-only holds |
| `remove()` | silent no-op, object survived |
| public CDN GET | `HTTP 200 image/png` |


## Task 2: Pure helpers in `lib/waiverSignature.ts`

**Files:**
- Create: `lib/waiverSignature.ts`
- Test: `tests/waiverSignature.test.ts`

Vitest runs in Node (there is no `test` block in `vite.config.ts`, so no jsdom). `atob`, `Uint8Array`, and `crypto.randomUUID` are all available as Node globals in Node 18+, so these pure functions test directly with no DOM.

- [ ] **Step 1: Write the failing tests**

Create `tests/waiverSignature.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import {
  dataUrlToBytes,
  buildSignaturePath,
  newSignatureToken,
  WAIVER_SIGNATURE_BUCKET,
} from '../lib/waiverSignature';

// A 1x1 transparent PNG, 70 bytes decoded.
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('WAIVER_SIGNATURE_BUCKET', () => {
  it('is the bucket created by the storage migration', () => {
    expect(WAIVER_SIGNATURE_BUCKET).toBe('waiver-signatures');
  });
});

describe('dataUrlToBytes', () => {
  it('decodes a base64 PNG data URL to its bytes', () => {
    const bytes = dataUrlToBytes(TINY_PNG);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(70);
  });

  it('decodes to a real PNG magic number', () => {
    const bytes = dataUrlToBytes(TINY_PNG);
    // PNG signature: 89 50 4E 47
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('throws on a non-data-URL string', () => {
    expect(() => dataUrlToBytes('https://example.com/sig.png')).toThrow();
  });

  it('throws on a non-base64 data URL', () => {
    expect(() => dataUrlToBytes('data:image/png,rawtext')).toThrow();
  });

  it('throws on empty input', () => {
    expect(() => dataUrlToBytes('')).toThrow();
  });
});

describe('buildSignaturePath', () => {
  it('builds <bookingId>/<waiverId>-<token>.png', () => {
    expect(buildSignaturePath('5k018i', 'wv-123-abc', 'tok12345')).toBe(
      '5k018i/wv-123-abc-tok12345.png',
    );
  });

  it('strips path traversal and unsafe characters from the booking id', () => {
    const path = buildSignaturePath('../../etc/passwd', 'wv-1', 'tok12345');
    expect(path).not.toContain('..');
    expect(path).toBe('etcpasswd/wv-1-tok12345.png');
  });

  it('strips unsafe characters from the waiver id', () => {
    expect(buildSignaturePath('bk1', 'wv/../1', 'tok12345')).toBe('bk1/wv1-tok12345.png');
  });

  it('falls back to a placeholder segment when an id sanitizes to empty', () => {
    expect(buildSignaturePath('///', '???', 'tok12345')).toBe('unknown/waiver-tok12345.png');
  });

  it('always ends in .png', () => {
    expect(buildSignaturePath('bk1', 'wv1', 'tok12345').endsWith('.png')).toBe(true);
  });
});

describe('buildSignaturePath vs. the storage RLS name constraint', () => {
  // Must stay identical to the `name ~ '...'` regex in the INSERT policy in
  // supabase/migrations/20260802000000_waiver_signatures_storage.sql.
  // A path the policy rejects is an upload that silently falls back to a data
  // URL forever, so these two must be changed together.
  const RLS_NAME_REGEX = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+-[a-z0-9]{8}\.png$/;

  it('generates paths the storage policy accepts', () => {
    const path = buildSignaturePath('5k018i', 'wv-1754126400000-abc123def', newSignatureToken());
    expect(path).toMatch(RLS_NAME_REGEX);
  });

  it('generates acceptable paths even when ids need sanitizing', () => {
    const path = buildSignaturePath('../../etc/passwd', 'wv/../1', newSignatureToken());
    expect(path).toMatch(RLS_NAME_REGEX);
  });

  it('generates acceptable paths when ids sanitize to empty', () => {
    const path = buildSignaturePath('///', '???', newSignatureToken());
    expect(path).toMatch(RLS_NAME_REGEX);
  });
});

describe('newSignatureToken', () => {
  it('returns an 8-character token', () => {
    expect(newSignatureToken()).toHaveLength(8);
  });

  it('returns only path-safe characters', () => {
    expect(newSignatureToken()).toMatch(/^[a-z0-9]{8}$/);
  });

  it('returns a different token on each call', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newSignatureToken()));
    expect(tokens.size).toBe(50);
  });

  it('falls back to a random token when crypto.randomUUID is unavailable', () => {
    const original = globalThis.crypto;
    // Simulate an older WebView with no crypto.randomUUID.
    vi.stubGlobal('crypto', undefined);
    try {
      expect(newSignatureToken()).toMatch(/^[a-z0-9]{8}$/);
    } finally {
      vi.stubGlobal('crypto', original);
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/waiverSignature.test.ts
```

Expected: FAIL — `Failed to resolve import "../lib/waiverSignature"`.

- [ ] **Step 3: Write the implementation**

Create `lib/waiverSignature.ts`:

```ts
/**
 * Waiver signature images live as objects in a Supabase Storage bucket rather
 * than as base64 data URLs embedded in the booking row.  This module is the
 * only place that knows the bucket name, the object path format, and how to
 * read a signature back (including the legacy data-URL fallback).
 *
 * See supabase/migrations/20260802000000_waiver_signatures_storage.sql.
 */

/** Bucket created by 20260802000000_waiver_signatures_storage.sql. */
export const WAIVER_SIGNATURE_BUCKET = 'waiver-signatures';

/** Supabase Storage object keys: keep to alphanumerics, dash, underscore. */
const sanitizeSegment = (value: string, fallback: string): string =>
  String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || fallback;

/**
 * Decode a base64 data URL into raw bytes for upload.
 * Throws on anything that is not a base64 data URL — `uploadWaiverSignature`
 * is the layer that catches this and degrades to the inline fallback.
 */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const match = /^data:([^;,]*);base64,(.*)$/s.exec(dataUrl || '');
  if (!match) {
    throw new Error('waiverSignature: expected a base64 data URL');
  }
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Random path segment.  The bucket is public, and waiver ids are generated with
 * `Math.random()` (not cryptographic), so this token is what actually makes an
 * object URL unguessable.  Do not remove it.
 */
export function newSignatureToken(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid.replace(/-/g, '').slice(0, 8);
  // Older mobile WebViews: fall back to Math.random rather than failing the signing flow.
  return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}

/** `<bookingId>/<waiverId>-<token>.png` */
export function buildSignaturePath(bookingId: string, waiverId: string, token: string): string {
  const booking = sanitizeSegment(bookingId, 'unknown');
  const waiver = sanitizeSegment(waiverId, 'waiver');
  return `${booking}/${waiver}-${token}.png`;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/waiverSignature.test.ts
```

Expected: PASS — 18 tests passing.

- [ ] **Step 5: Commit**

```bash
git add lib/waiverSignature.ts tests/waiverSignature.test.ts
git commit -m "feat(waivers): add signature path/encoding helpers"
```

---

## Task 3: Upload and read helpers

**Files:**
- Modify: `lib/waiverSignature.ts`
- Modify: `tests/waiverSignature.test.ts`

These touch the Supabase client, so the tests mock `lib/supabase`.

- [ ] **Step 1: Write the failing tests**

Append to `tests/waiverSignature.test.ts`. Also add the mock — `vi.mock` calls are hoisted to the top of the file by Vitest, so it can be declared here even though it appears below the existing tests:

```ts
import { resolveSignatureSrc, uploadWaiverSignature } from '../lib/waiverSignature';

// `vi.hoisted` is required here: Vitest hoists `vi.mock` above all other
// statements, so a plain `const mockUpload = vi.fn()` would still be in its
// temporal dead zone when the mock factory runs.
const { mockUpload, mockGetPublicUrl } = vi.hoisted(() => ({
  mockUpload: vi.fn(),
  mockGetPublicUrl: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        upload: (...args: unknown[]) => mockUpload(bucket, ...args),
        getPublicUrl: (path: string) => mockGetPublicUrl(bucket, path),
      }),
    },
  },
}));

describe('resolveSignatureSrc', () => {
  beforeEach(() => {
    mockGetPublicUrl.mockReset();
    mockGetPublicUrl.mockImplementation((_bucket: string, path: string) => ({
      data: { publicUrl: `https://cdn.test/storage/v1/object/public/waiver-signatures/${path}` },
    }));
  });

  it('builds a public URL from signaturePath', () => {
    expect(resolveSignatureSrc({ signaturePath: 'bk1/wv1-tok12345.png' })).toBe(
      'https://cdn.test/storage/v1/object/public/waiver-signatures/bk1/wv1-tok12345.png',
    );
  });

  it('reads from the waiver-signatures bucket', () => {
    resolveSignatureSrc({ signaturePath: 'bk1/wv1-tok12345.png' });
    expect(mockGetPublicUrl).toHaveBeenCalledWith('waiver-signatures', 'bk1/wv1-tok12345.png');
  });

  it('falls back to a legacy inline data URL', () => {
    expect(resolveSignatureSrc({ signatureDataUrl: TINY_PNG })).toBe(TINY_PNG);
    expect(mockGetPublicUrl).not.toHaveBeenCalled();
  });

  it('prefers signaturePath when a row carries both (partially migrated)', () => {
    const src = resolveSignatureSrc({
      signaturePath: 'bk1/wv1-tok12345.png',
      signatureDataUrl: TINY_PNG,
    });
    expect(src).toContain('bk1/wv1-tok12345.png');
    expect(src).not.toBe(TINY_PNG);
  });

  it('returns an empty string when the waiver has neither', () => {
    expect(resolveSignatureSrc({})).toBe('');
  });

  it('returns an empty string for a null waiver', () => {
    expect(resolveSignatureSrc(null)).toBe('');
  });
});

describe('uploadWaiverSignature', () => {
  beforeEach(() => {
    mockUpload.mockReset();
  });

  it('uploads PNG bytes and returns the object path', async () => {
    mockUpload.mockResolvedValue({ error: null });
    const path = await uploadWaiverSignature('bk1', 'wv-1', TINY_PNG);
    expect(path).toMatch(/^bk1\/wv-1-[a-z0-9]{8}\.png$/);
  });

  it('uploads with image/png content type and upsert disabled', async () => {
    mockUpload.mockResolvedValue({ error: null });
    await uploadWaiverSignature('bk1', 'wv-1', TINY_PNG);
    const [bucket, , body, options] = mockUpload.mock.calls[0];
    expect(bucket).toBe('waiver-signatures');
    expect(body).toBeInstanceOf(Uint8Array);
    expect(options).toEqual({ contentType: 'image/png', upsert: false });
  });

  it('returns null (does not throw) when Storage rejects the upload', async () => {
    mockUpload.mockResolvedValue({ error: { message: 'row-level security violation' } });
    await expect(uploadWaiverSignature('bk1', 'wv-1', TINY_PNG)).resolves.toBeNull();
  });

  it('returns null (does not throw) when the upload rejects', async () => {
    mockUpload.mockRejectedValue(new Error('network down'));
    await expect(uploadWaiverSignature('bk1', 'wv-1', TINY_PNG)).resolves.toBeNull();
  });

  it('returns null (does not throw) on a malformed data URL', async () => {
    mockUpload.mockResolvedValue({ error: null });
    await expect(uploadWaiverSignature('bk1', 'wv-1', 'not-a-data-url')).resolves.toBeNull();
    expect(mockUpload).not.toHaveBeenCalled();
  });
});
```

Update the top-level import line in the file to include `beforeEach`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run tests/waiverSignature.test.ts
```

Expected: FAIL — `resolveSignatureSrc is not a function` / `uploadWaiverSignature is not a function`.

- [ ] **Step 3: Write the implementation**

Append to `lib/waiverSignature.ts`, and add the supabase import at the top of the file:

```ts
import { supabase } from './supabase';
import type { Waiver } from '../types';
```

```ts
/** The subset of a waiver this module reads. */
type SignatureFields = Pick<Waiver, 'signaturePath' | 'signatureDataUrl'>;

/**
 * Resolve the `<img src>` for a waiver signature.
 *
 * Backward compatibility contract, in precedence order:
 *   1. `signaturePath`     -> public URL in the Storage bucket (new rows)
 *   2. `signatureDataUrl`  -> the legacy inline base64 PNG (pre-migration rows,
 *                             and rows where the upload failed at signing time)
 *   3. neither             -> '' so callers render their "no signature" state
 */
export function resolveSignatureSrc(waiver: SignatureFields | null | undefined): string {
  if (waiver?.signaturePath) {
    const { data } = supabase.storage
      .from(WAIVER_SIGNATURE_BUCKET)
      .getPublicUrl(waiver.signaturePath);
    return data?.publicUrl || '';
  }
  return waiver?.signatureDataUrl || '';
}

/**
 * Upload a signature PNG and return its object path, or `null` on any failure.
 *
 * NEVER throws: the signing flow depends on being able to fall back to the
 * inline data URL rather than blocking a customer who is standing at the venue
 * on a flaky connection.
 */
export async function uploadWaiverSignature(
  bookingId: string,
  waiverId: string,
  dataUrl: string,
): Promise<string | null> {
  try {
    const bytes = dataUrlToBytes(dataUrl);
    const path = buildSignaturePath(bookingId, waiverId, newSignatureToken());
    const { error } = await supabase.storage
      .from(WAIVER_SIGNATURE_BUCKET)
      .upload(path, bytes, { contentType: 'image/png', upsert: false });

    if (error) {
      console.warn(`[waiverSignature] upload failed for ${bookingId}/${waiverId}:`, error.message);
      return null;
    }
    return path;
  } catch (err) {
    console.warn(`[waiverSignature] upload threw for ${bookingId}/${waiverId}:`, err);
    return null;
  }
}
```

Note: `resolveSignatureSrc` and `uploadWaiverSignature` reference `Waiver['signaturePath']`, which does not exist until Task 4. Expect `tsc` to fail until then — that is why Task 4 follows immediately.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/waiverSignature.test.ts
```

Expected: PASS — 29 tests passing.

- [ ] **Step 5: Commit**

```bash
git add lib/waiverSignature.ts tests/waiverSignature.test.ts
git commit -m "feat(waivers): add signature upload and read-with-fallback helpers"
```

---

## Task 4: Type change and sync-layer verification

**Files:**
- Modify: `types.ts:44`
- Verify only (no edits expected): `store/shared.ts`, `store.ts`, `store/slices/syncSlice.ts`

CLAUDE.md requires that any change to the booking shape be checked against `types.ts`, the merge guard in `store.ts`, `syncSlice.ts`, and `sanitizeForSupabase`/`BOOKING_COLUMNS` in `store/shared.ts`. Four of those five need no change — the goal of this task is to **prove** that, not to invent edits.

- [ ] **Step 1: Update the `Waiver` interface**

In `types.ts`, replace line 44:

```ts
  signatureDataUrl: string; // Base64 image
```

with:

```ts
  /**
   * @deprecated Legacy inline base64 PNG.  New waivers use `signaturePath`.
   * Still written when a Storage upload fails at signing time, and still
   * present on rows the backfill has not yet processed.
   * Always read signatures via `resolveSignatureSrc()` in lib/waiverSignature.ts.
   */
  signatureDataUrl?: string;
  /** Object path within the `waiver-signatures` Storage bucket. */
  signaturePath?: string;
```

- [ ] **Step 2: Verify the type-check passes**

```bash
npm run lint
```

Expected: PASS (no output, exit 0). Making `signatureDataUrl` optional does not break the two existing read sites in `SignedWaiverDetailsModal.tsx` because both already guard with `waiver.signatureDataUrl ? ... : ...`, which narrows `string | undefined` to `string`.

- [ ] **Step 3: Verify `BOOKING_COLUMNS` and `sanitizeForSupabase` need no change**

```bash
grep -n "'waivers'" store/shared.ts
```

Expected: one hit at line 126, inside the `BOOKING_COLUMNS` set.

Confirm by reading `sanitizeForSupabase` (`store/shared.ts:144-155`) that it copies whole column values and never inspects waiver internals. `waivers` is whitelisted as an entire column; this change is *inside* the JSON value, so no edit is required.

- [ ] **Step 4: Verify the `store.ts` merge guard needs no change**

Read `store.ts:273-283`. Confirm it merges waivers by `id` set-difference (`localWaiverIds` / `missingWaivers`) and never reads signature fields — so `signaturePath` rides through inside the waiver object untouched.

- [ ] **Step 5: Verify `syncSlice.ts` needs no change**

```bash
grep -ci "waiver\|signature" store/slices/syncSlice.ts
```

Expected output: `0` — the inbound realtime handler merges at row level and has no waiver-specific logic.

- [ ] **Step 6: Commit**

```bash
git add types.ts
git commit -m "feat(types): add Waiver.signaturePath, deprecate signatureDataUrl

Sync-layer checklist per CLAUDE.md: BOOKING_COLUMNS and sanitizeForSupabase
operate at column granularity, the store.ts merge guard merges waivers by id,
and syncSlice.ts has no waiver-specific logic — all verified, no changes needed."
```

---

## Task 5: Render signatures from Storage (+ fix the print race)

**Files:**
- Modify: `components/SignedWaiverDetailsModal.tsx` (lines 1-7, 110-111, 169, 249-250)

This is the only component that renders signature images — `WaiversView` and `ClientDashboardView` list participant names only.

- [ ] **Step 1: Import the resolver and compute the src once**

Add to the imports at the top of `components/SignedWaiverDetailsModal.tsx`:

```tsx
import { resolveSignatureSrc } from '../lib/waiverSignature';
```

Then, immediately after the existing `const dateString = signedDate.toLocaleDateString();` line (line 20), add:

```tsx
  const signatureSrc = resolveSignatureSrc(waiver);
```

- [ ] **Step 2: Switch the printable document's image (lines 110-111)**

Replace:

```tsx
                {waiver.signatureDataUrl ? (
                  <img src={waiver.signatureDataUrl} alt="Signature" className="max-h-[70px] object-contain mix-blend-multiply" />
```

with:

```tsx
                {signatureSrc ? (
                  <img src={signatureSrc} alt="Signature" className="max-h-[70px] object-contain mix-blend-multiply" />
```

- [ ] **Step 3: Switch the on-screen image (lines 249-250)**

Replace:

```tsx
                  {waiver.signatureDataUrl ? (
                    <img src={waiver.signatureDataUrl} alt="Participant Signature" className="max-h-[120px] object-contain" />
```

with:

```tsx
                  {signatureSrc ? (
                    <img src={signatureSrc} alt="Participant Signature" className="max-h-[120px] object-contain" />
```

- [ ] **Step 4: Add the print handler**

A data URL is decoded synchronously and is guaranteed painted; a remote URL is not, and the printable document lives inside a `hidden print:block` (`display:none`) container. Add this after the `signatureSrc` line from Step 1:

```tsx
  /**
   * Wait for the signature image to be decodable before printing.  Signatures
   * used to be inline data URLs (always instantly available); they are now
   * remote Storage URLs, so `window.print()` can otherwise fire against an
   * unpainted image and print a blank signature box.
   *
   * Bounded by a timeout and a swallowed rejection: a signature that genuinely
   * fails to load must not leave staff with a dead Print button — printing the
   * rest of the waiver with a gap is the better outcome.
   */
  const handlePrint = async () => {
    const images = Array.from(
      document.querySelectorAll<HTMLImageElement>('.print-wrapper img'),
    );
    const settled = images.map((img) =>
      img.complete ? Promise.resolve() : img.decode().catch(() => undefined),
    );
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 3000));
    await Promise.race([Promise.all(settled), timeout]);
    window.print();
  };
```

- [ ] **Step 5: Wire the Print button to it (line 169)**

Replace:

```tsx
                  onClick={() => window.print()}
```

with:

```tsx
                  onClick={handlePrint}
```

- [ ] **Step 6: Verify the type-check and tests pass**

```bash
npm run lint && npm test
```

Expected: both PASS. Confirm no stale direct reads remain:

```bash
grep -c "waiver.signatureDataUrl" components/SignedWaiverDetailsModal.tsx
```

Expected output: `0`

- [ ] **Step 7: Commit**

```bash
git add components/SignedWaiverDetailsModal.tsx
git commit -m "feat(waivers): render signatures from Storage with data-URL fallback

Also awaits image decode before window.print(): signatures used to be inline
data URLs that were always painted, but a remote URL inside the display:none
printable document can otherwise print blank."
```

---

## Task 6: Upload on sign — public client waiver flow

**Files:**
- Modify: `components/ClientWaiverView.tsx` (lines 1-4 imports, 35-42 state, 141-184 handleSubmit, 596-601 submit button)

This is the customer-facing path running on the **anon** key. `Loader2` is already imported at line 4.

- [ ] **Step 1: Add the import**

Add near the other `lib` imports (after `import { decodeData } from '../lib/utils';`):

```tsx
import { uploadWaiverSignature } from '../lib/waiverSignature';
```

- [ ] **Step 2: Add the submitting state**

After `const [isSuccess, setIsSuccess] = useState(false);` (line 39), add:

```tsx
  const [isSubmitting, setIsSubmitting] = useState(false);
```

- [ ] **Step 3: Make `handleSubmit` async and upload the signature**

Replace the whole body from line 141 (`const handleSubmit = (e: React.FormEvent) => {`) through line 184 (`  };`) with:

```tsx
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // handleSubmit is now async (the signature upload), so a double-tap could
    // otherwise create two waivers.
    if (isSubmitting) return;

    if (!firstName.trim() || !lastName.trim() || (!isCorporateEvent && !age)) {
      setError('Please fill in all required fields.');
      return;
    }

    if (requiresHeightConfirmation && !heightConfirmed) {
      setError('Please confirm the minimum height requirement.');
      return;
    }

    if (requiresGuardianDetails && (!guardianFirstName.trim() || !guardianLastName.trim() || !guardianPhoneNumber.trim())) {
      setError('Parent/Guardian details (including phone number) are required for participants under 18.');
      return;
    }

    if (!sigCanvas.current || sigCanvas.current.isEmpty()) {
      setError('Please provide a signature.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signatureDataUrl = sigCanvas.current.getTrimmedCanvas().toDataURL('image/png');
      const waiverId = `wv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Upload to Storage; on any failure fall back to embedding the data URL
      // so a customer on flaky venue wifi is never blocked from signing.
      const signaturePath = await uploadWaiverSignature(currentBooking.id, waiverId, signatureDataUrl);

      const newWaiver: Waiver = {
        id: waiverId,
        bookingId: currentBooking.id,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        age: isCorporateEvent ? '' : Number(age),
        heightConfirmed: requiresHeightConfirmation ? heightConfirmed : true,
        guardianFirstName: requiresGuardianDetails ? guardianFirstName.trim() : undefined,
        guardianLastName: requiresGuardianDetails ? guardianLastName.trim() : undefined,
        guardianPhoneNumber: requiresGuardianDetails ? guardianPhoneNumber.trim() : undefined,
        ...(signaturePath ? { signaturePath } : { signatureDataUrl }),
        signedAt: new Date().toISOString(),
        status: 'Signed'
      };

      addWaiver(currentBooking.id, newWaiver);
      setIsSuccess(true);
    } finally {
      setIsSubmitting(false);
    }
  };
```

- [ ] **Step 4: Disable the submit button while uploading**

Replace lines 596-601:

```tsx
                <button 
                  type="submit" 
                  className="w-full md:w-auto md:min-w-[300px] text-white font-extrabold text-lg px-8 py-4 rounded-xl shadow-[0_0_25px_rgba(0,243,255,0.3)] hover:shadow-[0_0_35px_rgba(0,243,255,0.5)] transition-all hover:-translate-y-1 uppercase tracking-widest bg-cover bg-center border-2 border-cyan-400/30"
                  style={{ backgroundImage: 'url(/assets/sign.png)' }}
                >
                  Agree & Sign Waiver
                </button>
```

with:

```tsx
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="w-full md:w-auto md:min-w-[300px] text-white font-extrabold text-lg px-8 py-4 rounded-xl shadow-[0_0_25px_rgba(0,243,255,0.3)] hover:shadow-[0_0_35px_rgba(0,243,255,0.5)] transition-all hover:-translate-y-1 uppercase tracking-widest bg-cover bg-center border-2 border-cyan-400/30 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 flex items-center justify-center gap-3"
                  style={{ backgroundImage: 'url(/assets/sign.png)' }}
                >
                  {isSubmitting && <Loader2 className="animate-spin" size={20} />}
                  {isSubmitting ? 'Signing…' : 'Agree & Sign Waiver'}
                </button>
```

- [ ] **Step 5: Verify the type-check and tests pass**

```bash
npm run lint && npm test
```

Expected: both PASS.

- [ ] **Step 6: Commit**

```bash
git add components/ClientWaiverView.tsx
git commit -m "feat(waivers): upload signature to Storage on public waiver sign

Falls back to the inline data URL if the upload fails so a customer on flaky
venue wifi is never blocked. Adds an isSubmitting guard — handleSubmit is now
async, which would otherwise let a double-tap create two waivers."
```

---

## Task 7: Upload on sign — staff participant modal

**Files:**
- Modify: `components/ParticipantWaiverModal.tsx` (lines 1-6 imports, 26-27 state, 42-96 handleSubmit, 296 submit button)

Same change on the staff/authenticated path. The modal must stay open during the upload — `onClose()` at line 95 would otherwise unmount the component mid-await.

- [ ] **Step 1: Add the imports**

Add after `import { Button } from './ui/Button';`:

```tsx
import { uploadWaiverSignature } from '../lib/waiverSignature';
```

And add `Loader2` to the existing lucide-react import on line 3:

```tsx
import { X, CheckCircle, AlertCircle, Maximize2, Minimize2, Loader2 } from 'lucide-react';
```

- [ ] **Step 2: Add the submitting state**

After `const [isWaiverExpanded, setIsWaiverExpanded] = useState(false);` (line 27), add:

```tsx
  const [isSubmitting, setIsSubmitting] = useState(false);
```

- [ ] **Step 3: Make `handleSubmit` async and upload the signature**

Replace the whole body from line 42 (`const handleSubmit = (e: React.FormEvent) => {`) through line 96 (`  };`) with:

```tsx
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // handleSubmit is now async (the signature upload), so a double-click could
    // otherwise create two waivers.
    if (isSubmitting) return;

    if (!firstName.trim() || !lastName.trim() || (isBdayEvent && age === '')) {
      setError('Please fill in all required fields.');
      return;
    }

    if (requiresHeightConfirmation && !heightConfirmed) {
      setError('Please confirm the minimum height requirement.');
      return;
    }

    if (requiresGuardianDetails && (!guardianFirstName.trim() || !guardianLastName.trim() || !guardianPhoneNumber.trim())) {
      setError('Parent/Guardian details including phone number are required for participants under 18.');
      return;
    }

    if (!sigCanvas.current || sigCanvas.current.isEmpty()) {
      setError('Please provide a signature.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signatureDataUrl = sigCanvas.current.getTrimmedCanvas().toDataURL('image/png');
      const waiverId = `wv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Upload to Storage; on any failure fall back to embedding the data URL.
      const signaturePath = await uploadWaiverSignature(currentBooking.id, waiverId, signatureDataUrl);

      const newWaiver: Waiver = {
        id: waiverId,
        bookingId: currentBooking.id,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        age: isBdayEvent ? Number(age) : '',
        heightConfirmed: requiresHeightConfirmation ? heightConfirmed : true,
        guardianFirstName: requiresGuardianDetails ? guardianFirstName.trim() : undefined,
        guardianLastName: requiresGuardianDetails ? guardianLastName.trim() : undefined,
        guardianPhoneNumber: requiresGuardianDetails ? guardianPhoneNumber.trim() : undefined,
        ...(signaturePath ? { signaturePath } : { signatureDataUrl }),
        signedAt: new Date().toISOString(),
        status: 'Signed'
      };

      addWaiver(currentBooking.id, newWaiver);

      // Reset form
      setFirstName('');
      setLastName('');
      setAge('');
      setHeightConfirmed(false);
      setGuardianFirstName('');
      setGuardianLastName('');
      setGuardianPhoneNumber('');
      // Optional chaining: there is now an `await` between the null check above
      // and this line, so the ref can legitimately have been cleared by then.
      sigCanvas.current?.clear();

      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };
```

- [ ] **Step 4: Disable the submit button while uploading**

Replace line 296:

```tsx
          <Button type="submit" form="waiver-form" className="bg-neon-blue hover:bg-neon-blue/80 text-black font-bold border-none shadow-[0_0_15px_rgba(0,243,255,0.4)]">
            Confirm & Sign Waiver
          </Button>
```

with:

```tsx
          <Button type="submit" form="waiver-form" disabled={isSubmitting} className="bg-neon-blue hover:bg-neon-blue/80 text-black font-bold border-none shadow-[0_0_15px_rgba(0,243,255,0.4)] disabled:opacity-60 disabled:cursor-not-allowed">
            {isSubmitting && <Loader2 className="animate-spin" size={18} />}
            {isSubmitting ? 'Signing…' : 'Confirm & Sign Waiver'}
          </Button>
```

`Button` spreads `...props` onto the underlying `<button>` (see `components/ui/Button.tsx:29`), so `disabled` is forwarded.

- [ ] **Step 5: Verify the type-check and tests pass**

```bash
npm run lint && npm test
```

Expected: both PASS. Confirm no signing path still writes an unconditional data URL:

```bash
grep -rn "signatureDataUrl," components/
```

Expected output: no matches (both call sites now use the conditional spread).

- [ ] **Step 6: Commit**

```bash
git add components/ParticipantWaiverModal.tsx
git commit -m "feat(waivers): upload signature to Storage on staff waiver sign"
```

---

## Task 8: Backfill script

**Files:**
- Create: `dev-scripts/backfill-waiver-signatures.mjs`

Follows the existing `dev-scripts/` conventions: ESM, `dotenv` from `.env.local`, service-role key, run manually with `node`. `dev-scripts/` is excluded from `tsconfig.json`, so this file is not type-checked.

- [ ] **Step 1: Write the script**

Create `dev-scripts/backfill-waiver-signatures.mjs`:

```js
/**
 * One-off backfill: move base64 waiver signatures out of bookings.waivers[]
 * into the `waiver-signatures` Storage bucket.
 *
 *   node dev-scripts/backfill-waiver-signatures.mjs                # dry run (default)
 *   node dev-scripts/backfill-waiver-signatures.mjs --limit=10 --apply
 *   node dev-scripts/backfill-waiver-signatures.mjs --apply
 *
 * Safety:
 *   - Dry run by default; nothing is written without --apply.
 *   - Dumps a full JSON backup of every row it will touch BEFORE the first write.
 *   - Idempotent: skips waivers that already have signaturePath. Safe to re-run.
 *
 * KNOWN RACE: a staff browser tab holding a stale pre-migration copy in
 * localStorage can push it back — the merge guard in store.ts merges waivers by
 * id, ids are preserved here, so the local (fat) copy wins that write and the
 * row re-inflates. Run during low traffic and re-run afterwards; re-running is
 * free because this script is idempotent.
 */
import { config } from 'dotenv';
config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const BUCKET = 'waiver-signatures';
const PAGE_SIZE = 200;

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const limitArg = args.find((a) => a.startsWith('--limit='));
const LIMIT = limitArg ? Number(limitArg.split('=')[1]) : Infinity;

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}
const supabase = createClient(supabaseUrl, serviceKey);

const sanitizeSegment = (value, fallback) =>
  String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || fallback;

const buildPath = (bookingId, waiverId) =>
  `${sanitizeSegment(bookingId, 'unknown')}/${sanitizeSegment(waiverId, 'waiver')}-${randomUUID().replace(/-/g, '').slice(0, 8)}.png`;

const decodeDataUrl = (dataUrl) => {
  const match = /^data:([^;,]*);base64,(.*)$/s.exec(dataUrl || '');
  if (!match) throw new Error('not a base64 data URL');
  return Buffer.from(match[2], 'base64');
};

async function fetchAllRows() {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('bookings')
      .select('id, waivers')
      .not('waivers', 'is', null)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function run() {
  console.log(APPLY ? '=== APPLY MODE (writes enabled) ===' : '=== DRY RUN (no writes) ===');

  const rows = await fetchAllRows();
  const candidates = rows.filter((r) =>
    Array.isArray(r.waivers) && r.waivers.some((w) => w?.signatureDataUrl && !w?.signaturePath),
  );
  console.log(`Scanned ${rows.length} rows with waivers; ${candidates.length} need migration.`);

  const targets = candidates.slice(0, LIMIT === Infinity ? candidates.length : LIMIT);
  if (LIMIT !== Infinity) console.log(`--limit=${LIMIT}: processing ${targets.length} of them.`);

  const bytesBefore = targets.reduce((sum, r) => sum + Buffer.byteLength(JSON.stringify(r.waivers)), 0);

  if (APPLY && targets.length) {
    const backupPath = `waiver-signatures-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    writeFileSync(backupPath, JSON.stringify(targets, null, 2));
    console.log(`Backup of ${targets.length} rows written to ${backupPath}`);
  }

  let migrated = 0;
  let failed = 0;
  let rowsUpdated = 0;
  let bytesAfter = 0;

  for (const row of targets) {
    let rowChanged = false;
    const waivers = [];

    for (const waiver of row.waivers) {
      if (!waiver?.signatureDataUrl || waiver?.signaturePath) {
        waivers.push(waiver);
        continue;
      }
      try {
        const bytes = decodeDataUrl(waiver.signatureDataUrl);
        const path = buildPath(row.id, waiver.id);

        if (APPLY) {
          const { error } = await supabase.storage
            .from(BUCKET)
            .upload(path, bytes, { contentType: 'image/png', upsert: false });
          if (error) throw error;
        }

        const { signatureDataUrl, ...rest } = waiver;
        waivers.push({ ...rest, signaturePath: path });
        rowChanged = true;
        migrated += 1;
      } catch (err) {
        // Leave this waiver untouched (it keeps its data URL) and continue.
        console.warn(`  ! ${row.id}/${waiver?.id}: ${err.message || err}`);
        waivers.push(waiver);
        failed += 1;
      }
    }

    bytesAfter += Buffer.byteLength(JSON.stringify(waivers));

    if (rowChanged) {
      rowsUpdated += 1;
      if (APPLY) {
        const { error } = await supabase.from('bookings').update({ waivers }).eq('id', row.id);
        if (error) {
          console.error(`  !! row update failed for ${row.id}: ${error.message}`);
          failed += 1;
        }
      }
    }
  }

  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  console.log('\n--- Summary ---');
  console.log(`Rows scanned:      ${rows.length}`);
  console.log(`Rows updated:      ${rowsUpdated}${APPLY ? '' : ' (would be)'}`);
  console.log(`Waivers migrated:  ${migrated}${APPLY ? '' : ' (would be)'}`);
  console.log(`Failures:          ${failed}`);
  console.log(`waivers[] before:  ${kb(bytesBefore)}`);
  console.log(`waivers[] after:   ${kb(bytesAfter)}`);
  console.log(`Reclaimed:         ${kb(bytesBefore - bytesAfter)}`);
  if (!APPLY) console.log('\nRe-run with --apply to write.');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Verify the script parses**

```bash
node --check dev-scripts/backfill-waiver-signatures.mjs
```

Expected: no output, exit 0.

- [ ] **Step 3: Verify dry-run is the default**

Confirm mechanically that no write call is reachable without `--apply`:

```bash
grep -n "APPLY" dev-scripts/backfill-waiver-signatures.mjs
```

Expected: every `.upload(` and `.update(` call is inside an `if (APPLY)` block. Read the output and confirm — there should be exactly one `const APPLY =`, one `if (APPLY && targets.length)` guarding the backup, and two `if (APPLY)` guards around the upload and the row update.

- [ ] **Step 4: Add it to the dev-scripts README**

Append to `dev-scripts/README.md`:

```markdown

## backfill-waiver-signatures.mjs

One-off migration: moves base64 waiver signatures out of `bookings.waivers[]` into the
`waiver-signatures` Storage bucket. Dry run by default; `--apply` to write; `--limit=N` to
do a small batch first. Idempotent — safe to re-run (and re-running is the remedy if a
stale browser tab re-inflates a row mid-backfill).
```

- [ ] **Step 5: Commit**

```bash
git add dev-scripts/backfill-waiver-signatures.mjs dev-scripts/README.md
git commit -m "feat(scripts): add waiver signature Storage backfill

Dry-run by default, JSON backup before first write, idempotent."
```

---

## Task 9: Full CI gate

**Files:** none (verification only)

- [ ] **Step 1: Run the full CI gate**

```bash
npm run lint && npm test && npm run build
```

Expected: all three PASS. This mirrors `.github/workflows/ci.yml`.

- [ ] **Step 2: Confirm no unconditional signature reads remain**

```bash
grep -rn "signatureDataUrl" --include="*.tsx" --include="*.ts" components/ lib/ store/ types.ts
```

Expected hits only: the deprecated field declaration in `types.ts`, the fallback branch in `lib/waiverSignature.ts`, the fallback assignments in the two signing components, and the test file. No `<img src={waiver.signatureDataUrl}>` anywhere.

- [ ] **Step 3: Commit any fixes**

If steps 1-2 surfaced nothing, there is nothing to commit — proceed.

---

## Post-merge rollout (manual, not part of the code change)

1. Apply the Storage migration to Supabase so the bucket exists.
2. Deploy. New signatures now go to Storage; old rows still render via the data-URL fallback.
3. `node dev-scripts/backfill-waiver-signatures.mjs` — review the dry-run report.
4. `node dev-scripts/backfill-waiver-signatures.mjs --limit=10 --apply` — verify those waivers render on-screen **and** in print.
5. `node dev-scripts/backfill-waiver-signatures.mjs --apply` — full run, during low traffic.
6. Re-run once more after traffic settles, to catch any row re-inflated by a stale browser tab.
