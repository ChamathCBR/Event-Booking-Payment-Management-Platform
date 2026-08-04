/**
 * Guards on the public booking endpoints.
 *
 * These are reachable by anyone holding a booking ID — the capability in every
 * proposal / waiver / dashboard link. Four properties matter, and each is pinned
 * here: they must not leak staff-only fields, must not be a usable enumeration
 * oracle, must never write a column the action does not own, and must not let a
 * link-holder move a booking backwards (e.g. decline an event already paid for).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Supabase stub ────────────────────────────────────────────────────────────
// lib/supabase-admin.js builds a client (and throws) at import time.
type Resp = { data: unknown; error: unknown };
let selectQueue: Resp[] = [];
let updateResult: { error: unknown } = { error: null };
const selectCols: string[] = [];
const updateCalls: Record<string, unknown>[] = [];
// Atomic-append RPC calls, recorded the same way update() calls are. Default is
// a successful append so existing tests need no per-case setup.
let rpcResult: Resp = { data: [{ applied: true, reason: 'appended', waiver_count: 1 }], error: null };
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];

vi.mock('../lib/supabase-admin.js', () => ({
  supabaseAdmin: {
    from: () => ({
      select: (cols: string) => {
        selectCols.push(cols);
        return { eq: () => ({ maybeSingle: () => Promise.resolve(selectQueue.shift() ?? { data: null, error: null }) }) };
      },
      update: (payload: Record<string, unknown>) => {
        updateCalls.push(payload);
        return { eq: () => Promise.resolve(updateResult) };
      },
    }),
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return Promise.resolve(rpcResult);
    },
  },
}));

const sendMail = vi.fn().mockResolvedValue({ ok: true });
vi.mock('../lib/send-confirmation-email.js', () => ({
  sendServerConfirmationEmail: (...args: unknown[]) => sendMail(...args),
}));

import {
  PUBLIC_BOOKING_COLUMNS,
  PUBLIC_BOOKING_MAX_AGE_DAYS,
  PUBLIC_BOOKING_READ_MAX_AGE_DAYS,
  MAX_WAIVERS_PER_BOOKING,
  isValidBookingId,
  isEnumerableBookingId,
  isBookingPubliclyReachable,
  trimNestedInternalFields,
  validateWaiver,
  validateAddons,
  makeCustomerLogEntry,
  handleGetPublicBooking,
  handleSubmitWaiver,
  handleProposalResponse,
  handleRequestAddons,
  resolveInvoiceEmailRequest,
  buildInvoiceEmailHtml,
  safeInvoiceFilename,
} from '../server/public-booking.js';

const makeRes = () => {
  const res: any = {};
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((payload: unknown) => { res.payload = payload; return res; });
  return res;
};

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);
const LIVE_DATE = daysAgo(1);

/** A valid signature for booking `id` — Storage path form, as the browser now sends. */
const sigFor = (id: string) => ({ signaturePath: `${id}/wv-123-abcd1234.png` });
const goodWaiver = (id: string) => ({ firstName: 'Sam', lastName: 'Ali', age: 30, heightConfirmed: true, ...sigFor(id) });

beforeEach(() => {
  rpcResult = { data: [{ applied: true, reason: 'appended', waiver_count: 1 }], error: null };
  rpcCalls.length = 0;
  selectQueue = [];
  updateResult = { error: null };
  selectCols.length = 0;
  updateCalls.length = 0;
  sendMail.mockClear();
});

// ── Reads ────────────────────────────────────────────────────────────────────

describe('column allowlist', () => {
  const STAFF_ONLY = [
    'activityLog', 'corporateNotes', 'specialNotes', 'isHistorical',
    'source', 'priceSelection', 'pricePerPerson', 'declineFeedback',
    'createdAt', 'inquiryReceivedDate', 'updatedAt',
  ];

  it.each(STAFF_ONLY)('never selects the staff-only column %s', (col) => {
    expect(PUBLIC_BOOKING_COLUMNS).not.toContain(col);
  });

  it('still selects everything the customer views render', () => {
    for (const col of ['id', 'customer', 'date', 'time', 'status', 'totalPrice',
                       'transactions', 'timeline', 'proposalData', 'waivers',
                       'addons', 'pendingAddons', 'deposit', 'remainingPayment']) {
      expect(PUBLIC_BOOKING_COLUMNS).toContain(col);
    }
  });

  it('queries with the allowlist rather than *', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE }, error: null }];
    await handleGetPublicBooking({ query: { id: 'ABC1234' } } as any, makeRes());

    expect(selectCols[0]).not.toBe('*');
    expect(selectCols[0]).not.toContain('activityLog');
    expect(selectCols[0]).toContain('id');
  });
});

