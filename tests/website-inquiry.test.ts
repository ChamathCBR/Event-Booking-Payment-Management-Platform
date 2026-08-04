import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { buildBookingFromWebsiteForm } from '../api/website-inquiry.js';

const req = {
  headers: {
    referer: 'https://activegames.ae/birthdays.html',
  },
};

type MockResponse = {
  statusCode: number;
  headers: Record<string, string>;
  payload: unknown;
  ended: boolean;
  status(code: number): MockResponse;
  json(payload: unknown): MockResponse;
  setHeader(key: string, value: string): void;
  end(): MockResponse;
};

function createMockRes(): MockResponse {
  const res: MockResponse = {
    statusCode: 200,
    headers: {},
    payload: undefined,
    ended: false,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.payload = payload;
      return this;
    },
    setHeader(key: string, value: string) {
      this.headers[key] = value;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
  return res;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.SUPABASE_ANON_KEY;
});

describe('buildBookingFromWebsiteForm', () => {
  it('turns an Instagram DM package form into an attributed birthday inquiry', () => {
    const booking = buildBookingFromWebsiteForm({
      'Parent Name': 'Aisha Khan',
      Email: 'aisha@example.com',
      Phone: '+971501234567',
      'Preferred Date': '2026-06-15',
      'Birthday Star Age': '10',
      'Estimated Guests': '12',
      Package: 'Chaos Karts Birthday',
      Message: 'Interested in weekend availability',
      utm_source: 'instagram',
      utm_medium: 'dm',
      utm_campaign: 'revio_birthday_package',
      landing_page: 'https://activegames.ae/birthdays.html?utm_source=instagram&utm_medium=dm&utm_campaign=revio_birthday_package',
    }, req, new Date('2026-05-10T08:00:00Z'));

    expect(booking.id).toMatch(/^[A-F0-9]{7}$/);
    expect(booking.source).toBe('Instagram');
    expect(booking.eventType).toBe('Birthday');
    expect(booking.customer.name).toBe('Aisha Khan');
    expect(booking.customer.telephone).toBe('+971501234567');
    expect(booking.celebrantAge).toBe(10);
    expect(booking.groupSize).toBe(12);
    expect(booking.experience).toBe('Chaos Karts');
    expect(booking.totalPrice).toBe(330 * 11);
    expect(booking.specialNotes).toContain('utm_source: instagram');
    expect(booking.specialNotes).toContain('utm_campaign: revio_birthday_package');
  });

  it('turns paid Meta traffic into a Facebook corporate inquiry with ad IDs saved', () => {
    const booking = buildBookingFromWebsiteForm({
      Name: 'Omar',
      'Work Email': 'omar@example.com',
      Phone: '+971509998888',
      'Company or School': 'Acme Events',
      'Event Type': 'Corporate team building',
      'Group Size': '40',
      'Preferred Date': '2026-06-20',
      Brief: 'Looking for a team activity',
      utm_source: 'meta',
      utm_medium: 'paid_social',
      utm_campaign: 'corporate_leads_june',
      utm_content: 'video_hook_a',
      ad_id: '120245870849270294',
      adset_id: '120245870000000000',
      campaign_id: '120245000000000000',
      landing_page: 'https://activegames.ae/corporate.html?utm_source=meta&utm_medium=paid_social',
    }, req, new Date('2026-05-10T08:00:00Z'));

    expect(booking.source).toBe('Facebook');
    expect(booking.eventType).toBe('Corporate');
    expect(booking.companyName).toBe('Acme Events');
    expect(booking.groupSize).toBe(40);
    expect(booking.totalPrice).toBe(330 * 40);
    expect(booking.specialNotes).toContain('ad_id: 120245870849270294');
    expect(booking.specialNotes).toContain('utm_content: video_hook_a');
  });

  it('accepts the real minimum Revio handoff fields: name and phone only', () => {
    const booking = buildBookingFromWebsiteForm({
      'Parent Name': 'Mariam',
      Phone: '+971501111111',
      utm_source: 'instagram',
      utm_medium: 'dm',
    }, req, new Date('2026-05-10T08:00:00Z'));

    expect(booking.customer.name).toBe('Mariam');
    expect(booking.customer.telephone).toBe('+971501111111');
    expect(booking.customer.email).toBe('');
    expect(booking.source).toBe('Instagram');
    expect(booking.status).toBe('inquiry');
  });

  it('maps Chaos Karts Formspree-style fields into a complete birthday inquiry', () => {
    const booking = buildBookingFromWebsiteForm({
      contact_person: 'Noura Parent',
      phone_number: '501234567',
      email: 'noura@example.com',
      'What do you what to celebrate? ': 'Birthday Celebration',
      number_people: '16',
      date: '2026-06-22',
      textarea: 'Wants party room and food options',
      experience: 'Chaos Karts UAE',
      source: 'Instagram ',
      landing_page: 'https://chaoskarts.ae/party-booking/',
      formspree_form_id: 'mnnqznlr',
      formspree_submitted_at: '2026-05-21T19:00:00Z',
    }, {
      headers: {
        referer: 'https://chaoskarts.ae/party-booking/',
      },
    }, new Date('2026-05-21T19:00:00Z'));

    expect(booking.customer.name).toBe('Noura Parent');
    expect(booking.customer.telephone).toBe('501234567');
    expect(booking.customer.email).toBe('noura@example.com');
    expect(booking.eventType).toBe('Birthday');
    expect(booking.groupSize).toBe(16);
    expect(booking.experience).toBe('Chaos Karts');
    expect(booking.source).toBe('Instagram');
    expect(booking.date).toBe('2026-06-22');
    expect(booking.specialNotes).toContain('Formspree form: mnnqznlr');
    expect(booking.specialNotes).toContain('Message: Wants party room and food options');
    expect(booking.specialNotes).toContain('landing_page: https://chaoskarts.ae/party-booking/');
  });

  it('stores automated website received time as a full timestamp and accepts event date aliases', () => {
    const booking = buildBookingFromWebsiteForm({
      Name: 'Ali Corporate',
      Phone: '+971501234000',
      Event_Date: '2026-07-03',
      Event_Time: '15:30',
      Experience: 'Chaos Karts',
      'Event Type': 'Corporate',
      'Group Size': '18',
    }, req, new Date('2026-05-21T21:13:29.232Z'));

    expect(booking.inquiryReceivedDate).toBe('2026-05-21T21:13:29.232Z');
    expect(booking.date).toBe('2026-07-03');
    expect(booking.time).toBe('15:30');
  });
});

