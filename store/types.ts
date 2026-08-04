import { StateCreator } from 'zustand';
import { AppView, BookingFilter, DashboardFilter, Booking, BookingFormData, TimelineItem, PaymentMethod, PaymentTransaction, ProposalData, Waiver } from '../types';

export interface UISlice {
  currentUser: string | null;
  setCurrentUser: (user: string | null) => void;
  currentView: AppView;
  previousView: AppView | null;
  setView: (view: AppView) => void;
  goBack: () => void;
  initHistorySync: () => () => void;
  bookingFilter: BookingFilter;
  setBookingFilter: (filter: BookingFilter) => void;
  scheduleFilter: DashboardFilter;
  setScheduleFilter: (filter: DashboardFilter) => void;
  isModalOpen: boolean;
  setModalOpen: (isOpen: boolean) => void;
}

export interface BookingSlice {
  bookings: Booking[];
  currentBooking: Booking | null;
  selectedBookingId: string | null;
  createBooking: (data: BookingFormData) => void;
  updateBookingDetails: (id: string, data: BookingFormData) => void;
  updateBookingTime: (id: string, time: string) => void;
  selectBooking: (id: string) => void;
  markProposalSent: (id: string) => void;
  // Async: on public customer routes these go through /api/public-* and
  // REJECT on failure, so callers must await and surface the error.
  confirmBooking: (id: string, skipEmail?: boolean) => Promise<void>;
  declineBooking: (id: string, reason: string, feedback: string) => Promise<void>;
  cancelBooking: (id: string, reason: string, feedback: string) => void;
  reinstateBooking: (id: string) => void;
  importBookings: (newBookings: Booking[]) => void;
  resetBooking: () => void;
  saveProposalData: (bookingId: string, proposalData: ProposalData) => void;
  injectBooking: (booking: Booking) => void;
  removeBookings: (ids: string[]) => void;
  addActivityLog: (bookingId: string, action: string, details?: string) => void;
  updateExcludedInclusions: (bookingId: string, inclusions: string[]) => void;
}

export interface BillingSlice {
  updateBookingBilling: (id: string, deposit: number, paymentMethod: PaymentMethod) => void;
  addTransaction: (id: string, transaction: Omit<PaymentTransaction, 'id'> & { date?: string }) => void;
  removeTransaction: (bookingId: string, transactionId: string) => void;
}

export interface TimelineSlice {
  generateTimeline: (bookingId: string, force?: boolean) => void;
  updateTimelineOrder: (bookingId: string, newTimeline: TimelineItem[]) => void;
  updateTimelineItem: (bookingId: string, itemId: string, updates: Partial<TimelineItem>) => void;
  addTimelineItem: (bookingId: string, item: TimelineItem) => void;
  removeTimelineItem: (bookingId: string, itemId: string) => void;
}

export interface AddonsSlice {
  updateBookingAddons: (id: string, addons: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; }) => void;
  syncBookingAddons: (id: string, addons: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; }) => void;
  requestBookingAddons: (id: string, addons: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; }) => Promise<void>;
  confirmBookingAddons: (id: string) => void;
  rejectBookingAddons: (id: string) => void;
}

export interface WaiverSlice {
  addWaiver: (bookingId: string, waiver: Waiver) => Promise<void>;
  toggleWaiverDeleted: (bookingId: string, waiverId: string, isDeleted: boolean) => void;
  toggleWaiverAttendance: (bookingId: string, waiverId: string, attended: boolean) => void;
}

export interface SyncSlice {
  startSupabaseSync: () => () => void;
}

export type AppState = UISlice &
  BookingSlice &
  BillingSlice &
  TimelineSlice &
  AddonsSlice &
  WaiverSlice &
  SyncSlice;

export type Slice<T> = StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  T
>;
