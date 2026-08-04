/**
 * Egress guards on the realtime sync engine.
 *
 * These tests exist because of a real incident: in July 2026 the realtime
 * "bridge poll" re-downloaded the entire bookings table every 30s from any tab
 * whose postgres_changes binding never bound, producing 837 GB of Supabase
 * egress (~$50 overage) from one unattended office Mac. PR #14 added three
 * guards to that poll — hidden-tab skip, a 5-minute rate limit, and recent-only
 * fetches — but left the same expensive call unguarded in markBindingHealthy(),
 * which was still costing ~275 full-table fetches/day as of 2026-08-02.
 *
 * Nothing in CI would notice if a refactor deleted any of those guards, which is
 * exactly how the markBindingHealthy() gap survived the first fix. That is what
 * this file is for. If a test here fails, assume you have re-opened an egress
 * leak before assuming the test is wrong.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Recorded Supabase queries ────────────────────────────────────────────────
type QueryRecord = { table: string; columns: string; filters: string[] };
let queries: QueryRecord[] = [];

const makeBuilder = (table: string) => {
  const rec: QueryRecord = { table, columns: '', filters: [] };
  const builder: any = {
    select(cols: string) {
      rec.columns = cols;
      queries.push(rec);
      return builder;
    },
    gte(col: string) { rec.filters.push(`gte:${col}`); return builder; },
    lt(col: string) { rec.filters.push(`lt:${col}`); return builder; },
    is(col: string) { rec.filters.push(`is:${col}`); return builder; },
    in(col: string) { rec.filters.push(`in:${col}`); return builder; },
    eq(col: string) { rec.filters.push(`eq:${col}`); return builder; },
    order() { return builder; },
    range() { return builder; },
    // Thenable so `await` resolves at whatever point the chain ends.
    then(resolve: (v: unknown) => unknown) {
      return Promise.resolve({ data: [], error: null }).then(resolve);
    },
  };
  return builder;
};

// ── Fake realtime channel ────────────────────────────────────────────────────
let channelHandlers: Record<string, (payload: unknown) => void> = {};
let subscribeCallback: ((status: string, err?: Error) => void) | null = null;

const fakeChannel: any = {
  on(event: string, _filter: unknown, cb: (payload: unknown) => void) {
    channelHandlers[event] = cb;
    return fakeChannel;
  },
  subscribe(cb: (status: string, err?: Error) => void) {
    subscribeCallback = cb;
    return fakeChannel;
  },
};

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => makeBuilder(table),
    channel: () => fakeChannel,
    removeChannel: vi.fn(),
    realtime: { disconnect: vi.fn() },
  },
}));

import { createSyncSlice } from '../store/slices/syncSlice';

// ── document stub (tests run in node; the slice guards on `typeof document`) ──
let visibilityListeners: Array<() => void> = [];
const setHidden = (hidden: boolean) => {
  (globalThis as any).document.hidden = hidden;
};
const fireVisibilityChange = () => visibilityListeners.forEach((f) => f());

// Query-shape helpers. A "full row" read is select('*'); the historical Phase 2
// backfill is the one filtered with lt:createdAt, the recent window with gte.
const fullRowReads = () => queries.filter((q) => q.columns === '*');
const recentWindowReads = () => fullRowReads().filter((q) => q.filters.includes('gte:createdAt'));
const historicalReads = () => fullRowReads().filter((q) => q.filters.includes('lt:createdAt'));

const FIVE_MIN = 5 * 60_000;
let dispose: (() => void) | null = null;

/** Start the sync engine and let the initial startup fetch drain. */
const startSync = async () => {
  // Zustand StateCreator signature: (set, get, store). The slice only uses the
  // first two; `bookings: []` keeps pollMissingBookingIds' diff trivially empty.
  const slice = createSyncSlice(
    (() => undefined) as any,
    (() => ({ bookings: [] })) as any,
    {} as any,
  );
  dispose = slice.startSupabaseSync();
  // fetchAllData races _initialOutboundDone against an 800ms timeout.
  await vi.advanceTimersByTimeAsync(1000);
  queries = [];
};

