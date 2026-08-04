import { describe, it, expect, vi } from 'vitest';

// Mock supabase-admin before importing webhook functions
vi.mock('../lib/supabase-admin.js', () => ({
  supabaseAdmin: {
    from: () => ({
      insert: vi.fn().mockResolvedValue({ error: null })
    })
  }
}));

import handler, {
  parseDate,
  mapExperience,
  calculateTotalPrice,
  cleanTemplateValue,
  extractPayload,
  getFieldValue,
  mapInquirySource,
  buildSpecialNotes,
  buildCanonicalInquiryId,
  generateFirstResponseDraft,
} from '../api/webhook-inquiry.js';

describe('parseDate', () => {
  it('parses DD/MM/YYYY format', () => {
    expect(parseDate('15/03/2026')).toBe('2026-03-15');
  });

  it('parses DD-MM-YYYY format', () => {
    expect(parseDate('05-01-2026')).toBe('2026-01-05');
  });

  it('parses ISO date string', () => {
    expect(parseDate('2026-03-15')).toBe('2026-03-15');
  });

  it('returns null for empty input', () => {
    expect(parseDate('')).toBeNull();
    expect(parseDate(undefined)).toBeNull();
    expect(parseDate(null)).toBeNull();
  });

  it('pads single digit day/month', () => {
    expect(parseDate('5/3/2026')).toBe('2026-03-05');
  });
});

describe('mapExperience', () => {
  it('maps chaos karts variations', () => {
    expect(mapExperience('chaos karts')).toBe('Chaos Karts');
    expect(mapExperience('Chaos Karts Session')).toBe('Chaos Karts');
  });

  it('maps pac-man variations', () => {
    expect(mapExperience('pac-man')).toBe('Pac-Man Live');
    expect(mapExperience('Pacman Live')).toBe('Pac-Man Live');
  });

  it('maps hyper tag variations', () => {
    expect(mapExperience('hyper tag')).toBe('Hyper Tag');
    expect(mapExperience('Hyper Tag UAE')).toBe('Hyper Tag');
  });

  it('maps both', () => {
    expect(mapExperience('both')).toBe('Both');
    expect(mapExperience('Both experiences')).toBe('Both');
  });

  it('defaults to Chaos Karts for unknown', () => {
    expect(mapExperience('something')).toBe('Chaos Karts');
    expect(mapExperience(undefined)).toBe('Chaos Karts');
    expect(mapExperience(null)).toBe('Chaos Karts');
  });
});

describe('cleanTemplateValue', () => {
  it('strips Chatbase template placeholders', () => {
    expect(cleanTemplateValue('{{first_name}}')).toBeUndefined();
    expect(cleanTemplateValue('Hello {{name}}')).toBe('Hello');
  });

  it('returns undefined for empty/whitespace strings', () => {
    expect(cleanTemplateValue('')).toBeUndefined();
    expect(cleanTemplateValue('   ')).toBeUndefined();
  });

  it('passes through normal values', () => {
    expect(cleanTemplateValue('John')).toBe('John');
    expect(cleanTemplateValue(42)).toBe(42);
  });

  it('returns undefined for null/undefined', () => {
    expect(cleanTemplateValue(undefined)).toBeUndefined();
    expect(cleanTemplateValue(null)).toBeUndefined();
  });
});