describe('nested trimming', () => {
  it('strips staff-only keys inside waivers, transactions, timeline and addons', () => {
    const trimmed: any = trimNestedInternalFields({
      id: 'ABC1234',
      waivers: [{ firstName: 'Sam', isDeleted: true, attended: false }],
      transactions: [{ amount: 500, note: 'staff note', stripePaymentIntentId: 'pi_1', stripeSessionId: 'cs_1', cardLast4: '4242' }],
      timeline: [{ title: 'Race', resourceId: 'party-room-1' }],
      addons: { extraRace: 2, extraRacePrice: 150 },
      proposalData: { finalPrice: 3630, addons: { extraRace: 2, extraRacePrice: 150 } },
    } as any);

    expect(trimmed.waivers[0]).not.toHaveProperty('isDeleted');
    expect(trimmed.waivers[0]).not.toHaveProperty('attended');
    expect(trimmed.transactions[0]).not.toHaveProperty('note');
    expect(trimmed.transactions[0]).not.toHaveProperty('stripePaymentIntentId');
    expect(trimmed.transactions[0]).not.toHaveProperty('stripeSessionId');
    expect(trimmed.transactions[0].cardLast4).toBe('4242'); // customer's own card
    expect(trimmed.timeline[0]).not.toHaveProperty('resourceId');
    expect(trimmed.addons).not.toHaveProperty('extraRacePrice');
    expect(trimmed.proposalData.addons).not.toHaveProperty('extraRacePrice');
    expect(trimmed.proposalData.finalPrice).toBe(3630);
  });

  it('does not mutate the input', () => {
    const input: any = { waivers: [{ firstName: 'Sam', attended: true }] };
    trimNestedInternalFields(input);
    expect(input.waivers[0].attended).toBe(true);
  });

  it('tolerates missing collections', () => {
    expect(() => trimNestedInternalFields({ id: 'ABC1234' } as any)).not.toThrow();
  });
});

describe('recency guard', () => {
  it('serves a future event', () => {
    expect(isBookingPubliclyReachable({ date: '2099-01-01' } as any)).toBe(true);
  });

  it('serves an event inside the window', () => {
    expect(isBookingPubliclyReachable({ date: daysAgo(PUBLIC_BOOKING_MAX_AGE_DAYS - 1) } as any)).toBe(true);
  });

  it('refuses an event past the window', () => {
    expect(isBookingPubliclyReachable({ date: daysAgo(PUBLIC_BOOKING_MAX_AGE_DAYS + 1) } as any)).toBe(false);
  });

  it('refuses the sequential-id era outright (nov24/sep25 events)', () => {
    // The 391 rows with trivially guessable ids like `sep25-50`.
    expect(isBookingPubliclyReachable({ date: '2025-09-14' } as any)).toBe(false);
    expect(isBookingPubliclyReachable({ date: '2024-11-02' } as any)).toBe(false);
  });

  it('serves an undated booking — a live inquiry has no event date yet', () => {
    expect(isBookingPubliclyReachable({ date: '' } as any)).toBe(true);
    expect(isBookingPubliclyReachable({} as any)).toBe(true);
  });

  it('handles a full ISO timestamp, not just YYYY-MM-DD', () => {
    expect(isBookingPubliclyReachable({ date: '2033-11-11T00:00:00.000Z' } as any)).toBe(true);
    expect(isBookingPubliclyReachable({ date: '2024-11-11T00:00:00.000Z' } as any)).toBe(false);
  });
});