/** Drive the channel to a bound/healthy state, as the server would. */
const healBinding = async () => {
  subscribeCallback?.('SUBSCRIBED');
  channelHandlers['system']?.({ extension: 'postgres_changes', status: 'ok' });
  await vi.advanceTimersByTimeAsync(1000);
};

/** Drop the socket, which clears bindingHealthy. */
const dropBinding = () => subscribeCallback?.('CHANNEL_ERROR');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-08-02T12:00:00.000Z'));
  queries = [];
  channelHandlers = {};
  subscribeCallback = null;
  visibilityListeners = [];
  (globalThis as any).document = {
    hidden: false,
    addEventListener: (event: string, cb: () => void) => {
      if (event === 'visibilitychange') visibilityListeners.push(cb);
    },
    removeEventListener: () => undefined,
  };
});

afterEach(() => {
  dispose?.();
  dispose = null;
  vi.useRealTimers();
  delete (globalThis as any).document;
});

describe('bridge poll (realtime degraded)', () => {
  it('issues no query at all while the tab is hidden', async () => {
    await startSync();
    // Binding never confirmed => bridge poll is armed.
    subscribeCallback?.('SUBSCRIBED');
    setHidden(true);

    // Ten minutes of 30s ticks — the exact shape that burned 837 GB.
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(queries).toEqual([]);
  });

  it('rate-limits fetches to one per 5 minutes while visible', async () => {
    await startSync();
    subscribeCallback?.('SUBSCRIBED');

    // Two 30s ticks inside the same 5-minute window.
    await vi.advanceTimersByTimeAsync(30_000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(recentWindowReads()).toHaveLength(1);

    // Past the window, a second fetch is allowed.
    await vi.advanceTimersByTimeAsync(FIVE_MIN);
    expect(recentWindowReads()).toHaveLength(2);
  });

  it('never re-downloads the historical backfill', async () => {
    await startSync();
    subscribeCallback?.('SUBSCRIBED');

    await vi.advanceTimersByTimeAsync(30 * 60_000);

    expect(recentWindowReads().length).toBeGreaterThan(0);
    expect(historicalReads()).toEqual([]);
  });
});

describe('heal-triggered reconcile (markBindingHealthy)', () => {
  it('issues no query when the binding heals while the tab is hidden', async () => {
    await startSync();
    setHidden(true);

    await healBinding();

    // WebSocket handlers are NOT throttled by the browser, so this path has to
    // gate on visibility itself — nothing upstream will do it.
    expect(queries).toEqual([]);
  });

  it('collapses repeated rebinds inside 5 minutes into a single fetch', async () => {
    await startSync();

    // A flapping socket: drop/rebind four times in quick succession.
    for (let i = 0; i < 4; i += 1) {
      dropBinding();
      await healBinding();
      await vi.advanceTimersByTimeAsync(20_000);
    }

    expect(fullRowReads()).toHaveLength(1);
  });

  it('reconciles the recent window only, not the whole table', async () => {
    await startSync();

    await healBinding();

    expect(recentWindowReads()).toHaveLength(1);
    expect(historicalReads()).toEqual([]);
  });

  it('replays a reconcile deferred while hidden once the tab is visible again', async () => {
    await startSync();
    setHidden(true);
    await healBinding();
    expect(queries).toEqual([]);

    // Returning to the tab must reconcile. onVisibilityChange's own catch-up
    // branch cannot cover this case — it only runs while !bindingHealthy, and
    // the binding is healthy by now — so a dropped flag silently loses every
    // cross-device edit made during the hidden window.
    setHidden(false);
    fireVisibilityChange();
    await vi.advanceTimersByTimeAsync(1000);

    expect(recentWindowReads()).toHaveLength(1);
    expect(historicalReads()).toEqual([]);
  });
});

describe('shared rate limiter', () => {
  it('cannot be bypassed by alternating between the bridge poll and a rebind', async () => {
    await startSync();

    // Bridge poll fires first (binding never confirmed).
    subscribeCallback?.('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(recentWindowReads()).toHaveLength(1);

    // Immediately heal: if the two paths kept separate timestamps, this would
    // sneak a second fetch through inside the same 5-minute window.
    await healBinding();
    expect(recentWindowReads()).toHaveLength(1);
  });
});
