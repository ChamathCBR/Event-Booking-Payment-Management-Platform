import { describe, it, expect } from 'vitest';
import { calculateBookingPricing, PRICING } from '../lib/pricingHelper';

describe('PRICING constants', () => {
  it('has correct base prices', () => {
    expect(PRICING['Chaos Karts']).toBe(330);
    expect(PRICING['Pac-Man Live']).toBe(330);
    expect(PRICING['Hyper Tag']).toBe(180);
    expect(PRICING['Both']).toBe(330);
  });
});

describe('calculateBookingPricing', () => {
  describe('Birthday events', () => {
    it('calculates Chaos Karts birthday (celebrant free)', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Birthday',
        groupSize: 10,
      });
      expect(result.pricePerPerson).toBe(330);
      expect(result.totalPrice).toBe(330 * 9); // 9 billable (celebrant free)
    });

    it('calculates Pac-Man birthday (celebrant free)', () => {
      const result = calculateBookingPricing({
        experience: 'Pac-Man Live',
        eventType: 'Birthday',
        groupSize: 8,
      });
      expect(result.pricePerPerson).toBe(330);
      expect(result.totalPrice).toBe(330 * 7);
    });

    it('calculates Hyper Tag birthday at 190/person (celebrant free)', () => {
      const result = calculateBookingPricing({
        experience: 'Hyper Tag',
        eventType: 'Birthday',
        groupSize: 10,
      });
      expect(result.pricePerPerson).toBe(190);
      expect(result.totalPrice).toBe(190 * 9);
    });

    it('handles group size of 1 (celebrant only, total = 0)', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Birthday',
        groupSize: 1,
      });
      expect(result.totalPrice).toBe(0);
    });
  });

  describe('Corporate events', () => {
    it('returns 0 when no priceSelection provided', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Corporate',
        groupSize: 20,
      });
      // Corporate requires explicit priceSelection — defaults to 0 if missing
      expect(result.pricePerPerson).toBe(0);
      expect(result.totalPrice).toBe(0);
    });

    it('uses priceSelection when provided', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Corporate',
        groupSize: 15,
        priceSelection: '250',
      });
      expect(result.pricePerPerson).toBe(250);
      expect(result.totalPrice).toBe(250 * 15);
    });

    it('uses customPrice when priceSelection is Custom', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Corporate',
        groupSize: 10,
        priceSelection: 'Custom',
        customPrice: 200,
      });
      expect(result.pricePerPerson).toBe(200);
      expect(result.totalPrice).toBe(200 * 10);
    });

    it('does not apply celebrant-free discount', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Corporate',
        groupSize: 10,
        priceSelection: '300',
      });
      expect(result.totalPrice).toBe(300 * 10); // all 10 billable
    });
  });

  describe('Venue Book Out events', () => {
    it('calculates hours x rate', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Venue Book Out',
        groupSize: 50,
        bookedHours: 4,
        pricePerHour: 5000,
      });
      expect(result.totalPrice).toBe(20000);
      expect(result.pricePerPerson).toBe(0);
    });

    it('returns 0 when hours or rate missing', () => {
      const result = calculateBookingPricing({
        experience: 'Chaos Karts',
        eventType: 'Venue Book Out',
        groupSize: 50,
      });
      expect(result.totalPrice).toBe(0);
    });
  });

  describe('fallback behavior', () => {
    it('defaults to 330 for unknown experience', () => {
      const result = calculateBookingPricing({
        experience: 'Unknown Game',
        eventType: 'Birthday',
        groupSize: 5,
      });
      expect(result.pricePerPerson).toBe(330);
      expect(result.totalPrice).toBe(330 * 4);
    });
  });
});