// ── Read window vs write window ──────────────────────────────────────────────
// The 30-day guard was blocking real customers: only ~152 of 1,972 rows were
// publicly reachable, so anyone holding a valid link to an older event got a
// 404 indistinguishable from an attack probe. Reads now get a much longer
// window so a customer can still open their own proposal/invoice; writes keep
// the strict one, because that is where abuse actually lands.
//
// Crucially the extended read window is NOT granted to guessable ids. The
// original guard used age as a PROXY for id strength ("every sequential id
// belongs to a 2024-2025 event"), so naively widening it by date alone would
// re-expose all 391 trivially-walkable `dec25-9` rows. Gating on the id itself
// keeps that defence exactly while unblocking the 1,417 random-id rows.
describe('id guessability', () => {
  it('flags the sequential production ids', () => {
    for (const id of ['dec25-9', 'nov24-01', 'sep25-50', 'SEP25-50']) {
      expect(isEnumerableBookingId(id)).toBe(true);
    }
  });

  it('flags 4-char ids — a 1.6M space the 30/min limiter exhausts in about a month', () => {
    expect(isEnumerableBookingId('b123')).toBe(true);
    expect(isEnumerableBookingId('qkm7')).toBe(true);
  });

  it('does not flag the random 5-7 char ids that most bookings use', () => {
    for (const id of ['99x7jm', 'u4kjh6', '86h26', 'j6jplku', '91DDEBD', '0p2wj']) {
      expect(isEnumerableBookingId(id)).toBe(false);
    }
  });

  it('does not flag a long legacy id', () => {
    expect(isEnumerableBookingId('wh-1770000000000-abc')).toBe(false);
  });

  it('is safe on a missing or non-string id', () => {
    expect(isEnumerableBookingId(undefined as any)).toBe(false);
    expect(isEnumerableBookingId(null as any)).toBe(false);
    expect(isEnumerableBookingId(12345 as any)).toBe(false);
  });
});

describe('recency guard — read window', () => {
  const OLD = daysAgo(PUBLIC_BOOKING_MAX_AGE_DAYS + 200);

  it('is longer than the write window', () => {
    expect(PUBLIC_BOOKING_READ_MAX_AGE_DAYS).toBeGreaterThan(PUBLIC_BOOKING_MAX_AGE_DAYS);
  });

  it('serves an old booking with a random id when given the read window', () => {
    // The customer-facing regression this fixes: a real link to a past event.
    expect(
      isBookingPubliclyReachable({ id: '99x7jm', date: OLD } as any, new Date(), PUBLIC_BOOKING_READ_MAX_AGE_DAYS),
    ).toBe(true);
  });

  it('still refuses that same old booking on the WRITE window', () => {
    expect(isBookingPubliclyReachable({ id: '99x7jm', date: OLD } as any)).toBe(false);
  });

  it('refuses a guessable id even on the read window — the enumeration defence', () => {
    expect(
      isBookingPubliclyReachable({ id: 'dec25-9', date: OLD } as any, new Date(), PUBLIC_BOOKING_READ_MAX_AGE_DAYS),
    ).toBe(false);
    expect(
      isBookingPubliclyReachable({ id: 'b123', date: OLD } as any, new Date(), PUBLIC_BOOKING_READ_MAX_AGE_DAYS),
    ).toBe(false);
  });

  it('refuses anything past even the read window', () => {
    expect(
      isBookingPubliclyReachable(
        { id: '99x7jm', date: daysAgo(PUBLIC_BOOKING_READ_MAX_AGE_DAYS + 1) } as any,
        new Date(),
        PUBLIC_BOOKING_READ_MAX_AGE_DAYS,
      ),
    ).toBe(false);
  });
});

describe('id validation', () => {
  it('accepts the real id shapes in production', () => {
    for (const id of ['ABC1234', 'sep25-50', '07akje', 'hist-feb26-adam', 'Z1PFU7X']) {
      expect(isValidBookingId(id)).toBe(true);
    }
  });

  it('rejects junk, injection attempts and absent ids', () => {
    for (const id of ['', 'ab', null, undefined, 42, '../../etc/passwd', "a' or '1'='1", 'x'.repeat(41)]) {
      expect(isValidBookingId(id as any)).toBe(false);
    }
  });
});

