import { Booking, ActivityLog, BookingFormData } from '../types';

export const getLocalDateString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const isBirthdayEvent = (booking: Partial<Booking> | Partial<BookingFormData>): boolean => {
  return booking.eventType === 'Birthday' || (booking.eventType === 'Venue Book Out' && booking.venueBookingType === 'Birthday');
};

export const isCorporateEvent = (booking: Partial<Booking> | Partial<BookingFormData>): boolean => {
  return booking.eventType === 'Corporate' || (booking.eventType === 'Venue Book Out' && booking.venueBookingType === 'Corporate');
};

export const isSchoolEvent = (booking: Partial<Booking> | Partial<BookingFormData>): boolean => {
  return booking.eventType === 'School' || (booking.eventType === 'Venue Book Out' && booking.venueBookingType === 'School');
};

export const getNormalizedEventType = (booking: Partial<Booking> | Partial<BookingFormData>): string => {
  if (isBirthdayEvent(booking)) return 'Birthday';
  if (isCorporateEvent(booking)) return 'Corporate';
  if (isSchoolEvent(booking)) return 'School';
  return booking.eventType || 'Other';
};

let _getStoreState: any = null;
export const setStoreGetter = (getter: any) => { _getStoreState = getter; };

/**
 * True when this page load is a public customer link — waiver, proposal, client
 * dashboard, payment return, or `?data=`.
 *
 * On public routes the app must NEVER talk to Supabase directly: reads and
 * writes go through `/api/public-*` (see lib/publicApi.ts), because the anon key
 * loses all access to `bookings` once the lockdown migration is applied.
 *
 * Deliberately separate from `isPublicUrl` in components/App.tsx. That one
 * decides which VIEW to render and treats a bare `?bookingId=` as non-public;
 * this one decides whether we may touch Supabase and treats it as public.
 * Merging them would change routing behaviour.
 *
 * `loc` is injectable so this is testable without a browser.
 */
export const isPublicRoute = (loc?: { search: string; hash: string }): boolean => {
  try {
    const source = loc ?? (typeof window !== 'undefined' ? window.location : null);
    if (!source) return false;

    const hash = source.hash;
    const params = new URLSearchParams(source.search);
    const bookingId = params.get('bookingId');
    const action = params.get('action');
    const view = params.get('view');
    const data = params.get('data');

    if (data) return true;
    return hash.includes('client-waiver') || hash.includes('client-proposal') ||
           hash.includes('client-dashboard') || view === 'waiver' ||
           view === 'proposal' || view === 'dashboard' ||
           view === 'client-waiver' || view === 'client-proposal' ||
           view === 'client-dashboard' ||
           (Boolean(bookingId) && (
             action === 'stripe_success' ||
             action === 'confirm' ||
             action === 'decline' ||
             view === null
           ));
  } catch { return false; }
};

/**
 * Apply a booking returned by a public endpoint.
 *
 * Server responses are trimmed to the client-safe projection (no activityLog,
 * no staff notes), which is fine here: public routes never render those fields
 * and nothing syncs back, because the outbound subscriber is not registered on
 * a public route.
 */
export const applyServerBooking = (set: any, serverBooking: Booking) => {
  set((state: any) => {
    const index = state.bookings.findIndex((b: Booking) => b.id === serverBooking.id);
    const bookings = index === -1
      ? [serverBooking, ...state.bookings]
      : state.bookings.map((b: Booking) => (b.id === serverBooking.id ? serverBooking : b));

    return {
      bookings,
      currentBooking: state.currentBooking?.id === serverBooking.id ? serverBooking : state.currentBooking,
    };
  });
};

export const appendLog = (booking: Booking, action: string, details?: string, currentUser?: string | null): Booking => {
  const userName = currentUser || (_getStoreState ? _getStoreState().currentUser : 'Staff');
  const newLog: ActivityLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    date: new Date().toISOString(),
    user: userName,
    action,
    details
  };
  return {
    ...booking,
    activityLog: [...(booking.activityLog || []), newLog]
  };
};

export const _lastSyncedToBackend = new Map<string, string>();

/**
 * Tracks the last stringified booking sent to Supabase by the outbound
 * sync subscriber.  Used ONLY to deduplicate outbound writes — i.e. to
 * skip re-sending data that has already been sent.
 *
 * This is intentionally separate from `_lastSyncedToBackend` so that
 * the inbound processing pipeline can still recognise stale data and
 * discard it.
 */
export const _outboundDedup = new Map<string, string>();

/**
 * Tracks booking IDs that have a pending outbound write to Supabase.
 * While a booking ID is in this set, inbound real-time events for that
 * booking are ignored to prevent stale data from overwriting local changes.
 */
