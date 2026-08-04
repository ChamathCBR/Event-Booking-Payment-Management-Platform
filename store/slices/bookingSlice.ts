import { Slice, BookingSlice } from '../types';
import { Booking } from '../../types';
import { calculateBookingPricing } from '../../lib/pricingHelper';
import { FIRST_RESPONSE_SLA_MINUTES, FOLLOW_UP_AFTER_HOURS } from '../../lib/leadOps';
import { buildReplyQualityCheck, generateFirstResponseDraft } from '../../lib/leadMessaging';
import { getLocalDateString, appendLog, isCorporateEvent, isSchoolEvent, isPublicRoute, applyServerBooking } from '../shared';
import { sendConfirmationEmail } from '../../services/email';
import { authFetch } from '../../lib/authFetch';
import { respondToProposal } from '../../lib/publicApi';

const getCustomerName = (data: { name?: string; email?: string; telephone?: string }) => {
  return data.name?.trim() || data.email?.trim() || data.telephone?.trim() || 'Unknown Customer';
};

export const createBookingSlice: Slice<BookingSlice> = (set, get) => ({
  bookings: [],
  currentBooking: null,
  selectedBookingId: null,
  createBooking: (data) => {
    const { pricePerPerson, totalPrice } = calculateBookingPricing({
      experience: data.experience,
      eventType: data.eventType,
      groupSize: data.groupSize,
      priceSelection: data.priceSelection,
      customPrice: data.customPrice,
      bookedHours: data.bookedHours,
      pricePerHour: data.pricePerHour,
      hasCustomBirthdayPrice: data.hasCustomBirthdayPrice,
    });
    const today = getLocalDateString();
    const receivedAt = data.inquiryReceivedDate && data.inquiryReceivedDate !== today
      ? data.inquiryReceivedDate
      : new Date().toISOString();
    let newBooking: Booking = {
      id: Array.from({ length: 7 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 36)]).join(''),
      createdAt: new Date().toISOString(),
      customer: { name: getCustomerName(data), email: data.email, telephone: data.telephone },
      ...data,
      inquiryReceivedDate: receivedAt,
      companyName: isCorporateEvent(data) || isSchoolEvent(data) ? data.companyName : undefined,
      companyAddress: isCorporateEvent(data) || isSchoolEvent(data) ? data.companyAddress : undefined,
      trnNumber: isCorporateEvent(data) || isSchoolEvent(data) ? data.trnNumber : undefined,
      corporateNotes: isCorporateEvent(data) || isSchoolEvent(data) ? data.corporateNotes : undefined,
      corporatePackage: isCorporateEvent(data) || isSchoolEvent(data) ? data.corporatePackage : undefined,
      priceSelection: isCorporateEvent(data) || isSchoolEvent(data) ? data.priceSelection : undefined,
      venueBookingName: data.eventType === 'Venue Book Out' ? data.venueBookingName : undefined,
      venueBookingType: data.eventType === 'Venue Book Out' ? data.venueBookingType : undefined,
      bookedHours: data.eventType === 'Venue Book Out' && typeof data.bookedHours === 'number' ? data.bookedHours : undefined,
      pricePerHour: data.eventType === 'Venue Book Out' && typeof data.pricePerHour === 'number' ? data.pricePerHour : undefined,
      pricePerPerson: (data.eventType !== 'Venue Book Out') ? pricePerPerson : undefined,
      totalPrice,
      status: 'inquiry',
      timeline: [],
      addons: data.addons
    };
    newBooking = appendLog(newBooking, 'Booking Created', 'Via Dashboard');
    newBooking = appendLog(newBooking, 'Inbound Customer Message', data.specialNotes || 'No message body captured', 'System');
    const replyDraft = generateFirstResponseDraft(newBooking);
    const qualityCheck = buildReplyQualityCheck(data.specialNotes, replyDraft);
    const parsedReceivedAt = new Date(receivedAt);
    const dueBase = Number.isNaN(parsedReceivedAt.getTime()) ? new Date() : parsedReceivedAt;
    const firstResponseDueAt = new Date(dueBase.getTime() + FIRST_RESPONSE_SLA_MINUTES * 60 * 1000).toISOString();
    newBooking = appendLog(newBooking, 'First Response Drafted', replyDraft, 'System');
    newBooking = appendLog(
      newBooking,
      'Reply Quality Check',
      qualityCheck.reviewReasons.length > 0 ? qualityCheck.reviewReasons.join('; ') : 'Draft covers the captured inquiry fields. Staff review recommended before sending.',
      'System'
    );
    newBooking = appendLog(newBooking, 'First Response SLA Started', `Contact by ${firstResponseDueAt}`, 'System');
    set((state) => ({ bookings: [newBooking, ...state.bookings], currentBooking: newBooking, isModalOpen: false }));
    get().setView('dashboard');
  },
  updateBookingDetails: (id, data) => set((state) => {
    const { pricePerPerson, totalPrice } = calculateBookingPricing({
      experience: data.experience, eventType: data.eventType, groupSize: data.groupSize,
      priceSelection: data.priceSelection, customPrice: data.customPrice,
      bookedHours: data.bookedHours, pricePerHour: data.pricePerHour,
      hasCustomBirthdayPrice: data.hasCustomBirthdayPrice,
    });
    const originalBooking = state.bookings.find(b => b.id === id);
    const shouldResetTimeline = originalBooking && (
      originalBooking.groupSize !== data.groupSize || originalBooking.experience !== data.experience ||
      originalBooking.eventType !== data.eventType || originalBooking.date !== data.date ||
      originalBooking.time !== data.time
    );
    const update = (b: Booking): Booking => {
      const { name, email, telephone, inquiryReceivedDate, customPrice, ...restData } = data as any;
      return {
        ...b,
        customer: { name: getCustomerName(data), email: data.email, telephone: data.telephone },
        ...restData,
        inquiryReceivedDate: inquiryReceivedDate || b.inquiryReceivedDate || b.createdAt || getLocalDateString(),
        companyName: isCorporateEvent(data) || isSchoolEvent(data) ? data.companyName : undefined,
        companyAddress: isCorporateEvent(data) || isSchoolEvent(data) ? data.companyAddress : undefined,
        trnNumber: isCorporateEvent(data) || isSchoolEvent(data) ? data.trnNumber : undefined,
        corporateNotes: isCorporateEvent(data) || isSchoolEvent(data) ? data.corporateNotes : undefined,
        corporatePackage: isCorporateEvent(data) || isSchoolEvent(data) ? data.corporatePackage : undefined,
        priceSelection: isCorporateEvent(data) || isSchoolEvent(data) ? data.priceSelection : undefined,
        venueBookingName: data.eventType === 'Venue Book Out' ? data.venueBookingName : undefined,
        venueBookingType: data.eventType === 'Venue Book Out' ? data.venueBookingType : undefined,
        bookedHours: data.eventType === 'Venue Book Out' && typeof data.bookedHours === 'number' ? data.bookedHours : undefined,
        pricePerHour: data.eventType === 'Venue Book Out' && typeof data.pricePerHour === 'number' ? data.pricePerHour : undefined,
        pricePerPerson: (data.eventType !== 'Venue Book Out') ? pricePerPerson : undefined,
        totalPrice, timeline: shouldResetTimeline ? [] : b.timeline, addons: data.addons
      };
    };
    if (!originalBooking) return {};
    const updatedObject = appendLog(update(originalBooking), 'Booking Details Updated');
    const updatedBookings = state.bookings.map(b => b.id === id ? updatedObject : b);
    const updatedCurrent = state.currentBooking?.id === id ? updatedObject : state.currentBooking;
    return { bookings: updatedBookings, currentBooking: updatedCurrent, isModalOpen: false };
  }),
  updateBookingTime: (id, time) => set((state) => {
    const bookingIndex = state.bookings.findIndex(b => b.id === id);
    if (bookingIndex !== -1) {
      const updatedBookings = state.bookings.map((b, index) => index === bookingIndex ? { ...b, time } : b);
      const updatedCurrent = state.currentBooking?.id === id ? { ...state.currentBooking, time } : state.currentBooking;
      return { bookings: updatedBookings, currentBooking: updatedCurrent };
    }
    return {};
  }),
  selectBooking: (id) => {
    set((state) => ({ selectedBookingId: id, currentBooking: state.bookings.find(b => b.id === id) || null }));
    get().setView('proposal');
  },
  markProposalSent: (id) => set((state) => {
    const withProposalSent = (booking: Booking) => {
      const followUpDueAt = new Date(Date.now() + FOLLOW_UP_AFTER_HOURS * 60 * 60 * 1000).toISOString();
      return appendLog(
        appendLog({ ...booking, status: 'proposal sent' as const }, 'Proposal Sent'),
        'Follow-up Task Scheduled',
        `Follow up after silence due ${followUpDueAt}`,
        'System'
      );
    };
    const updatedBookings = state.bookings.map(b => b.id === id ? withProposalSent(b) : b);
    const updatedCurrent = state.currentBooking?.id === id ? withProposalSent(state.currentBooking) : state.currentBooking;
    return { bookings: updatedBookings, currentBooking: updatedCurrent };
  }),
  confirmBooking: async (id, skipEmail = false) => {
    // Customer confirming from a proposal link. The server enforces the status
    // transition (it will not downgrade a paid booking), stamps confirmedDate,
    // and sends the confirmation email itself — so it still goes out if the
    // customer closes the tab, and the email block below is skipped entirely.
    if (isPublicRoute()) {
      const updated = await respondToProposal(id, 'confirm');
      applyServerBooking(set, updated);
      return;
    }

    // Get the booking BEFORE updating state, to check if it was already confirmed
    const bookingBeforeUpdate = get().bookings.find(b => b.id === id);
    const wasAlreadyConfirmed = bookingBeforeUpdate?.status === 'confirmed';

    // Update state synchronously
    set((state) => {
      const today = getLocalDateString();
      const booking = state.bookings.find(b => b.id === id);
      const paymentDates = (booking?.transactions || []).filter(tx => tx.type === 'payment' && tx.date).map(tx => tx.date.substring(0, 10)).sort();
      const confirmDate = paymentDates.length > 0 ? paymentDates[0] : today;
      const updatedBookings = state.bookings.map(b => b.id === id ? appendLog({ ...b, status: 'confirmed' as const, confirmedDate: confirmDate }, 'Booking Confirmed') : b);
      const updatedCurrent = state.currentBooking?.id === id ? appendLog({ ...state.currentBooking, status: 'confirmed' as const, confirmedDate: confirmDate }, 'Booking Confirmed') : state.currentBooking;
      return { bookings: updatedBookings, currentBooking: updatedCurrent };
    });

    // Fire-and-forget: send confirmation email if this is the first confirmation
    if (!skipEmail && !wasAlreadyConfirmed && bookingBeforeUpdate?.customer?.email) {
      console.log('[confirmBooking] Sending confirmation email to:', bookingBeforeUpdate.customer.email);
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
            console.log('[confirmBooking] ✅ Confirmation email sent successfully');
          } else {
            console.error('[confirmBooking] ❌ Email API returned:', res.status);
          }
        })
        .catch(err => console.error('[confirmBooking] ❌ Email send error:', err));
    }
  },
  declineBooking: async (id, reason, feedback) => {
    // The server 409s a decline of an already-confirmed booking, so a
    // link-holder cannot cancel an event that has been paid for.
    if (isPublicRoute()) {
      const updated = await respondToProposal(id, 'decline', reason, feedback);
      applyServerBooking(set, updated);
      return;
    }

    set((state) => {
      const today = getLocalDateString();
      const updatedBookings = state.bookings.map(b => b.id === id ? appendLog({ ...b, status: 'declined' as const, declineReason: reason, declineFeedback: feedback, declinedDate: today }, 'Booking Declined', reason) : b);
      const updatedCurrent = state.currentBooking?.id === id ? appendLog({ ...state.currentBooking, status: 'declined' as const, declineReason: reason, declineFeedback: feedback, declinedDate: today }, 'Booking Declined', reason) : state.currentBooking;
      return { bookings: updatedBookings, currentBooking: updatedCurrent };
    });
  },
  cancelBooking: (id, reason, feedback) => set((state) => {
    const today = getLocalDateString();
    const updatedBookings = state.bookings.map(b => b.id === id ? appendLog({ ...b, status: 'cancelled' as const, declineReason: reason, declineFeedback: feedback, declinedDate: today }, 'Booking Cancelled', reason) : b);
    const updatedCurrent = state.currentBooking?.id === id ? appendLog({ ...state.currentBooking, status: 'cancelled' as const, declineReason: reason, declineFeedback: feedback, declinedDate: today }, 'Booking Cancelled', reason) : state.currentBooking;
    return { bookings: updatedBookings, currentBooking: updatedCurrent };
  }),
  reinstateBooking: (id) => set((state) => {
    const updatedBookings = state.bookings.map(b => {
      if (b.id === id) {
        return appendLog({ 
          ...b, 
          status: 'inquiry' as const,
          declineReason: null as any,
          declineFeedback: null as any,
          declinedDate: null as any
        }, 'Booking Reinstated', 'Booking was reinstated to inquiry status');
      }
      return b;
    });
    let updatedCurrent = state.currentBooking;
    if (state.currentBooking?.id === id) {
      updatedCurrent = appendLog({ 
        ...state.currentBooking, 
        status: 'inquiry' as const,
        declineReason: null as any,
        declineFeedback: null as any,
        declinedDate: null as any
      }, 'Booking Reinstated', 'Booking was reinstated to inquiry status');
    }
    return { bookings: updatedBookings, currentBooking: updatedCurrent };
  }),
  importBookings: (newBookings) => set((state) => ({ bookings: [...newBookings, ...state.bookings] })),
  removeBookings: (ids) => set((state) => ({ bookings: state.bookings.filter(b => !ids.includes(b.id)), currentBooking: state.currentBooking && ids.includes(state.currentBooking.id) ? null : state.currentBooking, selectedBookingId: state.selectedBookingId && ids.includes(state.selectedBookingId) ? null : state.selectedBookingId })),
  resetBooking: () => set({ currentBooking: null, selectedBookingId: null }),
  saveProposalData: (bookingId, proposalData) => set((state) => {
    const updatedBookings = state.bookings.map(b => b.id === bookingId ? appendLog({ ...b, proposalData }, 'Proposal Configuration Updated') : b);
    const currentBooking = state.currentBooking?.id === bookingId ? appendLog({ ...state.currentBooking, proposalData }, 'Proposal Configuration Updated') : state.currentBooking;
    return { bookings: updatedBookings, currentBooking };
  }),
  injectBooking: (booking) => set((state) => {
    const exists = state.bookings.some(b => b.id === booking.id);
    if (exists) return {};
    return { bookings: [booking, ...state.bookings] };
  }),
  addActivityLog: (bookingId, action, details) => set((state) => {
    const booking = state.bookings.find(b => b.id === bookingId);
    if (!booking) return state;
    const updatedBooking = appendLog(booking, action, details);
    const currentBooking = state.currentBooking?.id === bookingId ? updatedBooking : state.currentBooking;
    return { bookings: state.bookings.map(b => b.id === bookingId ? updatedBooking : b), currentBooking };
  }),
  updateExcludedInclusions: (bookingId, inclusions) => set((state) => {
    const updatedBookings = state.bookings.map(b => {
      if (b.id !== bookingId) return b;
      const pd = b.proposalData || { addons: b.addons || { extraRace: 0, goodieBags: 0, photographer: 0 }, finalPrice: b.totalPrice, checkoutUrl: '' };
      return appendLog({ ...b, proposalData: { ...pd, excludedInclusions: inclusions } }, 'Package Inclusions Updated');
    });
    const currentBooking = state.currentBooking?.id === bookingId ? updatedBookings.find(b => b.id === bookingId) : state.currentBooking;
    return { bookings: updatedBookings, currentBooking };
  }),
});