describe('website-inquiry handler', () => {
  it('allows activegames.ae browser preflight for background CRM capture', async () => {
    const res = createMockRes();
    await handler({
      method: 'OPTIONS',
      headers: {
        origin: 'https://activegames.ae',
        accept: 'application/json',
      },
      body: {},
    }, res);

    expect(res.statusCode).toBe(204);
    expect(res.headers['Access-Control-Allow-Origin']).toBe('https://activegames.ae');
    expect(res.headers['Access-Control-Allow-Methods']).toContain('POST');
  });

  it('creates a CRM inquiry when a website form submits only name and phone', async () => {
    process.env.SUPABASE_ANON_KEY = 'test-key';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: vi.fn().mockResolvedValue(''),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = createMockRes();
    await handler({
      method: 'POST',
      headers: {
        origin: 'https://activegames.ae',
        accept: 'application/json',
        referer: 'https://activegames.ae/birthdays.html?utm_source=instagram&utm_medium=dm',
      },
      body: {
        'Parent Name': 'Mariam',
        Phone: '+971501111111',
        utm_source: 'instagram',
        utm_medium: 'dm',
        utm_campaign: 'revio_birthday_package',
      },
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload).toMatchObject({
      success: true,
      action: 'created',
      source: 'Instagram',
      eventType: 'Birthday',
    });
    expect(res.headers['Access-Control-Allow-Origin']).toBe('https://activegames.ae');
    const bookingPostCall = fetchMock.mock.calls.find(([url, request]) => (
      String(url).includes('/rest/v1/bookings') && request?.method === 'POST'
    ));
    expect(bookingPostCall).toBeTruthy();
    const request = bookingPostCall?.[1];
    const inserted = JSON.parse(request.body)[0];
    expect(inserted.customer.name).toBe('Mariam');
    expect(inserted.customer.telephone).toBe('+971501111111');
    expect(inserted.customer.email).toBe('');
    expect(inserted.source).toBe('Instagram');
    expect(inserted.activityLog.some((log: any) => log.action === 'First Response Drafted')).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/rest/v1/lead_tasks'))).toBe(true);
  });

  it('creates a CRM inquiry from a Formspree webhook payload', async () => {
    process.env.SUPABASE_ANON_KEY = 'test-key';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: vi.fn().mockResolvedValue(''),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = createMockRes();
    await handler({
      method: 'POST',
      headers: {
        accept: 'application/json',
      },
      body: {
        form: 'mnnqznlr',
        keys: ['contact_person', 'phone_number', 'email'],
        submission: {
          _date: '2026-05-21T19:00:00Z',
          contact_person: 'Omar Chaos',
          phone_number: '509998888',
          email: 'omar-chaos@example.com',
          'What do you what to celebrate? ': 'Corporate Event',
          number_people: '40',
          date: '2026-06-23',
          textarea: 'Corporate team-building inquiry from Chaos Karts',
          experience: 'Chaos Karts UAE',
          source: 'Google Search',
          landing_page: 'https://chaoskarts.ae/corporate-events/',
        },
      },
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload).toMatchObject({
      success: true,
      action: 'created',
      source: 'Google Search',
      eventType: 'Corporate',
    });
    const bookingPostCall = fetchMock.mock.calls.find(([url, request]) => (
      String(url).includes('/rest/v1/bookings') && request?.method === 'POST'
    ));
    expect(bookingPostCall).toBeTruthy();
    const request = bookingPostCall?.[1];
    const inserted = JSON.parse(request.body)[0];
    expect(inserted.customer.name).toBe('Omar Chaos');
    expect(inserted.customer.telephone).toBe('509998888');
    expect(inserted.eventType).toBe('Corporate');
    expect(inserted.groupSize).toBe(40);
    expect(inserted.date).toBe('2026-06-23');
    expect(inserted.specialNotes).toContain('Formspree form: mnnqznlr');
    expect(inserted.specialNotes).toContain('Message: Corporate team-building inquiry from Chaos Karts');
  });
});
