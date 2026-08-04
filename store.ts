import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { AppState } from './store/types';
import { supabase } from './lib/supabase';

import { _lastSyncedToBackend, _outboundDedup, _pendingOutboundIds, signalInitialOutboundDone, sanitizeForSupabase, stableStringify, setStoreGetter, isPublicRoute } from './store/shared';
export { calculateAddonsPrice, getLocalDateString, appendLog } from './store/shared';
// Slices
import { createUISlice } from './store/slices/uiSlice';
import { createBookingSlice } from './store/slices/bookingSlice';
import { createBillingSlice } from './store/slices/billingSlice';
import { createTimelineSlice } from './store/slices/timelineSlice';
import { createAddonsSlice } from './store/slices/addonsSlice';
import { createWaiverSlice } from './store/slices/waiverSlice';
import { createSyncSlice } from './store/slices/syncSlice';

// Detect if this is a public route (waiver, proposal, dashboard) where we
// should NOT hydrate/persist the staff booking cache. Mobile WebViews
// (WhatsApp, etc.) have very small storage quotas, and public links only need
// the booking referenced by the URL.
// Single source of truth now lives in store/shared.ts so the slices can gate on
// it too. Evaluated once at module load, as before.
const _isPublicRoute = isPublicRoute();

// Wrap localStorage with quota-safe error handling so setItem failures
// (QuotaExceededError) don't crash the entire app.
const safeStorage = createJSONStorage(() => ({
  getItem: (name: string) => {
    if (_isPublicRoute) return null;
    try { return localStorage.getItem(name); } catch { return null; }
  },
  setItem: (name: string, value: string) => {
    if (_isPublicRoute) return;
    try { localStorage.setItem(name, value); } catch (e) {
      console.warn('[Storage] localStorage quota exceeded, skipping persist:', e);
    }
  },
  removeItem: (name: string) => {
    try { localStorage.removeItem(name); } catch { /* ignore */ }
  },
}));

export const useStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createUISlice(...a),
      ...createBookingSlice(...a),
      ...createBillingSlice(...a),
      ...createTimelineSlice(...a),
      ...createAddonsSlice(...a),
      ...createWaiverSlice(...a),
      ...createSyncSlice(...a),
    }),
    {
      name: 'active-games-storage-v5',
      storage: safeStorage,
      // On public routes, don't persist anything — these are client-facing
      // pages opened in mobile WebViews with tiny storage quotas.
      partialize: (state) => {
        if (_isPublicRoute) return {};
        return {
          bookings: state.bookings,
          currentBooking: state.currentBooking,
          currentView: state.currentView,
          bookingFilter: state.bookingFilter,
          scheduleFilter: state.scheduleFilter,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          // Always reset schedule filter to 'Today' on page load
          state.scheduleFilter = { type: 'today', label: 'Today' };

          if (state.bookings) {
            const needsFix = state.bookings.some(b => b.timeline?.some(i => i.type === 'food' && i.durationMinutes === 35));
            if (needsFix) {
              const fixedBookings = state.bookings.map(b => ({
                ...b,
                timeline: b.timeline?.map(i => (i.type === 'food' && i.durationMinutes === 35) ? { ...i, durationMinutes: 40 } : i)
              }));
              state.bookings = fixedBookings;
              if (state.currentBooking) {
                state.currentBooking = fixedBookings.find(b => b.id === state.currentBooking!.id) || null;
              }
            }
          }
        }
      }
    }
  )
);

setStoreGetter(useStore.getState);

// Track whether signalInitialOutboundDone has already been called.
// This prevents the hydration timeout from racing with the subscriber.
let _initialOutboundSignalled = false;
const safeSignalInitialOutbound = () => {
  if (!_initialOutboundSignalled) {
    _initialOutboundSignalled = true;
    signalInitialOutboundDone();
  }
};

// Fallback: if no bookings exist (subscriber never fires), resolve after
// a brief delay so fetchAllData isn't blocked indefinitely.
if (useStore.persist.hasHydrated()) {
  setTimeout(() => safeSignalInitialOutbound(), 100);
} else {
  useStore.persist.onFinishHydration(() => {
    setTimeout(() => safeSignalInitialOutbound(), 100);
  });
}

