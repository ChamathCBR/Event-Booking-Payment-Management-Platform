import { supabase } from './supabase';

/**
 * fetch() wrapper that attaches the current staff Supabase session as a Bearer
 * token. Use this for calls to staff-only `/api/*` endpoints that are guarded
 * by the server's `verifyAdmin` middleware (e.g. /api/refund-payment,
 * /api/block-slots, /api/users). Public/customer-facing endpoints must NOT use
 * this — they are called without a session.
 *
 * If there is no active session the request is still sent (without the header)
 * so the server returns a clean 401 rather than the call silently hanging.
 */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  const headers = new Headers(init.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
