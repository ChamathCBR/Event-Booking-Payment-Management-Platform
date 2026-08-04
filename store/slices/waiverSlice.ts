import { Slice, WaiverSlice } from '../types';
import { appendLog, isPublicRoute, applyServerBooking } from '../shared';
import { submitWaiver } from '../../lib/publicApi';

export const createWaiverSlice: Slice<WaiverSlice> = (set) => ({
  addWaiver: async (bookingId, waiver) => {
    // A customer signing at the venue has only the anon key, which cannot write
    // to `bookings`. The server validates the waiver, stamps its id/signedAt,
    // and appends it — touching only waivers + activityLog, never the full row.
    // Throws on failure so ClientWaiverView can show the error instead of
    // displaying a success screen over a write that never happened.
    if (isPublicRoute()) {
      const updated = await submitWaiver(bookingId, waiver);
      applyServerBooking(set, updated);
      return;
    }

    set((state) => {
      const bookings = state.bookings.map(b =>
        b.id === bookingId ? appendLog({ 
          ...b, 
          waivers: [...(b.waivers || []), waiver]
        }, 'Waiver Added', `Waiver signed by ${waiver.firstName} ${waiver.lastName}`) : b
      );
      const currentBooking = state.currentBooking?.id === bookingId
        ? appendLog({ 
            ...state.currentBooking, 
            waivers: [...(state.currentBooking.waivers || []), waiver]
          }, 'Waiver Added', `Waiver signed by ${waiver.firstName} ${waiver.lastName}`)
        : state.currentBooking;
      return { bookings, currentBooking };
    });
  },
  toggleWaiverDeleted: (bookingId, waiverId, isDeleted) => {
    set((state) => {
      const booking = state.bookings.find(b => b.id === bookingId);
      if (!booking) return state;
      const updatedWaivers = (booking.waivers || []).map(w => w.id === waiverId ? { ...w, isDeleted } : w);
      const waiver = booking.waivers?.find(w => w.id === waiverId);
      const waiverName = waiver ? `${waiver.firstName} ${waiver.lastName}` : 'Unknown';
      const actionLog = isDeleted ? 'Waiver Deleted' : 'Waiver Restored';
      const updatedBooking = appendLog({ ...booking, waivers: updatedWaivers }, actionLog, `Waiver for ${waiverName} was ${isDeleted ? 'deleted' : 'restored'}`);
      return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking };
    });
  },
  toggleWaiverAttendance: (bookingId, waiverId, attended) => {
    set((state) => {
      const booking = state.bookings.find(b => b.id === bookingId);
      if (!booking) return state;
      const updatedWaivers = (booking.waivers || []).map(w => w.id === waiverId ? { ...w, attended } : w);
      const waiver = booking.waivers?.find(w => w.id === waiverId);
      const waiverName = waiver ? `${waiver.firstName} ${waiver.lastName}` : 'Unknown';
      const actionLog = `Attendance ${attended ? 'Logged' : 'Removed'}`;
      const updatedBooking = appendLog({ ...booking, waivers: updatedWaivers }, actionLog, `Attendance ${attended ? 'confirmed' : 'removed'} for ${waiverName}'s waiver`);
      return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking: state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking };
    });
  }
});
