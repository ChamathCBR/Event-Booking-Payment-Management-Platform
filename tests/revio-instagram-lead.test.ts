import { describe, expect, it } from 'vitest';
import { mergeIncomingRevioBooking, normalizeRevioInstagramLead } from '../api/revio-instagram-lead.utils.js';

const now = new Date('2026-05-17T12:00:00.000Z');

describe('normalizeRevioInstagramLead', () => {
  it('creates a birthday inquiry from a qualified Instagram lead', () => {
    const result = normalizeRevioInstagramLead({
      contact: {
        id: 'contact_123',
        name: 'Sara Ahmed',
        instagram_username: 'sara_party_mum',
        phone: '+971 50 123 4567',
      },
      conversation: {
        id: 'conv_123',
        url: 'https://app.sbccrm.com/conversations/conv_123',
      },
      tags: ['Qualified', 'Birthday', 'Hot Lead'],
      message: {
        text: 'Looking for a birthday party for 12 kids next Saturday at 4pm. Pac-Man would be fun.',
      },
      preferredDate: '20/05/2026',
    }, now);

    expect(result.create).toBe(true);
    expect(result.booking.id).toMatch(/^[A-F0-9]{7}$/);
    expect(result.booking.source).toBe('Instagram');
    expect(result.booking.customer.name).toBe('Sara Ahmed');
    expect(result.booking.customer.telephone).toBe('+971501234567');
    expect(result.booking.eventType).toBe('Birthday');
    expect(result.booking.experience).toBe('Pac-Man Live');
    expect(result.booking.groupSize).toBe(12);
    expect(result.booking.date).toBe('2026-05-20');
    expect(result.booking.time).toBe('16:00');
    expect(result.booking.status).toBe('inquiry');
    expect(result.booking.specialNotes).toContain('Instagram handle: sara_party_mum');
    expect(result.booking.specialNotes).toContain('Revio tags: Qualified, Birthday, Hot Lead');
  });

  it('stores Instagram received time as a full timestamp and reads nested date/time fields', () => {
    const result = normalizeRevioInstagramLead({
      contact: { id: 'contact_nested_date', name: 'Nested Date Lead' },
      conversation: { id: 'conv_nested_date' },
      tags: ['Qualified', 'Corporate'],
      event: { date: '2026-07-04', time: '3:30pm' },
      text: 'Corporate event for 20 guests at Chaos Karts.',
    }, now);

    expect(result.create).toBe(true);
    expect(result.booking.inquiryReceivedDate).toBe('2026-05-17T12:00:00.000Z');
    expect(result.booking.date).toBe('2026-07-04');
    expect(result.booking.time).toBe('15:30');
  });

  it('creates a corporate inquiry from team-building context', () => {
    const result = normalizeRevioInstagramLead({
      contact: { id: 'contact_456', full_name: 'Omar Khan', email: 'omar@example.com' },
      conversation: { id: 'conv_456' },
      tags: ['Qualified', 'Corporate'],
      companyName: 'Acme UAE',
      text: 'We need team building for 30 people at Chaos Karts.',
    }, now);

    expect(result.create).toBe(true);
    expect(result.booking.eventType).toBe('Corporate');
    expect(result.booking.companyName).toBe('Acme UAE');
    expect(result.booking.experience).toBe('Chaos Karts');
    expect(result.booking.groupSize).toBe(30);
    expect(result.booking.customer.email).toBe('omar@example.com');
  });

  it('does not mistake a package question for Pac-Man', () => {
    const result = normalizeRevioInstagramLead({
      contact: { id: 'contact_package', name: 'Package Lead' },
      conversation: {
        id: 'conv_package',
        summary: 'Customer asks for birthday package details at Chaos Karts.',
      },
      tags: ['Qualified', 'Birthday'],
      message: { text: 'Hi, I want to book a birthday event for 10 guests next week.' },
    }, now);

    expect(result.create).toBe(true);
    expect(result.booking.experience).toBe('Chaos Karts');
    expect(result.booking.groupSize).toBe(10);
  });

  it('ignores generic DMs that are not event CRM leads', () => {
    const result = normalizeRevioInstagramLead({
      contact: { id: 'contact_789', username: 'casual_guest' },
      tags: ['Lead'],
      message: { text: 'Hi, where are you located?' },
    }, now);

    expect(result.create).toBe(false);
    expect(result.ignoreReason).toBe('not_event_crm_lead');
  });

  it('uses a stable id for the same Revio conversation', () => {
    const first = normalizeRevioInstagramLead({
      contact: { id: 'contact_same', name: 'Same Person' },
      conversation: { id: 'conv_same' },
      tags: ['Qualified', 'Birthday'],
      text: 'Birthday for 10 kids',
    }, now);

    const second = normalizeRevioInstagramLead({
      contact: { id: 'contact_same', name: 'Same Person' },
      conversation: { id: 'conv_same' },
      tags: ['Qualified', 'Birthday'],
      text: 'Adding my phone number now',
      phone: '+971501111111',
    }, now);

    expect(first.booking.id).toBe(second.booking.id);
  });
});

describe('mergeIncomingRevioBooking', () => {
  it('does not downgrade commercial status on an existing booking', () => {
    const incoming = normalizeRevioInstagramLead({
      contact: { id: 'contact_merge', name: 'Merge Lead' },
      conversation: { id: 'conv_merge' },
      tags: ['Qualified', 'Birthday'],
      text: 'Birthday for 10 kids',
    }, now).booking;

    const existing = {
      ...incoming,
      status: 'proposal sent' as const,
      deposit: 500,
      remainingPayment: 1000,
      customer: { name: 'Merge Lead', email: '', telephone: '' },
      activityLog: [],
    };

    const merged = mergeIncomingRevioBooking(existing, {
      ...incoming,
      customer: { name: 'Merge Lead', email: 'merge@example.com', telephone: '+971500000000' },
    }, now);

    expect(merged.status).toBe('proposal sent');
    expect(merged.deposit).toBe(500);
    expect(merged.customer.email).toBe('merge@example.com');
    expect(merged.customer.telephone).toBe('+971500000000');
    expect(merged.activityLog).toHaveLength(1);
  });
});