describe('GET responses', () => {
  it('400s an invalid id without touching the database', async () => {
    const res = makeRes();
    await handleGetPublicBooking({ query: { id: '..' } } as any, res);
    expect(res.statusCode).toBe(400);
    expect(selectCols).toHaveLength(0);
  });

  it('404s an unknown booking', async () => {
    selectQueue = [{ data: null, error: null }];
    const res = makeRes();
    await handleGetPublicBooking({ query: { id: 'ABC1234' } } as any, res);
    expect(res.statusCode).toBe(404);
  });

  it('404s — never 403 — a booking that exists but is too old', async () => {
    // A 403 would confirm the id exists, handing an enumerator the exact oracle
    // the recency guard is meant to deny.
    selectQueue = [{ data: { id: 'sep25-50', date: '2025-09-14' }, error: null }];
    const res = makeRes();
    await handleGetPublicBooking({ query: { id: 'sep25-50' } } as any, res);
    expect(res.statusCode).toBe(404);
    expect(res.payload).toEqual({ error: 'Booking not found' });
  });

  it('returns a trimmed booking for a live one', async () => {
    selectQueue = [{
      data: {
        id: 'ABC1234', date: LIVE_DATE,
        customer: { name: 'Aisha' },
        transactions: [{ amount: 500, stripePaymentIntentId: 'pi_secret' }],
      },
      error: null,
    }];
    const res = makeRes();
    await handleGetPublicBooking({ query: { id: 'ABC1234' } } as any, res);
    expect(res.statusCode).toBe(200);
    expect(res.payload.booking.transactions[0]).not.toHaveProperty('stripePaymentIntentId');
  });

  it('500s without leaking the database error message', async () => {
    selectQueue = [{ data: null, error: { message: 'relation "bookings" does not exist' } }];
    const res = makeRes();
    await handleGetPublicBooking({ query: { id: 'ABC1234' } } as any, res);
    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res.payload)).not.toContain('relation');
  });
});

// ── Waiver validation ────────────────────────────────────────────────────────

describe('validateWaiver', () => {
  it('accepts a Storage signaturePath', () => {
    // Regression: an earlier draft required a data: URL, which would have 400d
    // every waiver signed since signatures moved to Storage.
    expect(validateWaiver('ABC1234', goodWaiver('ABC1234')).ok).toBe(true);
  });

  it('accepts the legacy inline data URL fallback', () => {
    const r = validateWaiver('ABC1234', {
      firstName: 'Sam', lastName: 'Ali', age: 30, heightConfirmed: true,
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    });
    expect(r.ok).toBe(true);
  });

  it("rejects a signature path belonging to a DIFFERENT booking", () => {
    // The bucket has no read restriction, so an unchecked path would let a
    // caller staple someone else's signature image onto their own waiver.
    const r = validateWaiver('ABC1234', { ...goodWaiver('ABC1234'), signaturePath: 'OTHER99/wv-1-abcd.png' });
    expect(r.ok).toBe(false);
  });

  it('rejects path traversal', () => {
    const r = validateWaiver('ABC1234', { ...goodWaiver('ABC1234'), signaturePath: 'ABC1234/../OTHER99/x.png' });
    expect(r.ok).toBe(false);
  });

  it('overrides client-supplied id, signedAt and status', () => {
    const r: any = validateWaiver('ABC1234', {
      ...goodWaiver('ABC1234'),
      id: 'attacker-chosen', signedAt: '1999-01-01T00:00:00.000Z', status: 'Voided',
    });
    expect(r.ok).toBe(true);
    expect(r.waiver.id).not.toBe('attacker-chosen');
    expect(r.waiver.signedAt).not.toBe('1999-01-01T00:00:00.000Z');
    expect(r.waiver.status).toBe('Signed');
  });

  it("accepts '' age for corporate waivers but rejects nonsense", () => {
    expect(validateWaiver('ABC1234', { ...goodWaiver('ABC1234'), age: '' }).ok).toBe(true);
    expect(validateWaiver('ABC1234', { ...goodWaiver('ABC1234'), age: 999 }).ok).toBe(false);
    expect(validateWaiver('ABC1234', { ...goodWaiver('ABC1234'), age: -1 }).ok).toBe(false);
  });

  it('rejects missing names, missing signature and oversized payloads', () => {
    expect(validateWaiver('ABC1234', { ...goodWaiver('ABC1234'), firstName: '' }).ok).toBe(false);
    expect(validateWaiver('ABC1234', { firstName: 'A', lastName: 'B', age: 5, heightConfirmed: true }).ok).toBe(false);
    expect(validateWaiver('ABC1234', {
      firstName: 'A', lastName: 'B', age: 5, heightConfirmed: true,
      signatureDataUrl: 'data:image/png;base64,' + 'A'.repeat(600_000),
    }).ok).toBe(false);
  });
});

