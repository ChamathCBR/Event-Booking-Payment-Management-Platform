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
-- (<bookingId>/<waiverId>-<random8>.png). A public bucket avoids async
-- signed-URL minting in every render path (staff modal, print, client
-- dashboard).
--
-- SUPERSEDED RATIONALE (kept so the change of footing is explicit): this was
-- originally justified with "the `anon` role already has open SELECT on
-- public.bookings, so signatures are broadly readable today". That is no longer
-- true — 20260708000001_lockdown_bookings_anon_access.sql revokes all anon
-- access to that table. The bucket's safety now rests solely on the random
-- 8-char token in each object path, which is why newSignatureToken() in
-- lib/waiverSignature.ts prefers crypto.randomUUID and must not be weakened.
-- Bucket contents are no longer correlated to a readable booking row, so an
-- object URL leaks a signature image and nothing else.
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