export const _pendingOutboundIds = new Set<string>();

/**
 * Resolves once the first batch of outbound syncs (triggered by
 * localStorage hydration) has finished writing to Supabase.
 * `fetchAllData()` waits on this before applying results so that
 * stale Supabase rows can't overwrite newer local state.
 */
let _resolveInitialOutbound: (() => void) | null = null;
export const _initialOutboundDone = new Promise<void>((r) => {
  _resolveInitialOutbound = r;
});
export const signalInitialOutboundDone = () => {
  if (_resolveInitialOutbound) { _resolveInitialOutbound(); _resolveInitialOutbound = null; }
};

export const calculateAddonsPrice = (booking: Booking, addons: NonNullable<Booking['addons']>) => {
  const isPacMan = booking.experience === 'Pac-Man Live';
  const gs = Number(booking.groupSize) || 0;
  const extraSessionPrice = isPacMan ? 1440 : (booking.addons?.extraRacePrice || 180);
  const themedDecoPrice = addons.themedDecoration ? 500 : 0;
  return ((Number(addons.extraRace) || 0) * extraSessionPrice) + ((Number(addons.goodieBags) || 0) * 50) + ((Number(addons.photographer) || 0) * 800) + ((Number(addons.pizzaPlatter) || 0) * 250) + ((Number(addons.nachosPlatter) || 0) * 250) + ((Number(addons.wingsPlatter) || 0) * 250) + themedDecoPrice + ((Number(addons.hyperTagSession) || 0) * 99) + ((Number(addons.extraMeal) || 0) * 60) + ((Number(addons.vrAndFood) || 0) * 160);
};

/**
 * Calculate the effective revenue for a booking, accounting for addons and discounts.
 * Formula: (totalPrice + addonsPrice) - totalDiscounts
 * This mirrors the "adjustedTotal" shown in BillingView.
 */
export const getBookingEffectiveRevenue = (booking: Booking): number => {
  const activeAddons = booking.proposalData?.addons || booking.addons;
  const addonsPrice = activeAddons ? calculateAddonsPrice(booking, activeAddons) : 0;
  const basePrice = (Number(booking.totalPrice) || 0) + addonsPrice;

  let totalDiscounts = 0;
  if (booking.transactions) {
    booking.transactions.forEach(tx => {
      if (tx.type === 'discount') totalDiscounts += (Number(tx.amount) || 0);
    });
  }

  return Math.max(0, basePrice - totalDiscounts);
};

/**
 * Whitelist of columns that actually exist on the Supabase `bookings` table.
 * Anything outside this set (e.g. legacy phantom fields like `name`, `email`,
 * `telephone`, `customPrice` that some code paths spread from form data) will
 * trigger PGRST204 and silently fail the entire upsert.
 *
 * Shared so that BOTH the outbound sync (store.ts) and the inbound realtime
 * handler (syncSlice.ts) produce identical JSON when setting _outboundDedup.
 */
export const BOOKING_COLUMNS = new Set([
  'id', 'customer', 'celebrantName', 'celebrantAge', 'celebrantGender',
  'companyName', 'companyAddress', 'trnNumber', 'corporateNotes', 'corporatePackage', 'priceSelection', 'pricePerPerson',
  'venueBookingName', 'venueBookingType', 'bookedHours', 'pricePerHour',
  'date', 'time', 'eventType', 'groupSize', 'experience', 'source',
  'totalPrice', 'status', 'declineReason', 'declineFeedback', 'declinedDate',
  'confirmedDate', 'deposit', 'paymentMethod', 'paymentDate', 'remainingPayment',
  'transactions', 'timeline', 'proposalData', 'specialNotes', 'waivers',
  'activityLog', 'isHistorical', 'addons', 'pendingAddons', 'createdAt',
  'inquiryReceivedDate',
]);

/**
 * JSON.stringify with recursive key sorting.  Guarantees stable output
 * regardless of key insertion order, preventing false cache misses in
 * the dedup maps when comparing Supabase rows (Postgres column order)
 * against locally-constructed objects (JS insertion order).
 */
export const stableStringify = (obj: any): string =>
  JSON.stringify(obj, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.keys(v).sort().reduce((o: any, k) => { o[k] = v[k]; return o; }, {})
      : v
  );

export const sanitizeForSupabase = (booking: any): any => {
  const result: any = {};
  for (const key of BOOKING_COLUMNS) {
    // Always include every whitelisted column.  When a field is absent or
    // undefined we send `null` so that Supabase explicitly clears the
    // column instead of silently keeping its old value.
    result[key] = key in booking && booking[key] !== undefined
      ? booking[key]
      : null;
  }
  return result;
};
