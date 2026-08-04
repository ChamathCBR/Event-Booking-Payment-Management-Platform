import { describe, it, expect, vi } from 'vitest';

// The webhook module initialises Supabase + email clients at import time.
vi.mock('../lib/supabase-admin.js', () => ({ supabaseAdmin: null }));
vi.mock('../lib/send-confirmation-email.js', () => ({
  sendServerConfirmationEmail: vi.fn().mockResolvedValue({ ok: true }),
}));

import {
  buildRefundTransactions,
  recomputeBillingTotals,
  toPaymentDateStr,
} from '../api/stripe-webhook.js';

const succeededRefund = (id: string, amountCents: number, createdMs: number) => ({
  id,
  status: 'succeeded',
  amount: amountCents,
  created: Math.floor(createdMs / 1000),
});

describe('toPaymentDateStr', () => {
  it('formats as local YYYY-MM-DD', () => {
    expect(toPaymentDateStr(new Date(2026, 2, 15, 12, 0, 0).getTime())).toBe('2026-03-15');
  });

  it('zero-pads single-digit months and days', () => {
    expect(toPaymentDateStr(new Date(2026, 0, 5, 12, 0, 0).getTime())).toBe('2026-01-05');
  });
});

describe('buildRefundTransactions', () => {
  const PI = 'pi_123';

  it('builds a refund transaction from a succeeded refund', () => {
    const [tx] = buildRefundTransactions(
      [succeededRefund('re_1', 25000, new Date(2026, 2, 15, 12, 0, 0).getTime())],
      [],
      PI,
    );
    expect(tx.type).toBe('refund');
    expect(tx.stripeRefundId).toBe('re_1');
    expect(tx.stripePaymentIntentId).toBe(PI);
    expect(tx.method).toBe('Payment Link');
  });

  it('converts the amount from cents/fils to major units', () => {
    const [tx] = buildRefundTransactions([succeededRefund('re_1', 25000, Date.now())], [], PI);
    expect(tx.amount).toBe(250);
  });

  it("dates the transaction from the refund's own created time, not today", () => {
    const created = new Date(2026, 2, 15, 12, 0, 0).getTime();
    const [tx] = buildRefundTransactions([succeededRefund('re_1', 100, created)], [], PI);
    expect(tx.date).toBe('2026-03-15');
  });

  it('skips refunds that have not succeeded', () => {
    const refunds = [
      { id: 're_pending', status: 'pending', amount: 500, created: 1 },
      { id: 're_failed', status: 'failed', amount: 500, created: 1 },
      { id: 're_cancelled', status: 'canceled', amount: 500, created: 1 },
    ];
    expect(buildRefundTransactions(refunds, [], PI)).toHaveLength(0);
  });

  // Idempotency is the property that protects the customer's balance:
  // Stripe retries webhooks, and a second partial refund re-sends the first.
  it('skips a refund already recorded on the booking', () => {
    const existing = [
      { id: 'tx-1', type: 'refund', amount: 250, stripeRefundId: 're_1', stripePaymentIntentId: PI },
    ];
    expect(buildRefundTransactions([succeededRefund('re_1', 25000, Date.now())], existing, PI)).toHaveLength(0);
  });

  it('records a NEW refund on a charge that already has one (partial refunds)', () => {
    const existing = [
      { id: 'tx-1', type: 'refund', amount: 100, stripeRefundId: 're_1', stripePaymentIntentId: PI },
    ];
    const result = buildRefundTransactions(
      [succeededRefund('re_1', 10000, Date.now()), succeededRefund('re_2', 5000, Date.now())],
      existing,
      PI,
    );
    expect(result).toHaveLength(1);
    expect(result[0].stripeRefundId).toBe('re_2');
  });

  it('dedups repeated refunds within a single payload', () => {
    const dup = succeededRefund('re_1', 10000, Date.now());
    expect(buildRefundTransactions([dup, dup], [], PI)).toHaveLength(1);
  });

  it('is not confused by a payment transaction sharing the payment intent', () => {
    const existing = [
      { id: 'tx-1', type: 'payment', amount: 500, stripePaymentIntentId: PI },
    ];
    expect(buildRefundTransactions([succeededRefund('re_1', 10000, Date.now())], existing, PI)).toHaveLength(1);
  });

  it('handles empty, null and undefined refund lists', () => {
    expect(buildRefundTransactions([], [], PI)).toEqual([]);
    expect(buildRefundTransactions(null, [], PI)).toEqual([]);
    expect(buildRefundTransactions(undefined, null, PI)).toEqual([]);
  });

  it('generates unique transaction ids', () => {
    const result = buildRefundTransactions(
      [succeededRefund('re_1', 100, Date.now()), succeededRefund('re_2', 100, Date.now())],
      [],
      PI,
    );
    expect(new Set(result.map((t) => t.id)).size).toBe(2);
  });
});

describe('recomputeBillingTotals', () => {
  const booking = { totalPrice: 1000 };

  it('reports deposit as GROSS payments, not net of refunds', () => {
    const { deposit } = recomputeBillingTotals(
      [
        { type: 'payment', amount: 500 },
        { type: 'refund', amount: 200 },
      ],
      booking,
    );
    // Matches store/slices/billingSlice.ts — refunds show up in remainingPayment.
    expect(deposit).toBe(500);
  });

  it('adds a refund back onto the outstanding balance', () => {
    const before = recomputeBillingTotals([{ type: 'payment', amount: 500 }], booking);
    const after = recomputeBillingTotals(
      [
        { type: 'payment', amount: 500 },
        { type: 'refund', amount: 200 },
      ],
      booking,
    );
    expect(before.remainingPayment).toBe(500);
    expect(after.remainingPayment).toBe(700);
  });

  it('subtracts discounts from the base price', () => {
    const { remainingPayment } = recomputeBillingTotals(
      [
        { type: 'discount', amount: 100 },
        { type: 'payment', amount: 400 },
      ],
      booking,
    );
    expect(remainingPayment).toBe(500);
  });

  it('prefers proposalData.finalPrice over totalPrice', () => {
    const { remainingPayment } = recomputeBillingTotals(
      [{ type: 'payment', amount: 100 }],
      { totalPrice: 1000, proposalData: { finalPrice: 600 } },
    );
    expect(remainingPayment).toBe(500);
  });

  it('never reports a negative balance when overpaid', () => {
    const { remainingPayment } = recomputeBillingTotals([{ type: 'payment', amount: 5000 }], booking);
    expect(remainingPayment).toBe(0);
  });

  it('caps the refund effect at the adjusted total', () => {
    const { remainingPayment } = recomputeBillingTotals(
      [
        { type: 'payment', amount: 100 },
        { type: 'refund', amount: 100 },
      ],
      booking,
    );
    expect(remainingPayment).toBe(1000);
  });

  it('tolerates missing/odd amounts and an absent booking price', () => {
    const { deposit, remainingPayment } = recomputeBillingTotals(
      [{ type: 'payment' }, { type: 'payment', amount: '250' }, null],
      {},
    );
    expect(deposit).toBe(250);
    expect(remainingPayment).toBe(0);
  });

  it('returns zeroes for an empty transaction list', () => {
    expect(recomputeBillingTotals([], booking)).toMatchObject({ deposit: 0, remainingPayment: 1000 });
  });
});
