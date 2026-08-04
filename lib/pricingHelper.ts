export const PRICING: Record<string, number> = {
  'Chaos Karts': 330,
  'Pac-Man Live': 330,
  'Hyper Tag': 180,
  'Both': 330
};

export interface PricingResult {
  pricePerPerson: number;
  totalPrice: number;
}

import { isBirthdayEvent, isCorporateEvent, isSchoolEvent } from '../store/shared';

export const calculateBookingPricing = (data: {
  experience: string;
  eventType: string;
  groupSize: number;
  priceSelection?: string;
  customPrice?: number | string;
  bookedHours?: number | string;
  pricePerHour?: number | string;
  venueBookingType?: string;
  hasCustomBirthdayPrice?: boolean;
}): PricingResult => {
  let pricePerPerson = PRICING[data.experience] || 330;

  if (isBirthdayEvent(data as any) && data.hasCustomBirthdayPrice && data.customPrice !== undefined && data.customPrice !== '') {
    pricePerPerson = Number(data.customPrice);
  } else if (isBirthdayEvent(data as any) && data.experience === 'Hyper Tag') {
    pricePerPerson = 190;
  }

  let totalPrice = 0;

  if (isCorporateEvent(data as any) || isSchoolEvent(data as any)) {
    if (data.priceSelection === 'Custom' && data.customPrice !== undefined && data.customPrice !== '') {
      pricePerPerson = Number(data.customPrice);
    } else if (data.priceSelection !== 'Custom') {
      pricePerPerson = parseInt(data.priceSelection || '0') || 0;
    }
    totalPrice = pricePerPerson * data.groupSize;
  }
  else if (data.eventType === 'Venue Book Out') {
    const hours = Number(data.bookedHours) || 0;
    const rate = Number(data.pricePerHour) || 0;
    totalPrice = hours * rate;
    pricePerPerson = 0;
  }
  else {
    const billableCount = isBirthdayEvent(data as any) ? Math.max(0, data.groupSize - 1) : data.groupSize;
    totalPrice = pricePerPerson * billableCount;
  }

  return { pricePerPerson, totalPrice };
};
