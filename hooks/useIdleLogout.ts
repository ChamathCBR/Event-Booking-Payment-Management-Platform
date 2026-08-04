import { useEffect } from 'react';
import {
  SESSION_INACTIVITY_MS,
  LAST_ACTIVITY_KEY,
  signOutAndClear,
} from '../lib/sessionPolicy';

/**
 * Events that count as a human being present.
 *
 * Deliberately EXCLUDED:
 *  - `visibilitychange` / `focus` / `blur` — a tab coming back to the
 *    foreground is the browser's doing, not a person's. Counting it would let
 *    an unattended machine renew itself off window-manager noise, which is the
 *    exact failure mode this hook exists to prevent.
 *  - `mousemove` — fires continuously and can be produced by a nudged desk or
 *    a jittery optical mouse. `pointerdown` requires an actual click.
 *
 * `wheel` and `touchstart` are included so reading a long booking list or
 * scrolling on a tablet counts as presence.
 */
export const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Pure deadline test, extracted so the policy can be asserted without a DOM.
 * A missing/corrupt timestamp yields 0, which fails closed (signs out).
 */
export function isIdleExpired(lastActivityAt: number, now: number): boolean {
  return now - lastActivityAt >= SESSION_INACTIVITY_MS;
}

/** How often to test the idle deadline. Minute resolution is plenty for 8h. */
const CHECK_INTERVAL_MS = 60_000;

/** Don't write to localStorage on every keystroke. */
const ACTIVITY_WRITE_THROTTLE_MS = 30_000;

function readLastActivity(): number {
  try {
    const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

/**
 * Signs the user out after SESSION_INACTIVITY_MS with no interaction.
 *
 * Complements — does not replace — the server-side policy. See the comment in
 * `lib/sessionPolicy.ts` for why the server's inactivity timeout cannot catch
 * an open-but-unattended tab on its own.
 *
 * Notes on robustness:
 *  - The deadline is checked against a stored timestamp rather than a
 *    `setTimeout` that gets reset on every event. That keeps it correct when
 *    the interval is throttled in a background tab, and when the machine
 *    sleeps and wakes hours later (the elapsed check simply sees a large
 *    delta and signs out, which is the desired outcome).
 *  - Last-activity is shared through localStorage so a staff member working
 *    in one tab doesn't get logged out of another.
 *
 * @param enabled Only run for authenticated staff routes.
 */
export function useIdleLogout(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    let lastWrite = 0;

    const markActive = () => {
      const now = Date.now();
      if (now - lastWrite < ACTIVITY_WRITE_THROTTLE_MS) return;
      lastWrite = now;
      try {
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        /* storage full or unavailable — the interval below still uses the
           last value that was written successfully, so we fail closed. */
      }
    };

    // Seed immediately: mounting the dashboard is itself a sign of presence,
    // and without this a fresh login with no stored timestamp reads 0 and
    // would sign out on the first tick.
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
      lastWrite = Date.now();
    } catch {
      /* ignore */
    }

    ACTIVITY_EVENTS.forEach(event =>
      window.addEventListener(event, markActive, { passive: true })
    );

    const interval = setInterval(() => {
      const lastActivityAt = readLastActivity();
      const idleFor = Date.now() - lastActivityAt;
      if (isIdleExpired(lastActivityAt, Date.now())) {
        console.log(
          `[Session] Idle for ${Math.round(idleFor / 60_000)} min — signing out`
        );
        void signOutAndClear('idle');
      }
    }, CHECK_INTERVAL_MS);

    return () => {
      clearInterval(interval);
      ACTIVITY_EVENTS.forEach(event =>
        window.removeEventListener(event, markActive)
      );
    };
  }, [enabled]);
}
