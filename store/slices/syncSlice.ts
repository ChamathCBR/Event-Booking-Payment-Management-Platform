import { Slice, SyncSlice } from '../types';
import { Booking } from '../../types';
import { supabase } from '../../lib/supabase';
import { calculateBookingPricing } from '../../lib/pricingHelper';
import { _lastSyncedToBackend, _outboundDedup, _pendingOutboundIds, _initialOutboundDone, sanitizeForSupabase, stableStringify } from '../shared';

const MISSING_BOOKING_ID_POLL_INTERVAL_MS = 120_000;
const BOOKING_ID_POLL_PAGE_SIZE = 1000;
// While realtime is unhealthy, periodically pull RECENT bookings so cross-device
// UPDATEs still propagate (the missing-ID poll above only catches new INSERTs).
// The tick stays at 30s so recovery after visibility/network changes is quick,
// but actual fetches are rate-limited by BRIDGE_FETCH_MIN_INTERVAL_MS below.
const REALTIME_BRIDGE_POLL_INTERVAL_MS = 30_000;
// Hard floor between bridge fetches. Before this existed, a tab whose realtime
// binding never became healthy (e.g. a network that blocks websockets) would
// re-download the ENTIRE bookings table every 30 seconds around the clock —
// that single failure mode produced ~837 GB of Supabase egress in one month
// (a ~$50 overage) from one unattended office Mac. Recent-only fetches at
// most every 5 minutes keep cross-device edits flowing at ~1% of the cost.
const BRIDGE_FETCH_MIN_INTERVAL_MS = 5 * 60_000;