describe('Revio/Instagram payload extraction', () => {
  it('flattens nested Revio Instagram event data', () => {
    const payload = {
      event: {
        id: 'evt_ig_123',
        channel: 'instagram',
        data: {
          platform: 'instagram',
          content: 'Looking for a birthday party for 12 kids on 14 June at 2pm',
          sender_attendee: {
            attendee_name: 'activegames_test_parent',
          },
          lead: {
            lead_id: 'revio-lead-123',
            full_name: 'Revio Test Parent',
            email: 'revio.test@example.com',
            phone_number: '+971501234567',
            group_size: '12',
            event_date: '2026-06-14',
            preferred_time: '14:00',
            experience: 'Chaos Karts',
          },
        },
      },
    };

    const extracted = extractPayload(payload);

    expect(getFieldValue(extracted, ['lead_id'])).toBe('revio-lead-123');
    expect(getFieldValue(extracted, ['fullName'])).toBe('Revio Test Parent');
    expect(getFieldValue(extracted, ['phoneNumber'])).toBe('+971501234567');
    expect(getFieldValue(extracted, ['groupSize'])).toBe('12');
    expect(mapInquirySource(undefined, payload, extracted)).toBe('Instagram');
  });

  it('flattens Meta lead form field_data arrays', () => {
    const payload = {
      entry: [{
        changes: [{
          value: {
            platform: 'instagram',
            leadgen_id: 'meta-lead-456',
            field_data: [
              { name: 'full_name', values: ['Meta Lead Parent'] },
              { name: 'email', values: ['meta.lead@example.com'] },
              { name: 'phone_number', values: ['+971509998887'] },
              { name: 'number_of_guests', values: ['16'] },
            ],
          },
        }],
      }],
    };

    const extracted = extractPayload(payload);

    expect(getFieldValue(extracted, ['fullName'])).toBe('Meta Lead Parent');
    expect(getFieldValue(extracted, ['email'])).toBe('meta.lead@example.com');
    expect(getFieldValue(extracted, ['numberOfGuests'])).toBe('16');
    expect(mapInquirySource(undefined, payload, extracted)).toBe('Instagram');
  });

  it('uses Revio URL defaults when the webhook body omits source fields', () => {
    expect(mapInquirySource(undefined, {}, { source: 'instagram', platform: 'revio' })).toBe('Instagram');
  });

  it('keeps Google Sheet source separate from Google Search', () => {
    expect(mapInquirySource('Google Sheet', {}, { source: 'Google Sheet' })).toBe('Google Sheet');
    expect(mapInquirySource('Google Search', {}, { source: 'Google Search' })).toBe('Google Search');
  });

  it('keeps conversation context in special notes', () => {
    const payload = {
      event: {
        data: {
          content: 'Customer asked for a corporate event for 20 people next Friday.',
          conversation_summary: 'Needs follow-up on package pricing.',
        },
      },
    };
    const extracted = extractPayload(payload);

    expect(buildSpecialNotes(extracted, payload)).toContain('Customer asked for a corporate event');
    expect(buildSpecialNotes(extracted, payload)).toContain('Needs follow-up on package pricing');
  });

  it('keeps Formspree and sheet textarea details in special notes', () => {
    expect(buildSpecialNotes({
      textarea: 'Customer asked for birthday availability and food options.',
    })).toContain('birthday availability');
  });
});

