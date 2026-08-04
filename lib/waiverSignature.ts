/**
 * Waiver signature images live as objects in a Supabase Storage bucket rather
 * than as base64 data URLs embedded in the booking row.  This module is the
 * only place that knows the bucket name, the object path format, and how to
 * read a signature back (including the legacy data-URL fallback).
 *
 * See supabase/migrations/20260802000000_waiver_signatures_storage.sql.
 */

import { supabase } from './supabase';
import type { Waiver } from '../types';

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
