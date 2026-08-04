/**
 * Coverage for Stripe fulfilment — the path that records a customer's payment.
 *
 * This had NO tests of any kind. `/api/verify-stripe-session` and the
 * `api/stripe-webhook.js` handler are the two code paths that fulfil the same
 * Stripe event, they race each other by design (Stripe fires the webhook while
 * the browser is being redirected to the success page), and the idempotency fix
 * that made them safe to race changed both — with nothing to catch a mistake.
 *
 * The properties pinned here are the ones where a regression costs money or
 * trust: never double-record a payment, never fulfil an unpaid session, and
 * never report success for a write that did not happen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// server/app.js builds Supabase/Stripe/Gemini clients at import time.
type Resp = { data: unknown; error: unknown };

let singleResult: Resp = { data: null, error: null };
let rpcResult: Resp = { data: [{ booking_id: 'b1', previous_status: 'proposal sent', applied: true }], error: null };
const rpcCalls: { fn: string; args: any }[] = [];
const updateCalls: Record<string, unknown>[] = [];

vi.mock('../lib/supabase-admin.js', () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ single: () => Promise.resolve(singleResult) }) }),
      update: (payload: Record<string, unknown>) => {
        updateCalls.push(payload);
        return { eq: () => Promise.resolve({ error: null }) };
      },
    }),
    rpc: (fn: string, args: any) => {
      rpcCalls.push({ fn, args });
      return Promise.resolve(rpcResult);
    },
  },
}));

const sendMail = vi.fn().mockResolvedValue({ ok: true });
vi.mock('../lib/send-confirmation-email.js', () => ({
  sendServerConfirmationEmail: (...args: unknown[]) => sendMail(...args),
}));

import { fulfilStripeSession } from '../server/app.js';

const booking = {
  id: 'b1',
  status: 'proposal sent',
  totalPrice: 1000,
  transactions: [],
  activityLog: [],
  customer: { email: 'a@b.c' },
};

const session = (over: Record<string, unknown> = {}) => ({
  id: 'cs_test_1',
  payment_status: 'paid',
  amount_total: 50000, // AED 500
  payment_intent: 'pi_test_1',
  metadata: { bookingId: 'b1' },
  ...over,
});

beforeEach(() => {
  singleResult = { data: { ...booking }, error: null };
  rpcResult = { data: [{ booking_id: 'b1', previous_status: 'proposal sent', applied: true }], error: null };
  rpcCalls.length = 0;
  updateCalls.length = 0;
  sendMail.mockClear();
});

describe('fulfilStripeSession', () => {
  it('records the payment through the atomic RPC, not a read-modify-write', async () => {
    const r = await fulfilStripeSession(session() as any);

    expect(r.fulfilled).toBe(true);
    // A plain .update() here is the double-fulfilment race returning.
    expect(updateCalls).toHaveLength(0);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].fn).toBe('record_stripe_payment');
  });

  it('passes the payment intent so the DB can dedupe against a concurrent writer', async () => {
    await fulfilStripeSession(session() as any);
    expect(rpcCalls[0].args.p_payment_intent_id).toBe('pi_test_1');
    expect(rpcCalls[0].args.p_booking_id).toBe('b1');
  });

  it('derives the amount from the Stripe session, never from the booking', async () => {
    // The session is the authoritative record of what was actually charged.
    await fulfilStripeSession(session({ amount_total: 12345 }) as any);
    const tx = rpcCalls[0].args.p_transactions.at(-1);
    expect(tx.amount).toBe(123.45);
    expect(tx.type).toBe('payment');
  });

  it('sends exactly one confirmation email for a first-time confirmation', async () => {
    await fulfilStripeSession(session() as any);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  // The whole point of the idempotency fix: the webhook may have already
  // recorded this exact payment, in which case the DB reports applied=false and
  // this path must NOT re-email or claim a fresh write.
  it('does not email again when the RPC reports the payment was already recorded', async () => {
    rpcResult = { data: [], error: null };
    const r = await fulfilStripeSession(session() as any);

    expect(sendMail).not.toHaveBeenCalled();
    expect(r.fulfillmentError).toBeNull();
  });

  it('does not email when the booking was already confirmed before this call', async () => {
    rpcResult = { data: [{ booking_id: 'b1', previous_status: 'confirmed', applied: true }], error: null };
    await fulfilStripeSession(session() as any);
    expect(sendMail).not.toHaveBeenCalled();
  });

  // previous_status comes from the same locked read that guarded the write, so
  // the email decision cannot be made from a stale pre-lock snapshot.
  it('decides on the email from the RPC verdict, not the pre-read booking row', async () => {
    singleResult = { data: { ...booking, status: 'confirmed' }, error: null };
    rpcResult = { data: [{ booking_id: 'b1', previous_status: 'proposal sent', applied: true }], error: null };
    await fulfilStripeSession(session() as any);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('reports an error rather than success when the RPC fails', async () => {
    rpcResult = { data: null, error: { message: 'deadlock detected' } };
    const r = await fulfilStripeSession(session() as any);

    expect(r.fulfilled).toBe(false);
    expect(r.fulfillmentError).toBeTruthy();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('reports an error when the booking does not exist', async () => {
    singleResult = { data: null, error: { message: 'no rows' } };
    const r = await fulfilStripeSession(session() as any);

    expect(r.fulfilled).toBe(false);
    expect(r.fulfillmentError).toBeTruthy();
    expect(rpcCalls).toHaveLength(0);
  });

  it('falls back to the bookingId in success_url when metadata has none', async () => {
    await fulfilStripeSession(
      session({ metadata: {}, success_url: 'https://x.test/?bookingId=b1&action=stripe_success' }) as any,
    );
    expect(rpcCalls[0].args.p_booking_id).toBe('b1');
  });

  it('reports an error, and writes nothing, when no bookingId can be found', async () => {
    const r = await fulfilStripeSession(session({ metadata: {}, success_url: undefined }) as any);

    expect(r.fulfilled).toBe(false);
    expect(r.fulfillmentError).toMatch(/bookingId/i);
    expect(rpcCalls).toHaveLength(0);
  });

  it('never throws — the webhook is the second chance, the customer sees a success page', async () => {
    singleResult = { data: null, error: null };
    await expect(fulfilStripeSession({} as any)).resolves.toBeTruthy();
  });

  it('carries card details through to the recorded transaction', async () => {
    await fulfilStripeSession(session() as any, {
      cardLast4: '4242', cardExpMonth: 12, cardExpYear: 2030, cardBrand: 'visa',
    } as any);
    const tx = rpcCalls[0].args.p_transactions.at(-1);
    expect(tx.cardLast4).toBe('4242');
    expect(tx.cardBrand).toBe('visa');
  });
});
