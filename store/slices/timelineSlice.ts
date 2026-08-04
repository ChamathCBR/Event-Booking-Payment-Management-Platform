import { Slice, TimelineSlice } from '../types';
import { generateTimelineItems } from '../../lib/timelineHelper';
import { appendLog } from '../shared';

export const createTimelineSlice: Slice<TimelineSlice> = (set, get) => ({
  generateTimeline: (bookingId, force = false) => {
    const state = get();
    const booking = state.bookings.find(b => b.id === bookingId);
    if (!booking) return;
    if (!force && booking.timeline && booking.timeline.length > 0) {
      get().setView('timeline');
      return;
    }
    const items = generateTimelineItems(booking, state.bookings);
    const updatedBooking = appendLog({ ...booking, timeline: items }, 'Timeline Generated', 'Automated timeline generated based on experience and group size');
    set({ bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: updatedBooking });
    get().setView('timeline');
  },
  updateTimelineOrder: (bookingId, newTimeline) => set((state) => {
    const updatedBooking = state.bookings.find(b => b.id === bookingId);
    if (!updatedBooking) return {};
    const newBooking = appendLog({ ...updatedBooking, timeline: newTimeline }, 'Timeline Reordered', 'Items rearranged manually');
    return { bookings: state.bookings.map(b => b.id === bookingId ? newBooking : b), currentBooking: newBooking };
  }),
  updateTimelineItem: (bookingId, itemId, updates) => set((state) => {
    const booking = state.bookings.find(b => b.id === bookingId);
    if (!booking) return {};
    const newTimeline = booking.timeline.map(item => item.id === itemId ? { ...item, ...updates } : item);
    const updatedBooking = appendLog({ ...booking, timeline: newTimeline }, 'Timeline Item Updated', `Updated item ID: ${itemId}`);
    return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking };
  }),
  addTimelineItem: (bookingId, item) => set((state) => {
    const booking = state.bookings.find(b => b.id === bookingId);
    if (!booking) return {};
    const newTimeline = [...booking.timeline, item];
    const updatedBooking = appendLog({ ...booking, timeline: newTimeline }, 'Timeline Item Added', `Added ${item.title} (${item.durationMinutes} mins)`);
    return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking };
  }),
  removeTimelineItem: (bookingId, itemId) => set((state) => {
    const booking = state.bookings.find(b => b.id === bookingId);
    if (!booking) return {};
    const removedItem = booking.timeline.find(i => i.id === itemId);
    const newTimeline = booking.timeline.filter(item => item.id !== itemId);
    const updatedBooking = appendLog({ ...booking, timeline: newTimeline }, 'Timeline Item Removed', removedItem ? `Removed ${removedItem.title}` : `Removed item ${itemId}`);
    return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking };
  }),
});