// ─── Outbound Supabase sync (with transaction merge guard) ──────────────────
let _isFirstOutboundBatch = true;



// Retry helper for transient network errors (e.g. "Failed to fetch")
const MAX_RETRIES = 3;
const retrySupabaseOp = async <T>(
  operation: () => PromiseLike<{ data: T | null; error: any }>,
  label: string
): Promise<{ data: T | null; error: any }> => {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await operation();
      // If we got a network-level error wrapped by Supabase, check if it's retryable
      if (result.error && isTransientError(result.error) && attempt < MAX_RETRIES) {
        const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        console.warn(`[Supabase] ${label} transient error (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`, result.error.message);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      return result;
    } catch (err: any) {
      if (isTransientError(err) && attempt < MAX_RETRIES) {
        const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        console.warn(`[Supabase] ${label} network error (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`, err.message);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      // Final attempt failed — return as error object for consistent handling
      return { data: null, error: err };
    }
  }
  // Should not reach here, but just in case
  return { data: null, error: new Error('Max retries exceeded') };
};

const isTransientError = (error: any): boolean => {
  if (!error) return false;
  const msg = (error.message || error.toString() || '').toLowerCase();
  const code = (error.code || '').toUpperCase();
  // PGRST002 = Supabase schema cache not ready (outage/restart) — always transient
  if (code === 'PGRST002' || msg.includes('schema cache')) return true;
  return msg.includes('failed to fetch') ||
         msg.includes('network') ||
         msg.includes('timeout') ||
         msg.includes('econnrefused') ||
         msg.includes('econnreset') ||
         msg.includes('load failed') ||
         msg.includes('503') ||
         msg.includes('aborted');
};

