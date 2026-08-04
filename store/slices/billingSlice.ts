import { Slice, BillingSlice } from '../types';
import { appendLog, getLocalDateString, _lastSyncedToBackend, _outboundDedup, _pendingOutboundIds, stableStringify, isPublicRoute } from '../shared';
import { supabase } from '../../lib/supabase';
import { authFetch } from '../../lib/authFetch';
import { sendConfirmationEmail } from '../../services/email';

/**
 * Write billing-specific fields directly to Supabase, bypassing the general outbound sync.
 * This prevents the race condition where setDoc (full overwrite) could erase transactions
 * added by the Stripe webhook or another browser tab.
 * Includes automatic retry (3 attempts) for transient network errors.
 */
const isTransientError = (error: any): boolean => {
  if (!error) return false;
  const msg = (error.message || error.toString() || '').toLowerCase();
  return msg.includes('failed to fetch') ||
         msg.includes('network') ||
         msg.includes('timeout') ||
         msg.includes('econnrefused') ||
         msg.includes('econnreset') ||
         msg.includes('load failed') ||
         msg.includes('aborted');
};

async function syncBillingToSupabase(bookingId: string, updatedBooking: any) {
  // Reachable anonymously via the Stripe return page, which is a public route.
  // A customer's browser must never write transactions/deposit/status directly —
  // that is the server's job (the webhook and /api/verify-stripe-session both
  // record the exact Stripe amount). PR3 removes the client-side fulfilment path
  // entirely; until then this guard stops the write.
  if (isPublicRoute()) {
    console.warn('[Billing] Skipped direct Supabase write on a public route');
    return;
  }

  const billingFields: Record<string, any> = {
    transactions: updatedBooking.transactions || [],
    deposit: updatedBooking.deposit ?? 0,
    remainingPayment: updatedBooking.remainingPayment ?? 0,
    status: updatedBooking.status,
    activityLog: updatedBooking.activityLog || [],
  };
  if (updatedBooking.confirmedDate) {
    billingFields.confirmedDate = updatedBooking.confirmedDate;
  }

  // Clean undefined values (Supabase accepts null but JSON parse/stringify drops undefined)
  const cleanPayload = JSON.parse(JSON.stringify(billingFields));

  // Block the general outbound sync while this direct write is in flight.
  // Without this, both the billing .update() and the general .upsert() race,
  // potentially reverting each other's changes.
  _pendingOutboundIds.add(bookingId);

  // Update _lastSyncedToBackend so the inbound pipeline skips the echo.
  // Do NOT update _outboundDedup — the general outbound sync should still
  // fire after we release the pending lock so it can write non-billing fields.
  const fullClean = JSON.parse(JSON.stringify(updatedBooking));
  const stringified = stableStringify(fullClean);
  _lastSyncedToBackend.set(bookingId, stringified);

  const MAX_RETRIES = 3;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const { error } = await supabase.from('bookings').update(cleanPayload).eq('id', bookingId);
      if (error) {
        if (isTransientError(error) && attempt < MAX_RETRIES) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
          console.warn(`[Supabase] Billing sync transient error (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`, error.message);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        console.error('[Supabase] Direct billing sync error:', error);
      } else {
        console.log(`[Supabase] Direct billing sync for ${bookingId}`);
      }
      break;
    } catch (err: any) {
      if (isTransientError(err) && attempt < MAX_RETRIES) {
        const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        console.warn(`[Supabase] Billing sync network error (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`, err.message);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      console.error('[Supabase] Direct billing sync error:', err);
      break;
    }
  }

  // Release the lock. The general outbound sync will fire on the next
  // state change and do a full upsert, picking up any non-billing edits.
  _pendingOutboundIds.delete(bookingId);
  // Refresh outbound dedup so the general sync sees the billing-updated state.
  _outboundDedup.set(bookingId, stringified);
}