describe('validateAddons', () => {
  it('drops unknown keys, including internal pricing', () => {
    const r: any = validateAddons({ extraRace: 2, extraRacePrice: 9999, sneaky: 1 });
    expect(r.ok).toBe(true);
    expect(r.addons).toEqual({ extraRace: 2 });
  });

  it('rejects out-of-range and non-integer quantities', () => {
    expect(validateAddons({ extraRace: -1 }).ok).toBe(false);
    expect(validateAddons({ extraRace: 5000 }).ok).toBe(false);
    expect(validateAddons({ extraRace: 1.5 }).ok).toBe(false);
  });

  it('rejects non-objects', () => {
    expect(validateAddons(null as any).ok).toBe(false);
    expect(validateAddons([] as any).ok).toBe(false);
  });

  // themedDecoration is declared `string | number` (types.ts, store/types.ts) and
  // ThemeDropdown renders a numeric as "Custom/Legacy", so numerics are a real,
  // chargeable value — several views still seed `themedDecoration: 0`.
  //
  // Dropping one silently is a PRICING bug, not a cosmetic one: the customer
  // re-POSTs a legacy value, the server discards it, and when staff accept,
  // addonsSlice copies pendingAddons wholesale into addons and recomputes
  // finalPrice — where shared.ts prices decoration at `themedDecoration ? 500 : 0`.
  // AED 500 falls off the confirmed booking with nobody notified.
  it('keeps a numeric themedDecoration instead of silently discarding it', () => {
    const r: any = validateAddons({ themedDecoration: 1 });
    expect(r.ok).toBe(true);
    expect(r.addons.themedDecoration).toBe(1);
  });

  it('keeps a zero themedDecoration distinguishable from absent', () => {
    const r: any = validateAddons({ themedDecoration: 0 });
    expect(r.ok).toBe(true);
    expect(r.addons.themedDecoration).toBe(0);
  });

  it('still keeps a normal string theme', () => {
    const r: any = validateAddons({ themedDecoration: 'Jungle' });
    expect(r.addons.themedDecoration).toBe('Jungle');
  });

  // Every counted key 400s when malformed; this one used to fall through with a
  // 200. Rejecting loudly is the consistent behaviour.
  it('rejects an unusable themedDecoration rather than 200-and-discard', () => {
    expect(validateAddons({ themedDecoration: 'x'.repeat(101) }).ok).toBe(false);
    expect(validateAddons({ themedDecoration: {} as any }).ok).toBe(false);
    expect(validateAddons({ themedDecoration: Number.NaN }).ok).toBe(false);
  });

  it('omits themedDecoration entirely when the caller omitted it', () => {
    const r: any = validateAddons({ extraRace: 1 });
    expect('themedDecoration' in r.addons).toBe(false);
  });
});

describe('makeCustomerLogEntry', () => {
  it('attributes the entry to the customer, not a staff member', () => {
    expect(makeCustomerLogEntry('Waiver Added').user).toBe('Customer');
  });
});

// ── Targeted-mutation invariant ──────────────────────────────────────────────
// Each handler must write ONLY the columns its action owns. A full-row write
// from an anonymous browser is exactly the vulnerability this refactor removes,
// so the payload key set is asserted exactly, not loosely.

