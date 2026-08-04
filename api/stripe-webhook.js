import Stripe from 'stripe';
import { supabaseAdmin as adminDb } from '../lib/supabase-admin.js';
import { sendServerConfirmationEmail } from '../lib/send-confirmation-email.js';

// Disable Vercel's automatic body parsing so we get the raw bytes
// needed for Stripe signature verification
export const config = {
  api: {
    bodyParser: false,
  },
};

export const maxDuration = 30;

const stripeKey = process.env.STRIPE_SECRET_KEY;
let stripe = null;
if (stripeKey) {
  stripe = new Stripe(stripeKey, {
    apiVersion: '2024-06-20',
    maxNetworkRetries: 3,
    httpClient: Stripe.createFetchHttpClient(),
  });
}

// Read the raw body from the request stream
function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Bookings store dates as local `YYYY-MM-DD` strings, not ISO or epochs. */
export function toPaymentDateStr(msSinceEpoch = Date.now()) {
  const d = new Date(msSinceEpoch);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Recompute `deposit` / `remainingPayment` from a transaction list.
 *
 * Mirrors store/slices/billingSlice.ts so the webhook and the UI never disagree
 * about what a booking owes.  Note `deposit` is gross payments, NOT net of
 * refunds — refunds are reflected in `remainingPayment` instead.  That is the
 * app's existing convention; don't "fix" it here alone.
 */
export function recomputeBillingTotals(transactions, booking) {
  let discounts = 0, payments = 0, refunds = 0;
  for (const tx of transactions || []) {
    const amount = Number(tx?.amount) || 0;
    if (tx?.type === 'discount') discounts += amount;
    if (tx?.type === 'payment') payments += amount;
    if (tx?.type === 'refund') refunds += amount;
  }
  const basePrice = (booking?.proposalData && booking.proposalData.finalPrice)
    ? booking.proposalData.finalPrice
    : (booking?.totalPrice || 0);
  const adjustedTotal = Math.max(0, basePrice - discounts);
  const remainingPayment = Math.max(0, adjustedTotal - (payments - refunds));
  return { deposit: payments, remainingPayment, discounts, payments, refunds };
}

/**
 * Build refund transactions to append for a `charge.refunded` event.
 *
 * Idempotent on `stripeRefundId`: Stripe retries webhooks, and a partially
 * refunded charge fires `charge.refunded` again for every subsequent refund
 * while still listing the earlier ones. Without this dedup a retry would
 * double-count and show the customer as owing less than they do.
 *
 * Exported for tests — the surrounding handler needs live Stripe + Supabase.
 */
export function buildRefundTransactions(refunds, existingTransactions, paymentIntentId, now = Date.now()) {
  const seen = new Set(
    (existingTransactions || [])
      .filter((tx) => tx?.type === 'refund' && tx?.stripeRefundId)
      .map((tx) => tx.stripeRefundId),
  );
  const out = [];
  for (const refund of refunds || []) {
    if (!refund?.id || refund.status !== 'succeeded') continue;
    if (seen.has(refund.id)) continue;
    seen.add(refund.id);
    out.push({
      id: `tx-${now}-${Math.random().toString(36).substr(2, 9)}`,
      type: 'refund',
      amount: (Number(refund.amount) || 0) / 100,
      method: 'Payment Link',
      note: `Stripe Refund (${refund.id})`,
      date: toPaymentDateStr((Number(refund.created) || 0) * 1000),
      stripePaymentIntentId: paymentIntentId || '',
      stripeRefundId: refund.id,
    });
  }
  return out;
}

export default async function handler(req, res) {
  console.log('[stripe-webhook] ====== WEBHOOK HIT ======');
  console.log('[stripe-webhook] Method:', req.method);
  console.log('[stripe-webhook] Has stripe-signature:', !!req.headers['stripe-signature']);
  console.log('[stripe-webhook] Has STRIPE_WEBHOOK_SECRET:', !!process.env.STRIPE_WEBHOOK_SECRET);
  console.log('[stripe-webhook] Has STRIPE_SECRET_KEY:', !!process.env.STRIPE_SECRET_KEY);
  console.log('[stripe-webhook] stripe initialized:', !!stripe);
  console.log('[stripe-webhook] adminDb initialized:', !!adminDb);
  console.log('[stripe-webhook] req.body type:', typeof req.body);
  console.log('[stripe-webhook] req.body is Buffer:', Buffer.isBuffer(req.body));

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end('Method Not Allowed');
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  let event;

  try {
    // Try to read raw body from stream first
    let rawBody = await getRawBody(req);
    console.log('[stripe-webhook] Raw body from stream length:', rawBody.length);

    // If stream was empty (Vercel already consumed it), fall back to req.body
    if (rawBody.length === 0 && req.body) {
      console.log('[stripe-webhook] Stream was empty, falling back to req.body');
      if (Buffer.isBuffer(req.body)) {
        rawBody = req.body;
      } else if (typeof req.body === 'string') {
        rawBody = Buffer.from(req.body);
      } else {
        // Body is already parsed as object — reconstruct for signature check
        rawBody = Buffer.from(JSON.stringify(req.body));
      }
      console.log('[stripe-webhook] Reconstructed rawBody length:', rawBody.length);
    }

    if (webhookSecret && stripe) {
      const sig = req.headers['stripe-signature'];
      console.log('[stripe-webhook] Attempting signature verification...');
      try {
        event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
        console.log('[stripe-webhook] Signature verification PASSED');
      } catch (sigErr) {
        console.warn('[stripe-webhook] Signature verification FAILED:', sigErr.message);
        console.log('[stripe-webhook] Falling back to direct event retrieval from Stripe API...');
        
        const bodyStr = rawBody.length > 0 ? rawBody.toString() : null;
        let parsedId;
        if (bodyStr) {
          parsedId = JSON.parse(bodyStr).id;
        } else if (req.body && typeof req.body === 'object') {
          parsedId = req.body.id;
        }
        
        if (!parsedId) {
          throw new Error('Could not extract event ID for fallback verification');
        }
        
        event = await stripe.events.retrieve(parsedId);
        console.log('[stripe-webhook] Event retrieved directly from Stripe successfully.');
      }
    } else {
      console.warn('[stripe-webhook] Skipping signature verification (secret:', !!webhookSecret, 'stripe:', !!stripe, ')');
      const bodyStr = rawBody.length > 0 ? rawBody.toString() : null;
      if (bodyStr) {
        event = JSON.parse(bodyStr);
      } else if (req.body && typeof req.body === 'object') {
        event = req.body;
      } else {
        throw new Error('No body available to parse');
      }
    }
  } catch (err) {
    console.error('[stripe-webhook] Event parsing/verification FAILED:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  console.log('[stripe-webhook] Event type:', event.type);
  console.log('[stripe-webhook] Event ID:', event.id);

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const bookingId = session.metadata?.bookingId;
    const paymentIntentId = session.payment_intent;
    const amount = session.amount_total / 100;

    console.log('[stripe-webhook] checkout.session.completed:');
    console.log('[stripe-webhook]   bookingId:', bookingId);
    console.log('[stripe-webhook]   amount:', amount);
    console.log('[stripe-webhook]   paymentIntentId:', paymentIntentId);
    console.log('[stripe-webhook]   metadata:', JSON.stringify(session.metadata));

    if (!bookingId) {
      console.error('[stripe-webhook] No bookingId in session metadata — CANNOT FULFILL');
      return res.json({ received: true, warning: 'no bookingId' });
    }

    if (!adminDb) {
      console.error('[stripe-webhook] adminDb not available — CANNOT FULFILL');
      return res.status(500).json({ received: true, error: 'adminDb unavailable' });
    }

    try {
      const { data: snapData, error: fetchError } = await adminDb.from('bookings').select('*').eq('id', bookingId).single();

      if (fetchError || !snapData) {
        console.error(`[stripe-webhook] Booking ${bookingId} NOT FOUND in Supabase`, fetchError);
        return res.json({ received: true, warning: 'booking not found' });
      }

      const b = snapData;
      const existingTxs = b.transactions || [];
      console.log('[stripe-webhook] Booking found. Current status:', b.status, 'existing transactions:', existingTxs.length);

      // This is a candidate read, not the authoritative dedup check: the browser's
      // /api/verify-stripe-session redirect fires for the same Stripe event around
      // the same time, and can win the race to record it first. The real guard is
      // record_stripe_payment()'s atomic row-locked check below — this early exit
      // is purely an optimization to skip the Stripe API card-detail lookup when
      // we can already tell (from a stale read) that we're almost certainly too late.
      if (paymentIntentId && existingTxs.some(tx => tx.stripePaymentIntentId === paymentIntentId)) {
        console.log(`[stripe-webhook] PI ${paymentIntentId} already recorded (stale read), skipping`);
        return res.json({ received: true, deduplicated: true });
      }

      // Retrieve card details
      let cardLast4 = null, cardExpMonth = null, cardExpYear = null, cardBrand = null;
      try {
        if (paymentIntentId && stripe) {
          const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['payment_method'] });
          if (pi.payment_method && typeof pi.payment_method === 'object' && pi.payment_method.card) {
            cardLast4 = pi.payment_method.card.last4;
            cardExpMonth = pi.payment_method.card.exp_month;
            cardExpYear = pi.payment_method.card.exp_year;
            cardBrand = pi.payment_method.card.brand;
          }
        }
      } catch (cardErr) {
        console.error('[stripe-webhook] Card detail retrieval error:', cardErr.message);
      }

      const paymentDate = toPaymentDateStr();

      const newTx = {
        id: `tx-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        type: 'payment',
        amount,
        method: 'Payment Link',
        note: 'Stripe Checkout Payment',
        date: paymentDate,
        stripePaymentIntentId: paymentIntentId || '',
        ...(cardLast4 && { cardLast4 }),
        ...(cardExpMonth && { cardExpMonth }),
        ...(cardExpYear && { cardExpYear }),
        ...(cardBrand && { cardBrand }),
      };

      const nextTxs = [...existingTxs, newTx];
      const { deposit, remainingPayment } = recomputeBillingTotals(nextTxs, b);

      const newLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        date: new Date().toISOString(),
        user: 'System',
        action: 'Booking Confirmed',
        details: `Stripe payment: AED ${amount}`
      };

      // record_stripe_payment() re-checks the dedup condition itself, inside a row
      // lock, against whatever is ACTUALLY committed at that instant — not this
      // handler's possibly-stale earlier read. If /api/verify-stripe-session (or a
      // retried webhook delivery) already recorded this exact payment_intent, this
      // returns zero rows rather than overwriting that write. See the migration
      // (20260803000001_stripe_fulfilment_idempotency.sql) for why a plain
      // check-then-update here can't do this safely.
      console.log('[stripe-webhook] Calling record_stripe_payment:', JSON.stringify({ bookingId, deposit, remainingPayment }));
      const { data: rpcRows, error: rpcError } = await adminDb.rpc('record_stripe_payment', {
        p_booking_id: bookingId,
        p_payment_intent_id: paymentIntentId || null,
        p_transactions: nextTxs,
        p_deposit: deposit,
        p_remaining_payment: remainingPayment,
        p_confirmed_date: paymentDate,
        p_activity_log: [...(b.activityLog || []), newLog],
      });
      if (rpcError) throw rpcError;

      const applied = rpcRows?.[0]?.applied === true;
      if (!applied) {
        console.log(`[stripe-webhook] PI ${paymentIntentId} already recorded (lock-verified), skipping`);
        return res.json({ received: true, deduplicated: true });
      }

      console.log(`[stripe-webhook] ✅ SUCCESS — Payment recorded for booking ${bookingId}: AED ${amount}`);

      // Send confirmation email with client dashboard link. previous_status comes
      // from the SAME locked read that guarded the write above, not a stale
      // pre-lock snapshot, so this can't fire twice for one payment.
      const previousStatus = rpcRows[0].previous_status;
      if (previousStatus !== 'confirmed') {
        console.log(`[stripe-webhook] Booking was '${previousStatus}' — sending confirmation email...`);
        try {
          const emailResult = await sendServerConfirmationEmail(b);
          console.log(`[stripe-webhook] Email result:`, JSON.stringify(emailResult));
        } catch (emailErr) {
          // Non-fatal: don't fail the webhook if email fails
          console.error(`[stripe-webhook] ❌ Email send failed (non-fatal):`, emailErr.message);
        }
      } else {
        console.log(`[stripe-webhook] Booking already confirmed — skipping confirmation email`);
      }

      return res.json({ received: true, fulfilled: true });
    } catch (err) {
      console.error('[stripe-webhook] ❌ Fulfillment error:', err.message || err);
      return res.status(500).json({ received: true, error: err.message });
    }
  } else if (event.type === 'charge.refunded') {
    // Syncs refunds issued directly in the Stripe dashboard back into the
    // booking. Without this, staff refunding a customer in Stripe leaves the
    // booking still showing the full amount as paid.
    const charge = event.data.object;
    const paymentIntentId = charge.payment_intent;

    console.log('[stripe-webhook] charge.refunded:');
    console.log('[stripe-webhook]   chargeId:', charge.id);
    console.log('[stripe-webhook]   paymentIntentId:', paymentIntentId);
    console.log('[stripe-webhook]   amount_refunded:', (charge.amount_refunded || 0) / 100);

    if (!adminDb) {
      console.error('[stripe-webhook] adminDb not available — CANNOT FULFILL REFUND');
      return res.status(500).json({ received: true, error: 'adminDb unavailable' });
    }

    try {
      // `charge.refunds` is NOT expanded by default on recent Stripe API
      // versions, so relying on it alone makes this handler silently no-op.
      // Fall back to listing refunds for the charge.
      let refunds = charge.refunds?.data;
      if (!Array.isArray(refunds) || refunds.length === 0) {
        if (!stripe) {
          console.error('[stripe-webhook] No expanded refunds and no Stripe client — cannot resolve refunds');
          return res.status(500).json({ received: true, error: 'cannot resolve refunds' });
        }
        console.log('[stripe-webhook] refunds not expanded on charge — listing from Stripe');
        const listed = await stripe.refunds.list({ charge: charge.id, limit: 100 });
        refunds = listed.data || [];
      }
      console.log('[stripe-webhook]   refunds resolved:', refunds.length);

      // Locate the booking. Metadata first (cheap); fall back to matching the
      // payment intent inside the transactions JSON. That fallback is a plain
      // Postgres query here — it was avoided in the original Firestore version
      // only because there it meant reading the entire collection.
      let bookingId = null;
      if (stripe && paymentIntentId) {
        try {
          const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
          bookingId = pi?.metadata?.bookingId || null;
          if (!bookingId) {
            const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 });
            bookingId = sessions.data?.[0]?.metadata?.bookingId || null;
          }
        } catch (stripeErr) {
          console.error('[stripe-webhook] Could not resolve bookingId from Stripe:', stripeErr.message);
        }
      }

      let booking = null;
      if (bookingId) {
        const { data, error } = await adminDb.from('bookings').select('*').eq('id', bookingId).single();
        if (error || !data) console.warn(`[stripe-webhook] bookingId ${bookingId} from metadata not found in Supabase`);
        else booking = data;
      }

      if (!booking && paymentIntentId) {
        console.log('[stripe-webhook] Falling back to transaction lookup by payment intent');
        // The filter value MUST be pre-stringified JSON. supabase-js turns a
        // raw array into a Postgres array literal, which a jsonb column rejects
        // with "invalid input syntax for type json" — verified against the live
        // DB, so this is not a style preference.
        const { data, error } = await adminDb
          .from('bookings')
          .select('*')
          .contains('transactions', JSON.stringify([{ stripePaymentIntentId: paymentIntentId }]))
          .limit(1);
        if (error) console.error('[stripe-webhook] Transaction lookup failed:', error.message);
        else if (data?.length) { booking = data[0]; bookingId = booking.id; }
      }

      if (!booking) {
        console.error(`[stripe-webhook] No booking found for charge ${charge.id} / PI ${paymentIntentId}`);
        return res.json({ received: true, warning: 'booking not found for refund' });
      }

      const existingTxs = booking.transactions || [];
      const newTxs = buildRefundTransactions(refunds, existingTxs, paymentIntentId);

      if (newTxs.length === 0) {
        console.log('[stripe-webhook] Refund(s) already recorded or none succeeded — nothing to do');
        return res.json({ received: true, deduplicated: true });
      }

      const nextTxs = [...existingTxs, ...newTxs];
      const { deposit, remainingPayment } = recomputeBillingTotals(nextTxs, booking);
      const refundedTotal = newTxs.reduce((sum, tx) => sum + tx.amount, 0);

      const newLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        date: new Date().toISOString(),
        user: 'System',
        action: 'Refund Recorded',
        details: `Stripe refund: AED ${refundedTotal}`
      };

      // Deliberately does NOT change `status`. A refund can be partial, a
      // goodwill gesture, or precede a rebooking — cancelling the booking
      // automatically would be wrong in all three cases. Staff cancel manually.
      const { error: updateError } = await adminDb
        .from('bookings')
        .update({
          transactions: nextTxs,
          deposit,
          remainingPayment,
          activityLog: [...(booking.activityLog || []), newLog],
        })
        .eq('id', booking.id);
      if (updateError) throw updateError;

      console.log(`[stripe-webhook] ✅ SUCCESS — ${newTxs.length} refund(s) totalling AED ${refundedTotal} recorded for booking ${booking.id}`);
      return res.json({ received: true, fulfilled: true, refundsRecorded: newTxs.length });
    } catch (err) {
      console.error('[stripe-webhook] ❌ Refund fulfillment error:', err.message || err);
      return res.status(500).json({ received: true, error: err.message });
    }
  } else {
    console.log('[stripe-webhook] Unhandled event type:', event.type, '— acknowledging without processing');
    return res.json({ received: true });
  }
}