export const createBillingSlice: Slice<BillingSlice> = (set, get) => ({
  updateBookingBilling: (id, deposit, paymentMethod) => {
    // Read booking BEFORE update to detect auto-confirm transition
    const bookingBeforeUpdate = get().bookings.find(b => b.id === id);
    const willAutoConfirm = bookingBeforeUpdate && deposit > 0 && (bookingBeforeUpdate.status === 'inquiry' || bookingBeforeUpdate.status === 'proposal sent');

    // Pre-register the pending lock BEFORE the state update so the outbound
    // subscriber's merge guard sees it synchronously and skips the merge.
    _pendingOutboundIds.add(id);

    set((state) => {
      const booking = state.bookings.find(b => b.id === id);
      if (!booking) return {};
      const remaining = Math.max(0, booking.totalPrice - deposit);
      const paymentDate = getLocalDateString();
      const shouldConfirm = deposit > 0 && (booking.status === 'inquiry' || booking.status === 'proposal sent');
      const updatedStatus = shouldConfirm ? 'confirmed' : booking.status;
      const updatedBooking = appendLog({ 
          ...booking, 
          status: updatedStatus as any,
          deposit, 
          paymentMethod, 
          remainingPayment: remaining, 
          paymentDate,
          ...(shouldConfirm ? { confirmedDate: paymentDate } : {})
      }, shouldConfirm ? 'Booking Confirmed' : 'Billing Updated', `Deposit: AED ${deposit}, Method: ${paymentMethod}${shouldConfirm ? ' - Auto Confirmed' : ''}`);

      // Direct Supabase write for billing data
      syncBillingToSupabase(id, updatedBooking);

      return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
    });

    // Fire-and-forget: send confirmation email if this billing action auto-confirmed the booking
    if (willAutoConfirm && bookingBeforeUpdate?.customer?.email) {
      console.log('[updateBookingBilling] Auto-confirmed — sending confirmation email to:', bookingBeforeUpdate.customer.email);
      sendConfirmationEmail(bookingBeforeUpdate)
        .then(confirmationHtml => {
          return authFetch('/api/send-proposal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: bookingBeforeUpdate.customer.email,
              subject: 'Booking Confirmed',
              htmlContent: confirmationHtml,
            }),
          });
        })
        .then(res => {
          if (res.ok) {
            console.log('[updateBookingBilling] ✅ Confirmation email sent successfully');
          } else {
            console.error('[updateBookingBilling] ❌ Email API returned:', res.status);
          }
        })
        .catch(err => console.error('[updateBookingBilling] ❌ Email send error:', err));
    }
  },
  addTransaction: (id, transaction) => {
    // Read booking BEFORE update to detect auto-confirm transition
    const bookingBeforeUpdate = get().bookings.find(b => b.id === id);
    const willAutoConfirm = bookingBeforeUpdate && transaction.type === 'payment' && (bookingBeforeUpdate.status === 'inquiry' || bookingBeforeUpdate.status === 'proposal sent');

    // Pre-register the pending lock BEFORE the state update so the outbound
    // subscriber's merge guard sees it synchronously and skips the merge.
    _pendingOutboundIds.add(id);

    set((state) => {
      const booking = state.bookings.find(b => b.id === id);
      if (!booking) return state;
      const currentTxs = booking.transactions || [];
      const stripeId = (transaction as any).stripePaymentIntentId;
      if (stripeId && currentTxs.some(tx => tx.stripePaymentIntentId === stripeId)) return state;
      const txDate = transaction.date || getLocalDateString();
      const newTx = { ...transaction, id: `tx-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`, date: txDate };
      const nextTxs = [...currentTxs, newTx];
      let d = 0, p = 0, r = 0;
      nextTxs.forEach(tx => { if (tx.type === 'discount') d += tx.amount; if (tx.type === 'payment') p += tx.amount; if (tx.type === 'refund') r += tx.amount; });
      const basePrice = booking.proposalData?.finalPrice || booking.totalPrice || 0;
      const adjustedTotal = Math.max(0, basePrice - d);
      const netPayments = p - r;
      const remaining = Math.max(0, adjustedTotal - netPayments);
      const shouldConfirm = transaction.type === 'payment' && (booking.status === 'inquiry' || booking.status === 'proposal sent');
      const updatedStatus = shouldConfirm ? 'confirmed' : booking.status;
      const paymentDates = nextTxs.filter(tx => tx.type === 'payment' && tx.date).map(tx => tx.date.substring(0, 10)).sort();
      const earliestPaymentDate = paymentDates.length > 0 ? paymentDates[0] : null;
      let newConfirmedDate = booking.confirmedDate;
      if (updatedStatus === 'confirmed') {
        if (earliestPaymentDate) { newConfirmedDate = earliestPaymentDate; } else if (shouldConfirm) { newConfirmedDate = txDate; }
      }
      const updatedBooking = appendLog({ 
        ...booking, 
        status: updatedStatus as any,
        transactions: nextTxs, deposit: p, remainingPayment: remaining, ...(newConfirmedDate ? { confirmedDate: newConfirmedDate } : {})
      }, shouldConfirm ? 'Booking Confirmed' : 'Transaction Added', `Amount: AED ${transaction.amount} (${transaction.type})${shouldConfirm ? ' - Auto Confirmed' : ''}`);

      // Direct Supabase write for billing data — prevents race with general outbound sync
      syncBillingToSupabase(id, updatedBooking);

      return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
    });

    // Fire-and-forget: send confirmation email if this transaction auto-confirmed the booking
    if (willAutoConfirm && bookingBeforeUpdate?.customer?.email) {
      console.log('[addTransaction] Auto-confirmed — sending confirmation email to:', bookingBeforeUpdate.customer.email);
      sendConfirmationEmail(bookingBeforeUpdate)
        .then(confirmationHtml => {
          return authFetch('/api/send-proposal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: bookingBeforeUpdate.customer.email,
              subject: 'Booking Confirmed',
              htmlContent: confirmationHtml,
            }),
          });
        })
        .then(res => {
          if (res.ok) {
            console.log('[addTransaction] ✅ Confirmation email sent successfully');
          } else {
            console.error('[addTransaction] ❌ Email API returned:', res.status);
          }
        })
        .catch(err => console.error('[addTransaction] ❌ Email send error:', err));
    }
  },
  removeTransaction: (bookingId, transactionId) => {
    // Pre-register the pending lock BEFORE the state update so the outbound
    // subscriber's merge guard sees it synchronously. Without this, the merge
    // guard would read Supabase (still containing the deleted transaction) and
    // re-add it — causing the deleted transaction to silently come back.
    _pendingOutboundIds.add(bookingId);

    set((state) => {
      const booking = state.bookings.find(b => b.id === bookingId);
      if (!booking || !booking.transactions) return state;
      const removedTx = booking.transactions.find(tx => tx.id === transactionId);
      if (!removedTx) return state;
      const nextTxs = booking.transactions.filter(tx => tx.id !== transactionId);
      let d = 0, p = 0, r = 0;
      nextTxs.forEach(tx => { if (tx.type === 'discount') d += tx.amount; if (tx.type === 'payment') p += tx.amount; if (tx.type === 'refund') r += tx.amount; });
      const paymentDates = nextTxs.filter(tx => tx.type === 'payment' && tx.date).map(tx => tx.date.substring(0, 10)).sort();
      const earliestPaymentDate = paymentDates.length > 0 ? paymentDates[0] : null;
      let newConfirmedDate = booking.confirmedDate;
      if (booking.status === 'confirmed' && earliestPaymentDate && earliestPaymentDate !== booking.confirmedDate) { newConfirmedDate = earliestPaymentDate; }
      const basePrice = booking.proposalData?.finalPrice || booking.totalPrice || 0;
      const adjustedTotal = Math.max(0, basePrice - d);
      const netPayments = p - r;
      const remaining = Math.max(0, adjustedTotal - netPayments);
      const updatedBooking = appendLog({
        ...booking, transactions: nextTxs, deposit: p, remainingPayment: remaining, ...(newConfirmedDate ? { confirmedDate: newConfirmedDate } : {})
      }, 'Transaction Removed', `Removed ${removedTx.type}: AED ${removedTx.amount}`);

      // Direct Supabase write for billing data — prevents race with general outbound sync
      syncBillingToSupabase(bookingId, updatedBooking);

      return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking };
    });
  }
});