export const createSyncSlice: Slice<SyncSlice> = (set, get) => ({
  startSupabaseSync: () => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let isFetchingAllData = false;
    let isPollingMissingBookingIds = false;

    // ── Realtime binding health & self-heal ──────────────────────────────────
    // A Supabase channel routinely reports SUBSCRIBED while its server-side
    // `postgres_changes` binding SILENTLY fails to establish. When that happens
    // the socket delivers ZERO database changes even though the client believes
    // it is subscribed, so edits made on other devices never arrive until the
    // user manually refreshes (which opens a fresh connection that may bind).
    // The authoritative "binding is live" signal is the `system` message
    // {extension:'postgres_changes', status:'ok'} — or simply receiving any
    // change event. We watch for it and, if it doesn't arrive within a timeout,
    // drop the socket and re-subscribe. A *fresh socket* recovers the binding;
    // re-subscribing a channel on the same dead socket does NOT.
    const BINDING_CONFIRM_TIMEOUT_MS = 7000;
    const RESUBSCRIBE_BASE_MS = 1500;
    const RESUBSCRIBE_MAX_MS = 20000;
    let bindingHealthy = false;
    let resubscribeAttempts = 0;
    let confirmTimer: ReturnType<typeof setTimeout> | null = null;
    let resubscribeTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    // Shared by BOTH expensive-fetch paths (the bridge poll below and the
    // heal-triggered reconcile in markBindingHealthy) so that a flapping
    // binding cannot bypass the rate limit by alternating between them.
    let lastBridgeFetchAt = 0;
    // Set when a heal-triggered reconcile was skipped because the tab was hidden.
    // It CANNOT simply be dropped: onVisibilityChange only runs its catch-up fetch
    // while `!bindingHealthy`, so a binding that heals while hidden would otherwise
    // never reconcile — losing every cross-device UPDATE made during that window
    // until a realtime event happened to touch that booking, or the page reloaded.
    let healReconcilePending = false;

    const processBooking = (rawBooking: Booking): Booking | null => {
      // Skip inbound processing for bookings that have a pending outbound write.
      // This prevents stale Supabase data from overwriting local changes before
      // the outbound upsert has completed.
      if (_pendingOutboundIds.has(rawBooking.id)) {
        return null;
      }

      // Deep-clone so mutations below don't corrupt the dedup cache.
      // Without this, the cache holds mutated data that won't match the next
      // real-time event, causing every event to re-apply and overwrite local state.
      const booking: Booking = JSON.parse(JSON.stringify(rawBooking));

      let needsUpdate = false;
      let updatePayload: Partial<Booking> = {};

      if (booking.timeline) {
        booking.timeline = booking.timeline.map(item => 
          (item.type === 'food' && item.durationMinutes === 35) ? { ...item, durationMinutes: 40 } : item
        );
      }

      if ((!booking.totalPrice || booking.totalPrice === 0) && booking.groupSize > 0 && booking.eventType !== 'Venue Book Out') {
        const { totalPrice: calculatedPrice } = calculateBookingPricing({
          experience: booking.experience, eventType: booking.eventType, groupSize: booking.groupSize, priceSelection: booking.priceSelection, customPrice: booking.pricePerPerson,
        });
        booking.totalPrice = calculatedPrice;
        if (!booking.pricePerPerson) booking.pricePerPerson = calculatedPrice / booking.groupSize;
        
        updatePayload.totalPrice = booking.totalPrice;
        updatePayload.pricePerPerson = booking.pricePerPerson;
        needsUpdate = true;
      }

      const currentTxs = booking.transactions || [];
      if (currentTxs.length > 0) {
        let d = 0, p = 0, r = 0;
        currentTxs.forEach(tx => { if (tx.type === 'discount') d += tx.amount; if (tx.type === 'payment') p += tx.amount; if (tx.type === 'refund') r += tx.amount; });
        const basePrice = booking.proposalData?.finalPrice || booking.totalPrice || 0;
        const adjustedTotal = Math.max(0, basePrice - d);
        const netPayments = p - r;
        const remaining = Math.max(0, adjustedTotal - netPayments);
        
        if (booking.deposit !== p) { booking.deposit = p; updatePayload.deposit = p; needsUpdate = true; }
        if (booking.remainingPayment !== remaining) { booking.remainingPayment = remaining; updatePayload.remainingPayment = remaining; needsUpdate = true; }
      }

      // Use key-sorted JSON for cache comparison so that key-ordering
      // differences between Supabase rows and locally-constructed objects
      // don't cause false cache misses and trigger infinite update loops.
      const stringified = stableStringify(booking);
      const cached = _lastSyncedToBackend.get(booking.id);
      if (cached !== stringified) {
        console.log(`[Sync] processBooking: ACCEPTED ${booking.id} (cached=${!!cached})`);
        return booking;
      }
      console.log(`[Sync] processBooking: SKIPPED ${booking.id} (already in cache)`);
      return null;
    };

    // 1. Fetch initial data
    const mergeBookingsIntoStore = (updates: Booking[], source: string) => {
      if (updates.length === 0) return;

      console.log(`[Sync] ${source}: ${updates.length} bookings to merge into store`);

      set((s) => {
        let newBookingsList = [...s.bookings];
        let currentBookingUpdated = s.currentBooking;

        updates.forEach(booking => {
          // Double-check pending status inside the set() call (state may have changed)
          if (_pendingOutboundIds.has(booking.id)) return;

          // Update dedup caches so the outbound subscriber doesn't try to
          // re-upload Supabase data that was just applied.
          const appliedStr = stableStringify(booking);
          _outboundDedup.set(booking.id, stableStringify(sanitizeForSupabase(JSON.parse(JSON.stringify(booking)))));
          _lastSyncedToBackend.set(booking.id, appliedStr);

          const index = newBookingsList.findIndex(b => b.id === booking.id);
          if (index !== -1) {
            newBookingsList[index] = booking;
          } else {
            newBookingsList.unshift(booking);
          }
          if (s.currentBooking?.id === booking.id || s.selectedBookingId === booking.id) {
            currentBookingUpdated = booking;
          }
        });

        // Ensure the list is sorted by received/created date descending so new inquiries appear at the top.
        newBookingsList.sort((a, b) => {
          const dateA = new Date(a.inquiryReceivedDate || a.createdAt || a.date || 0).getTime();
          const dateB = new Date(b.inquiryReceivedDate || b.createdAt || b.date || 0).getTime();
          return dateB - dateA;
        });

        return {
          bookings: newBookingsList,
          currentBooking: currentBookingUpdated,
        };
      });
    };

    // recentOnly: fetch just the Phase-1 window (last 60 days). Used by the
    // realtime bridge, where re-downloading years of closed bookings on every
    // pass is pure waste — old rows essentially never change, and when they do
    // the ID poll or a page reload picks them up.
    const fetchAllData = async ({ recentOnly = false }: { recentOnly?: boolean } = {}) => {
      if (isFetchingAllData) {
        console.log('[Sync] Full fetch skipped: already running');
        return;
      }
      isFetchingAllData = true;

      // Wait for any hydration-triggered outbound writes to finish first.
      // Without this, the fetch could return stale rows that then overwrite
      // the newer local state the outbound sync was pushing.
      // Race with an 800ms safety timeout so we never block indefinitely
      // (e.g. when localStorage is empty and hydration signal doesn't fire).
      await Promise.race([
        _initialOutboundDone,
        new Promise<void>(r => setTimeout(r, 800)),
      ]);

      try {
        // ── Phase 1: Fetch recent bookings first for fast initial render ──
        // This gives staff the data they care about (recent inquiries,
        // upcoming events, recent payments) within ~1 second of login.
        // NOTE: createdAt is a text column with mixed formats (YYYY-MM-DD
        // and full ISO timestamps). Using a plain YYYY-MM-DD cutoff ensures
        // correct lexicographic comparison with both formats.
        const recentCutoff = new Date();
        recentCutoff.setDate(recentCutoff.getDate() - 60);
        const cutoffDate = recentCutoff.toISOString().substring(0, 10);

        console.log(`[Sync] Phase 1: Fetching bookings since ${cutoffDate}`);
        const phase1Start = performance.now();

        let recentData: Booking[] = [];
        let page = 0;
        const limit = 1000;
        let hasMore = true;

        while (hasMore) {
          const { data, error } = await supabase
            .from('bookings')
            .select('*')
            .gte('createdAt', cutoffDate)
            .order('id', { ascending: true })
            .range(page * limit, (page + 1) * limit - 1);

          if (error) {
            console.error('Error fetching recent bookings:', error);
            break;
          }

          if (data) {
            recentData = recentData.concat(data as Booking[]);
            if (data.length < limit) {
              hasMore = false;
            } else {
              page++;
            }
          } else {
            hasMore = false;
          }
        }

        if (recentData.length > 0) {
          console.log(`[Sync] Phase 1: ${recentData.length} recent bookings in ${Math.round(performance.now() - phase1Start)}ms`);
          const updates: Booking[] = [];
          recentData.forEach((item: any) => {
            const booking = item as Booking;
            const processed = processBooking(booking);
            if (processed) updates.push(processed);
          });

          mergeBookingsIntoStore(updates, 'Phase 1 (recent)');
        } else {
          console.log(`[Sync] Phase 1: No recent bookings found`);
        }

        if (recentOnly) {
          console.log(`[Sync] Recent-only fetch complete: ${recentData.length} bookings`);
          return;
        }

        // ── Phase 2: Backfill older bookings in the background ──
        // This populates the full dataset for analytics, history views,
        // and search — but doesn't block the UI since Phase 1 already rendered.
        const recentIds = new Set(recentData.map(b => b.id));
        const phase2Start = performance.now();

        console.log('[Sync] Phase 2: Backfilling older bookings...');

        let olderData: Booking[] = [];
        page = 0;
        hasMore = true;

        while (hasMore) {
          const { data, error } = await supabase
            .from('bookings')
            .select('*')
            .lt('createdAt', cutoffDate)
            .order('id', { ascending: true })
            .range(page * limit, (page + 1) * limit - 1);

          if (error) {
            console.error('Error fetching older bookings:', error);
            break;
          }

          if (data) {
            olderData = olderData.concat(data as Booking[]);
            if (data.length < limit) {
              hasMore = false;
            } else {
              page++;
            }
          } else {
            hasMore = false;
          }
        }

        // Also catch any bookings with null/missing createdAt (legacy rows)
        const { data: nullCreatedAt, error: nullError } = await supabase
          .from('bookings')
          .select('*')
          .is('createdAt', null);

        if (!nullError && nullCreatedAt) {
          const newNullRows = (nullCreatedAt as Booking[]).filter(b => !recentIds.has(b.id));
          olderData = olderData.concat(newNullRows);
        }

        if (olderData.length > 0) {
          console.log(`[Sync] Phase 2: ${olderData.length} older bookings in ${Math.round(performance.now() - phase2Start)}ms`);
          const updates: Booking[] = [];
          olderData.forEach((item: any) => {
            const booking = item as Booking;
            // Skip if already loaded in Phase 1
            if (recentIds.has(booking.id)) return;
            const processed = processBooking(booking);
            if (processed) updates.push(processed);
          });

          mergeBookingsIntoStore(updates, 'Phase 2 (backfill)');
        } else {
          console.log('[Sync] Phase 2: No older bookings to backfill');
        }

        console.log(`[Sync] Full fetch complete: ${recentData.length + olderData.length} total bookings`);
      } finally {
        isFetchingAllData = false;
      }
    };

    const pollMissingBookingIds = async () => {
      if (isPollingMissingBookingIds) {
        console.log('[Sync] Missing-ID poll skipped: already running');
        return;
      }
      isPollingMissingBookingIds = true;

      try {
        const existingIds = new Set(get().bookings.map(b => b.id));
        const missingIds: string[] = [];
        let page = 0;
        let hasMore = true;

        while (hasMore) {
          const { data: idRows, error: idError } = await supabase
            .from('bookings')
            .select('id')
            .order('id', { ascending: true })
            .range(page * BOOKING_ID_POLL_PAGE_SIZE, (page + 1) * BOOKING_ID_POLL_PAGE_SIZE - 1);

          if (idError) {
            console.error('Error polling booking IDs:', idError);
            return;
          }

          (idRows || []).forEach((row: Pick<Booking, 'id'>) => {
            if (row.id && !existingIds.has(row.id) && !_pendingOutboundIds.has(row.id)) {
              missingIds.push(row.id);
            }
          });

          if (!idRows || idRows.length < BOOKING_ID_POLL_PAGE_SIZE) {
            hasMore = false;
          } else {
            page++;
          }
        }

        if (missingIds.length === 0) return;

        console.log(`[Sync] Missing-ID poll: fetching ${missingIds.length} new booking(s)`);
        const { data: missingRows, error: missingError } = await supabase
          .from('bookings')
          .select('*')
          .in('id', missingIds);

        if (missingError) {
          console.error('Error fetching recent booking details:', missingError);
          return;
        }

        const updates: Booking[] = [];
        (missingRows || []).forEach((item: any) => {
          const processed = processBooking(item as Booking);
          if (processed) updates.push(processed);
        });

        mergeBookingsIntoStore(updates, 'Missing-ID poll');
      } finally {
        isPollingMissingBookingIds = false;
      }
    };

    // Called when we have proof the postgres_changes binding is live (a `system`
    // ok message, or an actual change event). Cancels the watchdog/retry timers
    // and reconciles anything missed while we were deaf.
    const markBindingHealthy = () => {
      if (bindingHealthy) return;
      bindingHealthy = true;
      resubscribeAttempts = 0;
      if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null; }
      if (resubscribeTimer) { clearTimeout(resubscribeTimer); resubscribeTimer = null; }
      // Reconcile on EVERY transition to healthy, including the first. The first
      // bind often only succeeds after a watchdog-driven socket reconnect (~8s+),
      // by which time the initial fetchAllData() snapshot may already be stale —
      // an edit from another device in that window would otherwise be lost until
      // the next realtime event for that booking. When the initial fetch is still
      // in flight, isFetchingAllData makes this a no-op. Reuses the echo-safe
      // fetch/merge path (processBooking + the _pendingOutboundIds /
      // _lastSyncedToBackend / _outboundDedup guards), so it never loops or
      // clobbers in-flight local writes.
      //
      // Guarded exactly like the bridge poll below, and for the same reason. This
      // runs from WebSocket message handlers, which — unlike setInterval — Chrome
      // does NOT throttle, so `bindingHealthy` is cleared on every CHANNEL_ERROR/
      // TIMED_OUT/CLOSED and re-set on every rebind. Ungated that billed a FULL
      // table download (1.93 MB gzipped) per socket blip and per tab-refocus:
      // ~275x/day measured against prod on 2026-08-02, ~16 GB/month of which ~70%
      // was the Phase 2 backfill of historical rows that never change.
      //   - hidden tab  → DEFER (not drop) until the tab is visible again
      //   - rate limit  → shared with the bridge poll, one fetch per 5 min
      //   - recentOnly  → a reconcile never needs the historical backfill
      runHealReconcile();
    };

    // The reconcile half of markBindingHealthy, split out so onVisibilityChange
    // can replay a reconcile that was deferred while the tab was hidden.
    const runHealReconcile = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) {
        healReconcilePending = true;
        return;
      }
      healReconcilePending = false;
      if (Date.now() - lastBridgeFetchAt < BRIDGE_FETCH_MIN_INTERVAL_MS) return;
      lastBridgeFetchAt = Date.now();
      console.log('[Sync] postgres_changes binding confirmed — realtime is live, reconciling via recent fetch');
      fetchAllData({ recentOnly: true });
    };

    // Tear down the (dead) socket and re-subscribe on a fresh one, with jittered
    // exponential backoff. A NEW socket is what recovers a failed binding —
    // re-subscribing a channel on the same socket stays dead.
    // NOTE: realtime.disconnect() is CLIENT-WIDE, not channel-scoped. Today
    // 'bookings_changes' is the app's only realtime channel; if another channel
    // is ever added on this shared client, this reconnect cycle will drop its
    // socket too and it must implement the same rebind-on-reconnect handling.
    const scheduleResubscribe = () => {
      if (disposed || bindingHealthy) return;
      resubscribeAttempts++;
      const backoff = Math.min(RESUBSCRIBE_BASE_MS * Math.pow(1.6, resubscribeAttempts - 1), RESUBSCRIBE_MAX_MS);
      const jittered = Math.round(backoff * (0.7 + Math.random() * 0.6));
      console.warn(`[Sync] postgres_changes binding not confirmed — reconnecting realtime socket (attempt ${resubscribeAttempts}) in ${jittered}ms`);
      if (channel) { supabase.removeChannel(channel); channel = null; }
      supabase.realtime.disconnect();
      if (resubscribeTimer) clearTimeout(resubscribeTimer);
      resubscribeTimer = setTimeout(() => { if (!disposed) subscribeRealtime(); }, jittered);
    };

    // 1. Subscribe to realtime changes FIRST, before fetching data, so inserts/
    // updates that arrive during the bulk fetch are captured immediately.
    const subscribeRealtime = () => {
      if (disposed) return;
      bindingHealthy = false;
      if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null; }

      const ch = supabase.channel('bookings_changes');
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, (payload) => {
        markBindingHealthy(); // receiving any event proves the binding is live
        console.log(`[Sync] Realtime event: ${payload.eventType} for booking ${(payload.new as any)?.id || (payload.old as any)?.id}`);

        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const booking = payload.new as Booking;
          console.log(`[Sync] Realtime ${payload.eventType}: ${booking.id}, pending=${_pendingOutboundIds.has(booking.id)}, status=${booking.status}`);

          const processed = processBooking(booking);
          
          if (processed) {
            // Update dedup caches so the outbound subscriber doesn't echo
            // this real-time update back to Supabase.
            _outboundDedup.set(processed.id, stableStringify(sanitizeForSupabase(JSON.parse(JSON.stringify(processed)))));

            set((s) => {
              // Final guard inside set(): if the booking became pending between
              // processBooking() and this set() call, skip the overwrite.
              if (_pendingOutboundIds.has(processed.id)) {
                console.log(`[Sync] Realtime SET skipped for ${processed.id}: pending outbound`);
                return {};
              }

              const appliedStr = stableStringify(processed);
              _lastSyncedToBackend.set(processed.id, appliedStr);

              let newBookingsList = [...s.bookings];
              let currentBookingUpdated = s.currentBooking;
              
              const index = newBookingsList.findIndex(b => b.id === processed.id);
              if (index !== -1) {
                newBookingsList[index] = processed;
                console.log(`[Sync] Realtime: UPDATED existing booking ${processed.id} at index ${index}`);
                if (s.currentBooking?.id === processed.id || s.selectedBookingId === processed.id) {
                  currentBookingUpdated = processed;
                }
              } else if (payload.eventType === 'INSERT') {
                newBookingsList.unshift(processed);
                console.log(`[Sync] Realtime: INSERTED new booking ${processed.id}, total now: ${newBookingsList.length}`);
                if (s.selectedBookingId === processed.id) {
                  currentBookingUpdated = processed;
                }
              } else {
                console.log(`[Sync] Realtime: booking ${processed.id} NOT FOUND and event is ${payload.eventType}, skipping`);
              }
              
              return {
                bookings: newBookingsList,
                currentBooking: currentBookingUpdated,
              };
            });
          } else {
            console.log(`[Sync] Realtime: processBooking returned null for ${booking.id}, not updating store`);
          }
        } else if (payload.eventType === 'DELETE') {
          const oldId = payload.old.id;
          set((s) => ({
            bookings: s.bookings.filter(b => b.id !== oldId),
            currentBooking: s.currentBooking?.id === oldId ? null : s.currentBooking,
            selectedBookingId: s.selectedBookingId === oldId ? null : s.selectedBookingId,
          }));
        }
      });
      (ch as any).on('system', {}, (payload: any) => {
        // The definitive "postgres_changes binding attached" signal.
        if (payload?.extension === 'postgres_changes' && payload?.status === 'ok') {
          markBindingHealthy();
        }
      });
      ch.subscribe((status, err) => {
        console.log(`[Sync] Realtime channel status: ${status}`, err ? `Error: ${err.message}` : '');
        if (status === 'SUBSCRIBED') {
          // SUBSCRIBED means the channel JOINED — NOT that the postgres_changes
          // binding is live. Arm a watchdog: if the binding isn't confirmed in
          // time, reconnect the socket (in scheduleResubscribe) and try again.
          if (confirmTimer) clearTimeout(confirmTimer);
          confirmTimer = setTimeout(() => {
            if (!disposed && !bindingHealthy) scheduleResubscribe();
          }, BINDING_CONFIRM_TIMEOUT_MS);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Dropped. Mark unhealthy so the bridge poll covers the gap; realtime-js
          // auto-reconnects and fires SUBSCRIBED again, which re-arms the watchdog.
          bindingHealthy = false;
        }
      });

      channel = ch;
    };

    subscribeRealtime();

    // 2. Now fetch data — Realtime is already listening, so new events
    // during the fetch will be captured.
    fetchAllData();

    // 3. Poll lightly for missed INSERTs. Realtime handles normal traffic; this
    // ID-only scan avoids repeatedly reading full booking JSON from every open
    // staff tab and is robust to mixed text date formats. Skipped while the tab
    // is hidden — an unattended dashboard shouldn't poll all night; the
    // visibilitychange handler below catches up the moment someone looks at it.
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      pollMissingBookingIds();
    }, MISSING_BOOKING_ID_POLL_INTERVAL_MS);

    // 4. Bridge poll: while realtime is NOT confirmed healthy, periodically pull
    // RECENT bookings so cross-device UPDATEs still propagate (the missing-ID
    // poll only catches new INSERTs, never edits to existing rows). When realtime
    // is healthy this is a cheap boolean no-op. Guards, in order:
    //   - hidden tab → skip (nobody is looking; catch-up runs on visibility)
    //   - rate limit → at most one bridge fetch per BRIDGE_FETCH_MIN_INTERVAL_MS
    //   - recentOnly → never re-download the historical backfill on a bridge pass
    const bridgeInterval = setInterval(() => {
      if (disposed || bindingHealthy) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = Date.now();
      if (now - lastBridgeFetchAt < BRIDGE_FETCH_MIN_INTERVAL_MS) return;
      lastBridgeFetchAt = now;
      console.log('[Sync] realtime not healthy — bridging missed updates via recent fetch');
      fetchAllData({ recentOnly: true });
    }, REALTIME_BRIDGE_POLL_INTERVAL_MS);

    // 5. When the tab becomes visible again, catch up immediately: pull missed
    // INSERT ids, and if realtime is down, refresh the recent window (subject to
    // the same rate limit so tab-switching can't be used to hammer the API).
    const onVisibilityChange = () => {
      if (disposed || typeof document === 'undefined' || document.hidden) return;
      pollMissingBookingIds();
      if (healReconcilePending) {
        // A binding healed while we were hidden. The branch below can't cover it
        // (it requires !bindingHealthy), so replay it here or the edits made
        // during the hidden window are never pulled in.
        runHealReconcile();
        return;
      }
      if (!bindingHealthy && Date.now() - lastBridgeFetchAt >= BRIDGE_FETCH_MIN_INTERVAL_MS) {
        lastBridgeFetchAt = Date.now();
        fetchAllData({ recentOnly: true });
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      disposed = true;
      clearInterval(pollInterval);
      clearInterval(bridgeInterval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (confirmTimer) clearTimeout(confirmTimer);
      if (resubscribeTimer) clearTimeout(resubscribeTimer);
      if (channel) {
        supabase.removeChannel(channel);
        channel = null;
      }
    };
  }
});
