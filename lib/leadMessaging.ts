import { Booking } from '../types';

export interface ReplyQualityCheck {
  confidence: 'staff_review' | 'needs_review';
  reviewReasons: string[];
}

export const generateFirstResponseDraft = (booking: Pick<Booking, 'customer' | 'date' | 'time' | 'eventType' | 'groupSize'>): string => {
  const customerName = booking.customer?.name || 'there';
  const eventDate = booking.date ? ` for ${booking.date}` : '';
  const eventTime = booking.time ? ` at ${booking.time}` : '';
  const eventDetails = `${booking.eventType || 'event'}${eventDate}${eventTime}`.trim();
  const pax = booking.groupSize ? ` for ${booking.groupSize} guests` : '';

  return [
    `Hi ${customerName}, thanks for reaching out to Active Games.`,
    `We received your ${eventDetails}${pax}.`,
    'The team will check availability and send the best package options shortly.',
    'If there is a preferred time, budget, or any special request, please send it through so we can include it in the proposal.',
  ].join(' ');
};

export const buildReplyQualityCheck = (inboundMessage: string | undefined, draftResponse: string): ReplyQualityCheck => {
  const message = String(inboundMessage || '');
  const questionCount = (message.match(/\?/g) || []).length;
  const missingCustomerMessage = !message.trim();
  const shortDraft = draftResponse.trim().length < 80;

  const reviewReasons: string[] = [];
  if (questionCount > 0) reviewReasons.push(`${questionCount} customer question(s) need staff review`);
  if (missingCustomerMessage) reviewReasons.push('No customer message captured');
  if (shortDraft) reviewReasons.push('Draft response is too short');

  return {
    confidence: reviewReasons.length === 0 ? 'staff_review' : 'needs_review',
    reviewReasons,
  };
};