describe('POST /api/submit-waiver', () => {
  const req = (body: unknown) => ({ body }) as any;

  // The write is an ATOMIC DB-SIDE APPEND, not a read-modify-write.
  //
  // This handler used to SELECT `waivers`, build [...existing, new] in JS, and
  // write the whole array back. A whole party signing at check-in on separate
  // phones is the normal case here, and two simultaneous signers both read
  // length N and both wrote a length N+1 array containing only their own entry
  // — so one guest's SIGNED LIABILITY WAIVER vanished behind a 200 and a
  // success screen. The cap check raced the same way.
  //
  // These tests assert on rpcCalls rather than updateCalls precisely because a
  // regression to `.update()` here is the bug returning.
  it('appends via the atomic RPC rather than a read-modify-write update', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, waivers: [{ id: 'existing' }], activityLog: [] }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE }, error: null },
    ];
    const res = makeRes();
    await handleSubmitWaiver(req({ bookingId: 'ABC1234', waiver: goodWaiver('ABC1234') }), res);

    expect(res.statusCode).toBe(200);
    // No client-side array rebuild anywhere in the write path.
    expect(updateCalls).toHaveLength(0);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].fn).toBe('append_booking_waiver');
  });

  it('hands the RPC the waiver, a Customer-attributed log entry, and the cap', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, waivers: [], activityLog: [] }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE }, error: null },
    ];
    await handleSubmitWaiver(req({ bookingId: 'ABC1234', waiver: goodWaiver('ABC1234') }), makeRes());

    const args = rpcCalls[0].args as any;
    expect(args.p_booking_id).toBe('ABC1234');
    expect(args.p_waiver.firstName).toBeTruthy();
    expect(args.p_log_entry.user).toBe('Customer');
    // The cap must be enforced under the row lock, so it has to be passed down.
    expect(args.p_max_waivers).toBe(MAX_WAIVERS_PER_BOOKING);
  });

  it('400s an invalid waiver without writing', async () => {
    const res = makeRes();
    await handleSubmitWaiver(req({ bookingId: 'ABC1234', waiver: { firstName: '' } }), res);
    expect(res.statusCode).toBe(400);
    expect(updateCalls).toHaveLength(0);
    expect(rpcCalls).toHaveLength(0);
  });

  it('404s a booking outside the recency window without writing', async () => {
    selectQueue = [{ data: { id: 'sep25-50', date: '2025-09-14', waivers: [] }, error: null }];
    const res = makeRes();
    await handleSubmitWaiver(req({ bookingId: 'sep25-50', waiver: goodWaiver('sep25-50') }), res);
    expect(res.statusCode).toBe(404);
    expect(rpcCalls).toHaveLength(0);
  });

  // The cap is now decided by the database under the lock, so the handler must
  // honour that verdict rather than its own earlier read.
  it('409s when the RPC reports the cap was reached under the lock', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, waivers: [], activityLog: [] }, error: null }];
    rpcResult = { data: [{ applied: false, reason: 'limit_reached', waiver_count: MAX_WAIVERS_PER_BOOKING }], error: null };
    const res = makeRes();
    await handleSubmitWaiver(req({ bookingId: 'ABC1234', waiver: goodWaiver('ABC1234') }), res);
    expect(res.statusCode).toBe(409);
  });

  it('404s when the row disappeared between the load and the append', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, waivers: [], activityLog: [] }, error: null }];
    rpcResult = { data: [{ applied: false, reason: 'not_found', waiver_count: 0 }], error: null };
    const res = makeRes();
    await handleSubmitWaiver(req({ bookingId: 'ABC1234', waiver: goodWaiver('ABC1234') }), res);
    expect(res.statusCode).toBe(404);
  });

  it('500s rather than reporting success when the append errors', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, waivers: [], activityLog: [] }, error: null }];
    rpcResult = { data: null, error: { message: 'deadlock detected' } };
    const res = makeRes();
    await handleSubmitWaiver(req({ bookingId: 'ABC1234', waiver: goodWaiver('ABC1234') }), res);
    expect(res.statusCode).toBe(500);
  });
});

describe('POST /api/proposal-response', () => {
  const req = (body: unknown) => ({ body }) as any;

  it('confirms from "proposal sent", touching only status/confirmedDate/activityLog', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'proposal sent', transactions: [], activityLog: [], customer: { email: 'a@b.c' } }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'confirmed' }, error: null },
    ];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'confirm' }), res);

    expect(res.statusCode).toBe(200);
    expect(Object.keys(updateCalls[0]).sort()).toEqual(['activityLog', 'confirmedDate', 'status']);
    expect(updateCalls[0].status).toBe('confirmed');
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  // PINNED DELIBERATELY — this is intended behaviour, not an oversight.
  //
  // Staff sometimes share a booking link before running markProposalSent, so a
  // customer can legitimately confirm while the row is still 'inquiry'. A review
  // flagged this as "confirming a booking that was never priced", which is wrong
  // on the facts: bookingSlice sets totalPrice and status:'inquiry' together at
  // creation, so inquiries ARE priced — what they lack is proposalData, which
  // this handler never reads. inquiry -> confirmed is also already established
  // in billingSlice (deposit auto-confirm) and verify-stripe-session.
  //
  // Narrowing the guard to 'proposal sent' only would silently break that
  // early-share flow, and nothing covered it in either direction. Hence this
  // test: it exists to make a future "tightening" fail loudly.
  it('confirms from "inquiry" — staff share links before marking the proposal sent', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'inquiry', transactions: [], activityLog: [], customer: { email: 'a@b.c' } }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'confirmed' }, error: null },
    ];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'confirm' }), res);

    expect(res.statusCode).toBe(200);
    expect(updateCalls[0].status).toBe('confirmed');
    expect(Object.keys(updateCalls[0]).sort()).toEqual(['activityLog', 'confirmedDate', 'status']);
  });

  it('uses the earliest payment date as confirmedDate', async () => {
    selectQueue = [
      { data: {
          id: 'ABC1234', date: LIVE_DATE, status: 'proposal sent', activityLog: [],
          transactions: [
            { type: 'payment', date: '2026-07-20' },
            { type: 'payment', date: '2026-07-02' },
            { type: 'refund', date: '2026-06-01' },
          ],
        }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE }, error: null },
    ];
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'confirm' }), makeRes());
    expect(updateCalls[0].confirmedDate).toBe('2026-07-02');
  });

  it('is idempotent when already confirmed — no write, no duplicate email', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'confirmed', transactions: [], activityLog: [] }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'confirmed' }, error: null },
    ];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'confirm' }), res);

    expect(res.statusCode).toBe(200);
    expect(updateCalls).toHaveLength(0);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('409s an attempt to decline a confirmed booking', async () => {
    // A link-holder must not be able to cancel an event that has been paid for.
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, status: 'confirmed', transactions: [], activityLog: [] }, error: null }];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'decline', reason: 'nope' }), res);

    expect(res.statusCode).toBe(409);
    expect(updateCalls).toHaveLength(0);
  });

  it('409s a confirm on a cancelled booking', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, status: 'cancelled', transactions: [], activityLog: [] }, error: null }];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'confirm' }), res);
    expect(res.statusCode).toBe(409);
    expect(updateCalls).toHaveLength(0);
  });

  it('declines from "proposal sent" and records the reason', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'proposal sent', transactions: [], activityLog: [] }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'declined' }, error: null },
    ];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'decline', reason: 'Too expensive' }), res);

    expect(res.statusCode).toBe(200);
    expect(updateCalls[0].status).toBe('declined');
    expect(updateCalls[0].declineReason).toBe('Too expensive');
  });

  it('400s an unknown response verb', async () => {
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'refund' }), res);
    expect(res.statusCode).toBe(400);
    expect(updateCalls).toHaveLength(0);
  });

  it('still confirms when the confirmation email throws', async () => {
    sendMail.mockRejectedValueOnce(new Error('SMTP down'));
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'proposal sent', transactions: [], activityLog: [] }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE, status: 'confirmed' }, error: null },
    ];
    const res = makeRes();
    await handleProposalResponse(req({ bookingId: 'ABC1234', response: 'confirm' }), res);
    expect(res.statusCode).toBe(200);
  });
});

