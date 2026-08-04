import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/revio-instagram-lead.js';

function createRes() {
  return {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
}

describe('revio-instagram-lead handler', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      WEBHOOK_SECRET: 'test-secret',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'test-anon-key',
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
      EMAIL_USER: '',
      EMAIL_PASS: '',
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = originalEnv;
  });

  it('rejects missing or wrong webhook secrets', async () => {
    const res = createRes();

    await handler({
      method: 'POST',
      headers: {},
      query: {},
      body: { tags: ['Qualified'], message: { text: 'Birthday for 10 kids' } },
    } as any, res as any);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
  });

  it('creates a Supabase booking for a qualified Instagram event lead', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = createRes();

    await handler({
      method: 'POST',
      headers: { 'x-webhook-secret': 'test-secret' },
      query: {},
      body: {
        contact: { id: 'contact_handler', name: 'Handler Test', phone: '+971 50 123 4567' },
        conversation: { id: 'conv_handler' },
        tags: ['Qualified', 'Birthday'],
        message: { text: 'Birthday party for 12 kids at Pac-Man at 4pm' },
        preferredDate: '20/05/2026',
      },
    } as any, res as any);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      action: 'created',
      source: 'Instagram',
      customerName: 'Handler Test',
      eventType: 'Birthday',
      experience: 'Pac-Man Live',
      groupSize: 12,
    });

    expect(String(fetchMock.mock.calls[0][0])).toContain('/rest/v1/bookings?id=eq.');
    const bookingPostCall = fetchMock.mock.calls.find(([url, options]) => (
      String(url) === 'https://example.supabase.co/rest/v1/bookings' && options?.method === 'POST'
    ));
    expect(bookingPostCall).toBeTruthy();
    const insertedRows = JSON.parse(bookingPostCall?.[1].body as string);
    expect(insertedRows[0].source).toBe('Instagram');
    expect(insertedRows[0].customer.telephone).toBe('+971501234567');
    expect(insertedRows[0].activityLog.some((log: any) => log.action === 'First Response Drafted')).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/rest/v1/lead_tasks'))).toBe(true);
  });
});