describe('webhook handler minimal contact support', () => {
  it('creates a visible inquiry from a phone-only Revio payload', async () => {
    process.env.WEBHOOK_SECRET = 'test-secret';
    // getSupabaseConfig() fails closed if these aren't set (no hardcoded
    // fallback in source) — fetch is fully mocked below so these values are
    // never actually used for a real request, they just need to satisfy the
    // "looks like a JWT" check.
    process.env.SUPABASE_URL = 'https://test-fixture.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'ey-test-fixture-service-role-key';
    const originalFetch = global.fetch;
    const fetchMock = vi.fn((url, options) => {
      const method = options?.method || 'GET';
      const urlText = String(url);
      if (urlText.includes('/rest/v1/bookings') && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('[]') });
      }
      return Promise.resolve({ ok: true, status: 201, text: () => Promise.resolve('') });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = {
      method: 'POST',
      headers: {},
      query: { secret: 'test-secret', source: 'instagram', platform: 'revio' },
      body: {
        contact_id: 'revio-phone-only-123',
        phone: '+971501112233',
        message: 'Interested in a birthday event.',
      },
    };
    const res: any = {};
    res.status = vi.fn((code) => {
      res.statusCode = code;
      return res;
    });
    res.json = vi.fn((payload) => {
      res.payload = payload;
      return res;
    });

    await handler(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const bookingInsertCall = fetchMock.mock.calls.find(([url, options]) => (
      String(url).includes('/rest/v1/bookings') && options?.method === 'POST'
    ));
    const insertedBooking = JSON.parse(bookingInsertCall?.[1].body)[0];
    expect(insertedBooking.customer).toEqual({
      name: '+971501112233',
      email: '',
      telephone: '+971501112233',
    });
    expect(insertedBooking.source).toBe('Instagram');
    expect(insertedBooking.specialNotes).toContain('Interested in a birthday event.');

    global.fetch = originalFetch;
    delete process.env.WEBHOOK_SECRET;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });
});

describe('lead dedupe and first response helpers', () => {
  it('dedupes cross-channel leads by customer identity and event date', () => {
    const formspreeId = buildCanonicalInquiryId({
      sourceEventId: 'formspree-123',
      inquirySource: 'Website Form',
      customerEmail: 'Parent@Example.com',
      customerPhone: '+971 50 123 4567',
      customerName: 'Parent',
      eventDate: '2026-06-14',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 12,
      inboundMessage: 'Can we book?',
    });

    const instagramId = buildCanonicalInquiryId({
      sourceEventId: 'ig-999',
      inquirySource: 'Instagram',
      customerEmail: 'parent@example.com',
      customerPhone: '+971501234567',
      customerName: 'Parent',
      eventDate: '2026-06-14',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 12,
      inboundMessage: 'Can we book?',
    });

    expect(formspreeId).toBe(instagramId);
  });

  it('dedupes UAE local phone format against international phone format', () => {
    const localPhoneId = buildCanonicalInquiryId({
      sourceEventId: 'wa-1',
      inquirySource: 'WhatsApp',
      customerEmail: '',
      customerPhone: '050 123 4567',
      customerName: 'Parent',
      eventDate: '2026-06-14',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 12,
      inboundMessage: 'Can we book?',
    });

    const internationalPhoneId = buildCanonicalInquiryId({
      sourceEventId: 'ig-1',
      inquirySource: 'Instagram',
      customerEmail: '',
      customerPhone: '+971 50 123 4567',
      customerName: 'Parent',
      eventDate: '2026-06-14',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 12,
      inboundMessage: 'Can we book?',
    });

    expect(localPhoneId).toBe(internationalPhoneId);
  });

  it('does not dedupe unknown customers only by fallback name', () => {
    const firstUnknown = buildCanonicalInquiryId({
      sourceEventId: 'ig-msg-1',
      inquirySource: 'Instagram',
      customerEmail: '',
      customerPhone: '',
      customerName: 'Unknown Customer (Check Webhook Logs)',
      eventDate: '2026-06-14',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 12,
      inboundMessage: '',
    });

    const secondUnknown = buildCanonicalInquiryId({
      sourceEventId: 'wa-msg-2',
      inquirySource: 'WhatsApp',
      customerEmail: '',
      customerPhone: '',
      customerName: 'Unknown Customer (Check Webhook Logs)',
      eventDate: '2026-06-14',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 12,
      inboundMessage: '',
    });

    expect(firstUnknown).not.toBe(secondUnknown);
  });

  it('keeps provider event ID when there is no stable customer identity', () => {
    const id = buildCanonicalInquiryId({
      sourceEventId: 'ig-msg-1',
      inquirySource: 'Instagram',
      customerEmail: '',
      customerPhone: '',
      customerName: '',
      eventDate: '',
      eventType: 'Birthday',
      experience: 'Chaos Karts',
      groupSize: 1,
      inboundMessage: '',
    });

    expect(id).toBe('INSTAGR');
  });

  it('generates a usable first response draft', () => {
    const draft = generateFirstResponseDraft({
      id: 'lead-1',
      customer: { name: 'Aisha' },
      eventType: 'Birthday',
      date: '2026-06-14',
      time: '14:00',
      groupSize: 12,
    });

    expect(draft).toContain('Aisha');
    expect(draft).toContain('2026-06-14');
    expect(draft).toContain('12 guests');
  });
});

describe('calculateTotalPrice', () => {
  describe('Birthday pricing', () => {
    it('Chaos Karts: 330/person, celebrant free', () => {
      const price = calculateTotalPrice({}, 'Birthday', 'Chaos Karts', 10);
      expect(price).toBe(330 * 9);
    });

    it('Pac-Man Live: 330/person, celebrant free', () => {
      const price = calculateTotalPrice({}, 'Birthday', 'Pac-Man Live', 8);
      expect(price).toBe(330 * 7);
    });

    it('Hyper Tag: 190/person, celebrant free', () => {
      const price = calculateTotalPrice({}, 'Birthday', 'Hyper Tag', 10);
      expect(price).toBe(190 * 9);
    });

    it('group of 1 (celebrant only) = 0', () => {
      const price = calculateTotalPrice({}, 'Birthday', 'Chaos Karts', 1);
      expect(price).toBe(0);
    });

    it('honours explicit pricePerPerson over defaults', () => {
      const price = calculateTotalPrice({ pricePerPerson: 400 }, 'Birthday', 'Chaos Karts', 10);
      expect(price).toBe(400 * 9);
    });

    it('honours explicit totalPrice if provided', () => {
      const price = calculateTotalPrice({ totalPrice: 5000 }, 'Birthday', 'Chaos Karts', 10);
      expect(price).toBe(5000);
    });
  });

  describe('Corporate pricing', () => {
    it('uses default price per person', () => {
      const price = calculateTotalPrice({}, 'Corporate', 'Chaos Karts', 20);
      expect(price).toBe(330 * 20);
    });

    it('uses custom priceSelection', () => {
      const price = calculateTotalPrice({ priceSelection: '250' }, 'Corporate', 'Chaos Karts', 15);
      expect(price).toBe(250 * 15);
    });

    it('uses Custom + customPrice', () => {
      const price = calculateTotalPrice({ priceSelection: 'Custom', customPrice: 200 }, 'Corporate', 'Chaos Karts', 10);
      expect(price).toBe(200 * 10);
    });

    it('no celebrant-free discount', () => {
      const price = calculateTotalPrice({}, 'Corporate', 'Chaos Karts', 10);
      expect(price).toBe(330 * 10);
    });
  });

  describe('Venue Book Out pricing', () => {
    it('calculates hours x rate', () => {
      const price = calculateTotalPrice({ bookedHours: 4, pricePerHour: 5000 }, 'Venue Book Out', 'Chaos Karts', 50);
      expect(price).toBe(20000);
    });

    it('returns 0 when hours/rate missing', () => {
      const price = calculateTotalPrice({}, 'Venue Book Out', 'Chaos Karts', 50);
      expect(price).toBe(0);
    });
  });
});