// Registered ONLY on staff routes. On a public customer link the browser holds
// nothing but the anon key, which loses all access to `bookings` once the
// lockdown migration is applied — and even today a full-row upsert from an
// anonymous page is how a link-holder could rewrite prices, statuses and
// transactions. Customer mutations go through the four /api/public-* endpoints
// instead, which write only the specific fields each action owns.
//
// Gating at REGISTRATION rather than inside the body also takes the merge-guard
// read below off public routes.
if (!_isPublicRoute) {
useStore.subscribe((state, prevState) => {
  if (!useStore.persist.hasHydrated() || state.bookings === prevState.bookings) return;

  // On the FIRST batch (hydration from localStorage), do NOT write to Supabase.
  // localStorage may contain stale data that would overwrite valid Supabase changes.
  // Instead, just seed the dedup caches so that subsequent real user edits can be
  // detected and synced correctly. fetchAllData() will load the canonical data.
  if (_isFirstOutboundBatch) {
    _isFirstOutboundBatch = false;
    state.bookings.forEach((booking) => {
      const cleanBooking = sanitizeForSupabase(JSON.parse(JSON.stringify(booking)));
      const stringified = stableStringify(cleanBooking);
      _outboundDedup.set(booking.id, stringified);
      _lastSyncedToBackend.set(booking.id, stableStringify(booking));
    });
    safeSignalInitialOutbound();
    return;
  }

  const batchPromises: PromiseLike<void>[] = [];

  state.bookings.forEach((booking) => {
    const prev = prevState.bookings.find(b => b.id === booking.id);
    if (prev !== booking) {
      // Skip bookings that have a direct billing write in flight.
      // removeTransaction / addTransaction / updateBookingBilling pre-register
      // this lock synchronously BEFORE calling set(), so the subscriber sees it
      // here and avoids running the merge guard which would otherwise fetch
      // stale Supabase data (still containing the deleted transaction) and
      // re-add it to the local state and the outbound upsert payload.
      if (_pendingOutboundIds.has(booking.id)) return;

      const cleanBooking = sanitizeForSupabase(JSON.parse(JSON.stringify(booking)));
      const stringified = stableStringify(cleanBooking);
      
      // Use _outboundDedup (not _lastSyncedToBackend) so that the inbound
      // pipeline can still recognise and reject stale echoes.
      if (_outboundDedup.get(booking.id) === stringified) return;
      _outboundDedup.set(booking.id, stringified);
      
      // Mark this booking as having a pending outbound write.
      _pendingOutboundIds.add(booking.id);
      
      // Merge guard: read Supabase first, merge any transactions AND server-side
      // status changes we don't have locally, then write. This prevents full-overwrite
      // from erasing webhook/multi-tab payments or booking confirmations.
      const p = (async () => {
        // Step 1: Read current booking state from Supabase (with retry)
        const selectResult = await retrySupabaseOp(
          () => supabase.from('bookings').select('transactions, waivers, status, confirmedDate, activityLog, deposit, remainingPayment').eq('id', booking.id).single(),
          `select merge fields for ${booking.id}`
        );

        if (!selectResult.error && selectResult.data) {
          const remoteData = selectResult.data as any;
          const supabaseTxs: any[] = remoteData.transactions || [];
          const localTxs: any[] = cleanBooking.transactions || [];
          let needsLocalUpdate = false;
          const mergedFields: Record<string, any> = {};

          // Merge missing transactions
          const localTxIds = new Set(localTxs.map((tx: any) => tx.id));
          const missingTxs = supabaseTxs.filter((ftx: any) => !localTxIds.has(ftx.id));
          
          if (missingTxs.length > 0) {
            console.log(`[Supabase] Merge guard: recovered ${missingTxs.length} transaction(s) for booking ${booking.id}`);
            const mergedTxs = [...localTxs, ...missingTxs];
            cleanBooking.transactions = mergedTxs;
            
            let totalDiscount = 0, totalPayment = 0, totalRefund = 0;
            mergedTxs.forEach((tx: any) => {
              if (tx.type === 'discount') totalDiscount += tx.amount;
              if (tx.type === 'payment') totalPayment += tx.amount;
              if (tx.type === 'refund') totalRefund += tx.amount;
            });
            const basePrice = cleanBooking.proposalData?.finalPrice || cleanBooking.totalPrice || 0;
            cleanBooking.deposit = totalPayment;
            cleanBooking.remainingPayment = Math.max(0, Math.max(0, basePrice - totalDiscount) - (totalPayment - totalRefund));
            
            mergedFields.transactions = mergedTxs;
            mergedFields.deposit = totalPayment;
            mergedFields.remainingPayment = cleanBooking.remainingPayment;
            needsLocalUpdate = true;
          }

          // Merge missing waivers
          const supabaseWaivers: any[] = remoteData.waivers || [];
          const localWaivers: any[] = cleanBooking.waivers || [];
          const localWaiverIds = new Set(localWaivers.map((w: any) => w.id));
          const missingWaivers = supabaseWaivers.filter((fw: any) => !localWaiverIds.has(fw.id));

          if (missingWaivers.length > 0) {
            console.log(`[Supabase] Merge guard: recovered ${missingWaivers.length} waiver(s) for booking ${booking.id}`);
            const mergedWaivers = [...localWaivers, ...missingWaivers];
            cleanBooking.waivers = mergedWaivers;
            mergedFields.waivers = mergedWaivers;
            needsLocalUpdate = true;
          }

          // Merge server-side status changes (e.g., Stripe webhook confirmed the booking).
          // Status priority: confirmed > proposal sent > inquiry.
          // If the server has a higher-priority status, adopt it so the outbound
          // upsert doesn't overwrite the webhook's confirmation.
          const statusPriority: Record<string, number> = { 'inquiry': 0, 'proposal sent': 1, 'confirmed': 2, 'declined': 3, 'cancelled': 4 };
          const remotePriority = statusPriority[remoteData.status] ?? -1;
          const localPriority = statusPriority[cleanBooking.status] ?? -1;

          // Check if this is an explicit reinstate action
          const isReinstated = cleanBooking.activityLog && cleanBooking.activityLog.length > 0 && 
            cleanBooking.activityLog[cleanBooking.activityLog.length - 1].action === 'Booking Reinstated';

          if (remoteData.status && remotePriority > localPriority && !isReinstated) {
            console.log(`[Supabase] Merge guard: adopting server status '${remoteData.status}' over local '${cleanBooking.status}' for booking ${booking.id}`);
            cleanBooking.status = remoteData.status;
            mergedFields.status = remoteData.status;
            needsLocalUpdate = true;

            if (remoteData.confirmedDate) {
              cleanBooking.confirmedDate = remoteData.confirmedDate;
              mergedFields.confirmedDate = remoteData.confirmedDate;
            }
          }

          // Merge any activity log entries that exist on the server but not locally
          if (remoteData.activityLog && Array.isArray(remoteData.activityLog)) {
            const localLog: any[] = cleanBooking.activityLog || [];
            const localLogKeys = new Set(localLog.map((l: any) => l.id || `${l.date}|${l.user}|${l.action}`));
            const missingLogs = remoteData.activityLog.filter((l: any) => !localLogKeys.has(l.id || `${l.date}|${l.user}|${l.action}`));
            if (missingLogs.length > 0) {
              console.log(`[Supabase] Merge guard: recovered ${missingLogs.length} activity log(s) for booking ${booking.id}`);
              cleanBooking.activityLog = [...localLog, ...missingLogs];
              mergedFields.activityLog = cleanBooking.activityLog;
              needsLocalUpdate = true;
            }
          }

          if (needsLocalUpdate) {
            const mergedStringified = stableStringify(cleanBooking);
            _outboundDedup.set(booking.id, mergedStringified);
            
            useStore.setState((s) => {
              const idx = s.bookings.findIndex(b => b.id === booking.id);
              if (idx === -1) return {};
              const mergedBooking = { ...s.bookings[idx], ...mergedFields };
              const newBookings = [...s.bookings];
              newBookings[idx] = mergedBooking;
              return {
                bookings: newBookings,
                currentBooking: s.currentBooking?.id === booking.id ? mergedBooking : s.currentBooking
              };
            });
          }
        }
        
        // Step 2: Upsert the booking (with retry)
        const upsertResult = await retrySupabaseOp(
          () => supabase.from('bookings').upsert(cleanBooking),
          `upsert booking ${booking.id}`
        );

        if (upsertResult.error) {
          console.error('[Supabase] outbound sync error:', upsertResult.error);
          // Never show a blocking alert — sync errors are retried automatically.
          // Transient errors (network, PGRST002 outage) resolve on their own.
          // Non-transient errors (permissions, schema mismatches) are logged only.
        }

        const finalStringified = stableStringify(cleanBooking);
        _lastSyncedToBackend.set(booking.id, stableStringify(booking));
        _outboundDedup.set(booking.id, finalStringified);
        _pendingOutboundIds.delete(booking.id);
      })().catch((err: any) => {
        console.error('[Supabase] outbound sync error:', err);
        _pendingOutboundIds.delete(booking.id);
      });

      batchPromises.push(p);
    }
  });
});
} // end: outbound subscriber registered on staff routes only



