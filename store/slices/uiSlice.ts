import { AppView } from '../../types';
import { Slice, UISlice } from '../types';

// When true, setView updates state without pushing to browser history.
// Used by the popstate handler to avoid a push→pop loop.
let _skipHistoryPush = false;

export const createUISlice: Slice<UISlice> = (set, get) => ({
  currentUser: null,
  setCurrentUser: (user) => set({ currentUser: user }),
  currentView: 'dashboard',
  previousView: null,
  setView: (view) => {
    const prev = get().currentView;
    if (!_skipHistoryPush) {
      const selectedBookingId = get().selectedBookingId;
      window.history.pushState({ view, selectedBookingId }, '', `#${view}`);
    }
    set({
      previousView: prev !== view ? prev : get().previousView,
      currentView: view,
    });
  },
  goBack: () => {
    window.history.back();
  },
  initHistorySync: () => {
    // Seed the current history entry so the first back works
    const initial = get().currentView;
    const selectedBookingId = get().selectedBookingId;
    window.history.replaceState({ view: initial, selectedBookingId }, '', `#${initial}`);

    const onPopState = (e: PopStateEvent) => {
      const view: AppView = e.state?.view || 'dashboard';
      const bookingId: string | null = e.state?.selectedBookingId || null;

      _skipHistoryPush = true;

      // Restore or clear booking context based on the history entry
      const bookingViews = ['proposal', 'timeline', 'waivers', 'billing', 'inclusions', 'activity-log'];
      if (bookingId && bookingViews.includes(view)) {
        // Navigating to a booking-specific view — restore the booking
        const booking = get().bookings.find(b => b.id === bookingId) || null;
        set({ selectedBookingId: bookingId, currentBooking: booking });
      } else if (!bookingViews.includes(view)) {
        // Navigating to a non-booking view (dashboard, bookings-list, etc.) — clear booking
        set({ selectedBookingId: null, currentBooking: null });
      }

      get().setView(view);
      _skipHistoryPush = false;
    };

    window.addEventListener('popstate', onPopState);
    // Return cleanup function
    return () => window.removeEventListener('popstate', onPopState);
  },
  bookingFilter: 'daily',
  setBookingFilter: (filter) => set({ bookingFilter: filter }),
  scheduleFilter: { type: 'today', label: 'Today' },
  setScheduleFilter: (filter) => set({ scheduleFilter: filter }),
  isModalOpen: false,
  setModalOpen: (isOpen) => set({ isModalOpen: isOpen }),
});