describe('invoice email recipient resolution', () => {
  it('resolves the recipient from the booking, ignoring any client-supplied address', async () => {
    // The whole reason this endpoint exists: /api/send-proposal trusts `to`,
    // which is why it can now require staff auth while customers use this.
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, customer: { email: 'real@customer.com' } }, error: null }];
    const r: any = await resolveInvoiceEmailRequest({
      bookingId: 'ABC1234', htmlContent: '<p>hi</p>', to: 'attacker@evil.com',
    });
    expect(r.recipient).toBe('real@customer.com');
    expect(r.error).toBeUndefined();
  });

  it('404s a booking outside the recency window', async () => {
    selectQueue = [{ data: { id: 'sep25-50', date: '2025-09-14', customer: { email: 'a@b.c' } }, error: null }];
    const r: any = await resolveInvoiceEmailRequest({ bookingId: 'sep25-50', htmlContent: '<p>hi</p>' });
    expect(r.status).toBe(404);
  });

  it('409s when the booking has no usable email on file', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, customer: { email: '' } }, error: null }];
    const r: any = await resolveInvoiceEmailRequest({ bookingId: 'ABC1234', htmlContent: '<p>hi</p>' });
    expect(r.status).toBe(409);
  });

  it('rejects a header-injection attempt in the stored address', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, customer: { email: 'a@b.c>\nBcc: x@y.z' } }, error: null }];
    const r: any = await resolveInvoiceEmailRequest({ bookingId: 'ABC1234', htmlContent: '<p>hi</p>' });
    expect(r.status).toBe(409);
  });

  it('rejects bad ids and oversized attachments', async () => {
    expect((await resolveInvoiceEmailRequest({ bookingId: '..' }) as any).status).toBe(400);
    expect((await resolveInvoiceEmailRequest({
      bookingId: 'ABC1234', pdfBase64: 'A'.repeat(9_000_000),
    }) as any).status).toBe(400);
  });
});

