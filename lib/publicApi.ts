/**
 * Client for the public (customer-facing) booking endpoints.
 *
 * Customer pages must NOT talk to Supabase directly: `public.bookings` is being
 * locked down so the anon key shipped in this bundle can no longer read or write
 * it (supabase/migrations/20260708000001_lockdown_bookings_anon_access.sql.staged).
 * Everything a customer needs goes through `/api/public-*`, which uses the
 * service-role key server-side and returns only client-safe fields.
 *
 * Deliberately plain `fetch`, never `authFetch` — these endpoints are called
 * without a Supabase session (see lib/authFetch.ts).
 */
import type { Booking, Waiver } from '../types';

export class PublicApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'PublicApiError';
    this.status = status;
  }
}

const apiBase = (): string =>
  import.meta.env.VITE_API_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');

/**
 * Fetch the customer-visible view of a booking.
 *
 * Throws PublicApiError. `status: 0` means the request never reached the server,
 * which callers should present differently from a 404 — one is "check your
 * connection", the other is "this link is no longer valid".
 */
export async function getPublicBooking(bookingId: string): Promise<Booking> {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}/api/public-booking?id=${encodeURIComponent(bookingId)}`);
  } catch {
    throw new PublicApiError(0, 'Network error — please check your connection and try again.');
  }

  if (!response.ok) {
    const message = response.status === 404
      ? 'This booking link is no longer valid. Please contact us for an up-to-date link.'
      : 'Could not load this booking. Please try again shortly.';
    throw new PublicApiError(response.status, message);
  }

  const payload = await response.json();
  return payload.booking as Booking;
}

/**
 * Shared POST helper. Unlike the read path these must surface a usable message:
 * a failed waiver or confirmation has to tell the customer, not fail silently
 * behind a success screen.
 */
async function postPublic<T>(path: string, body: T): Promise<Booking> {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PublicApiError(0, 'Network error — please check your connection and try again.');
  }

  if (!response.ok) {
    // 409s carry a deliberate, customer-readable explanation (e.g. "a confirmed
    // booking cannot be declined online"); everything else gets a generic line.
    let message = 'Something went wrong. Please try again, or contact us if it keeps happening.';
    try {
      const body = await response.json();
      if (response.status === 409 && typeof body?.error === 'string') message = body.error;
      else if (response.status === 429) message = 'Too many attempts. Please wait a minute and try again.';
      else if (response.status === 404) message = 'This booking link is no longer valid. Please contact us.';
    } catch { /* keep the generic message */ }
    throw new PublicApiError(response.status, message);
  }

  const payload = await response.json();
  return payload.booking as Booking;
}

export const submitWaiver = (bookingId: string, waiver: Waiver): Promise<Booking> =>
  postPublic('/api/submit-waiver', { bookingId, waiver });

export const respondToProposal = (
  bookingId: string,
  response: 'confirm' | 'decline',
  reason?: string,
  feedback?: string,
): Promise<Booking> =>
  postPublic('/api/proposal-response', { bookingId, response, reason, feedback });

export const requestAddons = (bookingId: string, pendingAddons: Record<string, unknown>): Promise<Booking> =>
  postPublic('/api/request-addons', { bookingId, pendingAddons });