// ─── One-time fix: Sync Confirmed Dates to Payment Dates ────────────────────
const FIX_CONFIRMED_DATES_KEY = 'fix_confirmed_dates_v1';
if (!_isPublicRoute && !localStorage.getItem(FIX_CONFIRMED_DATES_KEY)) {
  const checkAndFixConfirmedDates = () => {
    if (!useStore.persist.hasHydrated()) {
      setTimeout(checkAndFixConfirmedDates, 200);
      return;
    }
    const state = useStore.getState();
    let madeChanges = false;
    const newBookings = state.bookings.map(b => {
      if (b.status === 'confirmed' && b.transactions && b.transactions.length > 0) {
        const paymentDates = b.transactions
          .filter(tx => tx.type === 'payment' && tx.date)
          .map(tx => tx.date.substring(0, 10))
          .sort();
        if (paymentDates.length > 0 && b.confirmedDate !== paymentDates[0]) {
          madeChanges = true;
          return { ...b, confirmedDate: paymentDates[0] };
        }
      }
      return b;
    });

    if (madeChanges) {
      useStore.setState({ bookings: newBookings });
      if (state.currentBooking) {
        const updatedCurrent = newBookings.find(b => b.id === state.currentBooking!.id);
        if (updatedCurrent) {
          useStore.setState({ currentBooking: updatedCurrent });
        }
      }
      console.log('[Fix] Synchronized confirmed dates strictly with payment transaction dates.');
    }
    localStorage.setItem(FIX_CONFIRMED_DATES_KEY, 'true');
  }
  checkAndFixConfirmedDates();
}