// ── The email body is built by the server, never by the caller ────────────────
// This endpoint is unauthenticated and sends from the real company mailbox
// ("Events Team" <EMAIL_USER>), which is SPF/DKIM-aligned. It used to pass
// req.body.htmlContent straight into nodemailer's `html`, unsanitised — so
// anyone holding a booking id could send arbitrary markup to that booking's real
// customer, wearing the company's own sending identity. Recipient pinning
// limited WHO could be reached; it did nothing about WHAT was sent.
//
// The legitimate payload was only ever a fixed six-line template with the
// customer name interpolated, so the server can build it from the booking row
// and stop accepting markup altogether. That removes the primitive rather than
// trying to sanitise it.
describe('server-generated invoice email body', () => {
  const booking = { id: 'abc1234', customer: { name: 'Jane Doe' } };

  it('greets the customer and names the booking', () => {
    const html = buildInvoiceEmailHtml(booking as any);
    expect(html).toContain('Jane Doe');
    expect(html).toContain('ABC1234');
  });

  it('falls back to a neutral greeting when the name is missing', () => {
    expect(buildInvoiceEmailHtml({ id: 'abc1234' } as any)).toContain('Dear Customer');
  });

  // The booking row is customer-supplied data, so it is a stored-XSS vector in
  // its own right even once the caller cannot pass markup.
  it('escapes a name containing markup', () => {
    const html = buildInvoiceEmailHtml({ id: 'abc1234', customer: { name: '<script>alert(1)</script>' } } as any);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('ignores caller-supplied htmlContent entirely', async () => {
    selectQueue = [{ data: { id: 'ABC1234', date: LIVE_DATE, customer: { email: 'a@b.c', name: 'Jane' } }, error: null }];
    const r: any = await resolveInvoiceEmailRequest({
      bookingId: 'ABC1234',
      htmlContent: '<h1>Your account is suspended, click here</h1>',
    });
    expect(r.error).toBeUndefined();
    expect(r.html).toBeTruthy();
    expect(r.html).not.toContain('suspended');
    expect(r.html).toContain('Jane');
  });
});

describe('safeInvoiceFilename', () => {
  // The old sanitiser stripped the charset but not the extension, so
  // `Invoice.pdf.exe` survived — and many mail clients dispatch on extension
  // rather than the declared content type, which is pinned to application/pdf.
  it('forces a .pdf extension', () => {
    expect(safeInvoiceFilename('Invoice.pdf.exe')).toMatch(/\.pdf$/);
    expect(safeInvoiceFilename('statement.html')).toMatch(/\.pdf$/);
    expect(safeInvoiceFilename('report')).toMatch(/\.pdf$/);
  });

  it('keeps a normal invoice filename readable', () => {
    expect(safeInvoiceFilename('Invoice-ABC1234.pdf')).toBe('Invoice-ABC1234.pdf');
  });

  it('strips path traversal and header-injection characters', () => {
    const out = safeInvoiceFilename('../../etc/passwd\r\nBcc: x@y.z');
    expect(out).not.toMatch(/[/\\\r\n]/);
    expect(out).toMatch(/\.pdf$/);
  });

  it('falls back for missing or unusable input', () => {
    expect(safeInvoiceFilename(undefined as any)).toBe('Invoice.pdf');
    expect(safeInvoiceFilename('!!!')).toBe('Invoice.pdf');
  });
});

describe('POST /api/request-addons', () => {
  const req = (body: unknown) => ({ body }) as any;

  it('stages only known add-ons and touches only pendingAddons + activityLog', async () => {
    selectQueue = [
      { data: { id: 'ABC1234', date: LIVE_DATE, activityLog: [] }, error: null },
      { data: { id: 'ABC1234', date: LIVE_DATE }, error: null },
    ];
    const res = makeRes();
    await handleRequestAddons(req({ bookingId: 'ABC1234', pendingAddons: { extraRace: 3, extraRacePrice: 9999 } }), res);

    expect(res.statusCode).toBe(200);
    expect(Object.keys(updateCalls[0]).sort()).toEqual(['activityLog', 'pendingAddons']);
    expect(updateCalls[0].pendingAddons).toEqual({ extraRace: 3 });
  });

  it('400s an out-of-range quantity without writing', async () => {
    const res = makeRes();
    await handleRequestAddons(req({ bookingId: 'ABC1234', pendingAddons: { extraRace: 99999 } }), res);
    expect(res.statusCode).toBe(400);
    expect(updateCalls).toHaveLength(0);
  });

  it('404s a booking outside the recency window', async () => {
    selectQueue = [{ data: { id: 'sep25-50', date: '2025-09-14', activityLog: [] }, error: null }];
    const res = makeRes();
    await handleRequestAddons(req({ bookingId: 'sep25-50', pendingAddons: { extraRace: 1 } }), res);
    expect(res.statusCode).toBe(404);
    expect(updateCalls).toHaveLength(0);
  });
});
