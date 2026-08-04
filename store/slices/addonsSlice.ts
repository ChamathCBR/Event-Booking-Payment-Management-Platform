import { Slice, AddonsSlice } from '../types';
import { calculateAddonsPrice, appendLog, isPublicRoute, applyServerBooking } from '../shared';
import { syncAddonTimelineItems } from '../../lib/timelineHelper';
import { requestAddons } from '../../lib/publicApi';

export const createAddonsSlice: Slice<AddonsSlice> = (set) => ({
  updateBookingAddons: (id, addons) => set((state) => {
    const booking = state.bookings.find(b => b.id === id);
    if (!booking) return state;
    const addonsPrice = calculateAddonsPrice(booking, addons);
    const finalPrice = booking.totalPrice + addonsPrice;
    
    // Sync the timeline to automatically reflect any added or removed timeline activities
    const updatedTimeline = syncAddonTimelineItems(booking.timeline || [], addons, booking.experience, booking.groupSize);

    const updatedBooking = appendLog({ 
      ...booking, 
      addons,
      timeline: updatedTimeline,
      proposalData: booking.proposalData ? { ...booking.proposalData, addons, finalPrice } : undefined
    }, 'Add-ons Updated');
    return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
  }),
  syncBookingAddons: (id, addons) => set((state) => {
    const booking = state.bookings.find(b => b.id === id);
    if (!booking) return state;
    const addonsPrice = calculateAddonsPrice(booking, addons);
    const finalPrice = booking.totalPrice + addonsPrice;
    
    const updatedTimeline = syncAddonTimelineItems(booking.timeline || [], addons, booking.experience, booking.groupSize);

    const updatedBooking = { 
      ...booking, 
      addons,
      timeline: updatedTimeline,
      proposalData: booking.proposalData ? { ...booking.proposalData, addons, finalPrice } : undefined
    };
    return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
  }),
  requestBookingAddons: async (id, pendingAddons) => {
    // Customer-initiated on the public dashboard. The server allowlists the
    // known add-on keys and bounds the quantities — pricing fields are dropped,
    // since prices are computed staff-side from booking.addons, never from input.
    if (isPublicRoute()) {
      const updated = await requestAddons(id, pendingAddons as Record<string, unknown>);
      applyServerBooking(set, updated);
      return;
    }

    set((state) => {
      const booking = state.bookings.find(b => b.id === id);
      if (!booking) return state;
      const updatedBooking = appendLog({ ...booking, pendingAddons }, 'Add-ons Requested');
      return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
    });
  },
  confirmBookingAddons: (id) => set((state) => {
    const booking = state.bookings.find(b => b.id === id);
    if (!booking || !booking.pendingAddons) return state;
    const addonsPrice = calculateAddonsPrice(booking, booking.pendingAddons);
    const finalPrice = booking.totalPrice + addonsPrice;
    
    const updatedTimeline = syncAddonTimelineItems(booking.timeline || [], booking.pendingAddons, booking.experience, booking.groupSize);

    const updatedBooking = appendLog({ 
      ...booking, 
      addons: booking.pendingAddons, 
      timeline: updatedTimeline,
      pendingAddons: null,
      proposalData: booking.proposalData ? { ...booking.proposalData, addons: booking.pendingAddons, finalPrice } : undefined
    }, 'Add-ons Confirmed');
    return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
  }),
  rejectBookingAddons: (id) => set((state) => {
    const booking = state.bookings.find(b => b.id === id);
    if (!booking || !booking.pendingAddons) return state;
    const updatedBooking = appendLog({ ...booking, pendingAddons: null }, 'Add-ons Rejected');
    return { bookings: state.bookings.map(b => b.id === id ? updatedBooking : b), currentBooking: state.currentBooking?.id === id ? updatedBooking : state.currentBooking };
  })
});
