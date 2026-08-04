import { supabase } from './supabase';

/**
 * Staff session lifetime policy.
 *
 * These constants mirror the server-side rules configured in the Supabase
 * dashboard (Authentication → Sessions). The server is the authority; these
 * exist so the client can expire an idle tab on the same schedule instead of
 * drifting from it.
 *
 * ── Why a client-side idle timer is necessary at all ──────────────────────
 * Supabase's "inactivity timeout" measures time since the last *token
 * refresh*, and supabase-js auto-refreshes roughly hourly for as long as a tab
 * is open. An unattended dashboard therefore refreshes itself forever and
 * never trips the server's idle rule — which is how one always-on back-office
 * PC held a live session for 89 straight days. Only the 7-day timebox would
 * ever have caught it.
 *
 * The idle timer in `hooks/useIdleLogout.ts` closes that gap by measuring time
 * since the last *human interaction* rather than since the last refresh.
 */
export const SESSION_INACTIVITY_MS = 8 * 60 * 60 * 1000; // 8 hours
export const SESSION_TIMEBOX_MS = 4 * 24 * 60 * 60 * 1000; // 4 days

/** Zustand persist key from store.ts. Holds the full staff booking cache. */
export const PERSISTED_STORE_KEY = 'active-games-storage-v5';

/** Shared across tabs so working in one tab doesn't idle-out the others. */
export const LAST_ACTIVITY_KEY = 'active-games-last-activity';

/**
 * Supabase fires `SIGNED_OUT` for both a deliberate logout and a session that
 * expired or was revoked server-side. The two need different handling — a
 * logout wipes the local booking cache, an expiry must preserve it so unsynced
 * edits survive — so we record which one we initiated.
 */
let deliberateSignOut = false;

export function wasDeliberateSignOut(): boolean {
  return deliberateSignOut;
}

/**
 * Remove the persisted staff booking cache (customer names, phone numbers,
 * emails, transactions). Called on deliberate logout only — on a shared
 * back-office machine this data must not outlive the session.
 */
export function clearPersistedStore(): void {
  try {
    localStorage.removeItem(PERSISTED_STORE_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}

/**
 * Deliberate sign-out: end the Supabase session, wipe the persisted cache, and
 * hard-reload so no booking data survives in memory either.
 *
 * `reason` is logged only; both paths clear. Idle logout counts as deliberate
 * because 8 hours of no interaction means nothing is mid-edit.
 */
export async function signOutAndClear(reason: 'user' | 'idle' = 'user'): Promise<void> {
  deliberateSignOut = true;
  console.log(`[Session] Signing out (${reason}) and clearing local cache`);
  try {
    await supabase.auth.signOut();
  } catch (error) {
    // Still clear locally — a failed server call must not leave PII behind.
    console.error('[Session] signOut failed, clearing locally anyway:', error);
  }
  clearPersistedStore();
  // Reload to the bare staff route: drops in-memory bookings and any query
  // params, and lands on the login screen.
  window.location.replace(window.location.pathname);
}
