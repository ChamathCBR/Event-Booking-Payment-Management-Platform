import { describe, it, expect } from 'vitest';
import { generateInvoiceHtml } from '../services/invoice';
import type { Booking } from '../types';

// Minimal booking factory — generateInvoiceHtml only reads a handful of fields,
// so we cast a partial to Booking to keep the fixtures readable.
const makeBooking = (overrides: Partial<Booking> = {}): Booking => ({
  id: 'test123',
  experience: 'Chaos Karts',
  eventType: 'Corporate',
  groupSize: 12,
  totalPrice: 3240,
  customer: { name: 'Acme Co', email: 'a@b.com', telephone: '+971500000000' },
  transactions: [],
  ...overrides,
} as unknown as Booking);

describe('invoice package inclusions', () => {
  it('renders a Package Inclusions section for a Corporate Full Chaos Karts booking', () => {
    const html = generateInvoiceHtml(makeBooking({ corporatePackage: 'Full' }));
    expect(html).toContain('Package Inclusions');
    expect(html).toContain('Karting Sessions');
    expect(html).toContain('Hyper Tag');
    expect(html).toContain('Corporate Room');
    // description copy (mirrors services/email.ts)
    expect(html).toContain('state-of-the-art track');
    expect(html).toContain('exclusive corporate room');
  });

  it('places the inclusions below the "Booking & Payment Terms" footer', () => {
    const html = generateInvoiceHtml(makeBooking({ corporatePackage: 'Full' }));
    const termsIdx = html.indexOf('Booking & Payment Terms');
    const inclusionsIdx = html.indexOf('>Package Inclusions<');
    expect(termsIdx).toBeGreaterThan(-1);
    expect(inclusionsIdx).toBeGreaterThan(termsIdx);
  });

  it('forces the Terms + Inclusions onto a new page via a page break before the Terms', () => {
    const html = generateInvoiceHtml(makeBooking({ corporatePackage: 'Full' }));
    const breakIdx = html.indexOf('page-break-before: always');
    const termsIdx = html.indexOf('Booking & Payment Terms');
    // the page break exists and comes immediately before the Terms block
    expect(breakIdx).toBeGreaterThan(-1);
    expect(breakIdx).toBeLessThan(termsIdx);
    // individual inclusion items are kept off page boundaries
    expect(html).toContain('page-break-inside: avoid');
  });

  it('omits an inclusion that is in excludedInclusions', () => {
    const html = generateInvoiceHtml(
      makeBooking({
        corporatePackage: 'Full',
        proposalData: { excludedInclusions: ['Karting Sessions'] } as Booking['proposalData'],
      })
    );
    expect(html).not.toContain('Karting Sessions');
    expect(html).not.toContain('state-of-the-art track');
    // other inclusions remain
    expect(html).toContain('Hyper Tag');
    expect(html).toContain('Corporate Room');
  });

  it('lists both games for a Corporate Full "Both" booking', () => {
    const html = generateInvoiceHtml(
      makeBooking({ corporatePackage: 'Full', experience: 'Both' })
    );
    expect(html).toContain('Karting Sessions');
    expect(html).toContain('Pac-Man the Live Experience');
  });

  it('renders birthday-flavoured inclusions (Food Package + Private Room)', () => {
    const html = generateInvoiceHtml(
      makeBooking({ eventType: 'Birthday', experience: 'Chaos Karts', groupSize: 10 })
    );
    expect(html).toContain('Food Package');
    expect(html).toContain('Private Room (40 minutes)');
    expect(html).toContain('Balloon Arch');
  });

  it('drops the Corporate Room for School events', () => {
    const html = generateInvoiceHtml(
      makeBooking({ eventType: 'School', corporatePackage: 'Full' })
    );
    expect(html).toContain('Package Inclusions');
    expect(html).toContain('Karting Sessions');
    expect(html).not.toContain('Corporate Room');
  });
});
