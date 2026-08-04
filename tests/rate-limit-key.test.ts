import { describe, it, expect, vi } from 'vitest';

// server/app.js builds Supabase/Stripe/Gemini clients at import time.
vi.mock('../lib/supabase-admin.js', () => ({ supabaseAdmin: null }));
vi.mock('../lib/send-confirmation-email.js', () => ({
  sendServerConfirmationEmail: vi.fn(),
}));

import { clientKey } from '../server/app.js';

const req = (headers: Record<string, string> = {}, ip?: string, socketIp?: string) =>
  ({ headers, ip, socket: { remoteAddress: socketIp } }) as any;

describe('clientKey — rate limiter identity', () => {
  it('keys on Vercel x-real-ip when present', () => {
    expect(clientKey(req({ 'x-real-ip': '203.0.113.7' }))).toContain('203.0.113.7');
  });

  // The actual production bug: without this, every visitor behind Vercel's proxy
  // shared one bucket, so strictLimiter's 10/min applied globally.
  it('gives DIFFERENT keys to different clients', () => {
    const a = clientKey(req({ 'x-real-ip': '203.0.113.7' }));
    const b = clientKey(req({ 'x-real-ip': '198.51.100.4' }));
    expect(a).not.toBe(b);
  });

  it('gives the SAME key to repeat requests from one client', () => {
    expect(clientKey(req({ 'x-real-ip': '203.0.113.7' })))
      .toBe(clientKey(req({ 'x-real-ip': '203.0.113.7' })));
  });

  // x-forwarded-for is client-prependable; x-real-ip is overwritten by Vercel.
  it('ignores a spoofed x-forwarded-for and trusts x-real-ip', () => {
    const spoofed = clientKey(
      req({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '1.2.3.4, 203.0.113.7' }),
    );
    const clean = clientKey(req({ 'x-real-ip': '203.0.113.7' }));
    expect(spoofed).toBe(clean);
    expect(spoofed).not.toContain('1.2.3.4');
  });

  it('falls back to req.ip for local dev, where x-real-ip is absent', () => {
    expect(clientKey(req({}, '127.0.0.1'))).toContain('127.0.0.1');
  });

  it('falls back to the socket address when req.ip is undefined', () => {
    expect(clientKey(req({}, undefined, '10.0.0.5'))).toContain('10.0.0.5');
  });

  it('returns a stable placeholder rather than throwing when nothing is available', () => {
    expect(clientKey(req({}))).toBe('unknown');
  });

  it('ignores a blank x-real-ip instead of keying every client to empty string', () => {
    expect(clientKey(req({ 'x-real-ip': '   ' }, '127.0.0.1'))).toContain('127.0.0.1');
  });

  // Without IPv6 normalisation a client rotating inside its own /64 gets a new
  // bucket per request and bypasses the limiter.
  it('collapses IPv6 addresses in the same /64 to one key', () => {
    const a = clientKey(req({ 'x-real-ip': '2001:db8:1234:5678:aaaa:bbbb:cccc:dddd' }));
    const b = clientKey(req({ 'x-real-ip': '2001:db8:1234:5678:1111:2222:3333:4444' }));
    expect(a).toBe(b);
  });

  it('still separates IPv6 clients in different /64s', () => {
    const a = clientKey(req({ 'x-real-ip': '2001:db8:1234:5678::1' }));
    const b = clientKey(req({ 'x-real-ip': '2001:db8:9999:8888::1' }));
    expect(a).not.toBe(b);
  });
});
