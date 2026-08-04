import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  dataUrlToBytes,
  buildSignaturePath,
  newSignatureToken,
  WAIVER_SIGNATURE_BUCKET,
} from '../lib/waiverSignature';

// A 1x1 transparent PNG, 70 bytes decoded.
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('WAIVER_SIGNATURE_BUCKET', () => {
  it('is the bucket created by the storage migration', () => {
    expect(WAIVER_SIGNATURE_BUCKET).toBe('waiver-signatures');
  });
});

describe('dataUrlToBytes', () => {
  it('decodes a base64 PNG data URL to its bytes', () => {
    const bytes = dataUrlToBytes(TINY_PNG);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(70);
  });

  it('decodes to a real PNG magic number', () => {
    const bytes = dataUrlToBytes(TINY_PNG);
    // PNG signature: 89 50 4E 47
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('throws on a non-data-URL string', () => {
    expect(() => dataUrlToBytes('https://example.com/sig.png')).toThrow();
  });

  it('throws on a non-base64 data URL', () => {
    expect(() => dataUrlToBytes('data:image/png,rawtext')).toThrow();
  });

  it('throws on empty input', () => {
    expect(() => dataUrlToBytes('')).toThrow();
  });
});

describe('buildSignaturePath', () => {
  it('builds <bookingId>/<waiverId>-<token>.png', () => {
    expect(buildSignaturePath('5k018i', 'wv-123-abc', 'tok12345')).toBe(
      '5k018i/wv-123-abc-tok12345.png',
    );
  });

  it('strips path traversal and unsafe characters from the booking id', () => {
    const path = buildSignaturePath('../../etc/passwd', 'wv-1', 'tok12345');
    expect(path).not.toContain('..');
    expect(path).toBe('etcpasswd/wv-1-tok12345.png');
  });

  it('strips unsafe characters from the waiver id', () => {
    expect(buildSignaturePath('bk1', 'wv/../1', 'tok12345')).toBe('bk1/wv1-tok12345.png');
  });

  it('falls back to a placeholder segment when an id sanitizes to empty', () => {
    expect(buildSignaturePath('///', '???', 'tok12345')).toBe('unknown/waiver-tok12345.png');
  });

  it('always ends in .png', () => {
    expect(buildSignaturePath('bk1', 'wv1', 'tok12345').endsWith('.png')).toBe(true);
  });
});

describe('buildSignaturePath vs. the storage RLS name constraint', () => {
  // Must stay identical to the `name ~ '...'` regex in the INSERT policy in
  // supabase/migrations/20260802000000_waiver_signatures_storage.sql.
  // A path the policy rejects is an upload that silently falls back to a data
  // URL forever, so these two must be changed together.
  const RLS_NAME_REGEX = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+-[a-z0-9]{8}\.png$/;

  it('generates paths the storage policy accepts', () => {
    const path = buildSignaturePath('5k018i', 'wv-1754126400000-abc123def', newSignatureToken());
    expect(path).toMatch(RLS_NAME_REGEX);
  });

  it('generates acceptable paths even when ids need sanitizing', () => {
    const path = buildSignaturePath('../../etc/passwd', 'wv/../1', newSignatureToken());
    expect(path).toMatch(RLS_NAME_REGEX);
  });

  it('generates acceptable paths when ids sanitize to empty', () => {
    const path = buildSignaturePath('///', '???', newSignatureToken());
    expect(path).toMatch(RLS_NAME_REGEX);
  });
});

describe('newSignatureToken', () => {
  it('returns an 8-character token', () => {
    expect(newSignatureToken()).toHaveLength(8);
  });

  it('returns only path-safe characters', () => {
    expect(newSignatureToken()).toMatch(/^[a-z0-9]{8}$/);
  });

  it('returns a different token on each call', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newSignatureToken()));
    expect(tokens.size).toBe(50);
  });

  it('falls back to a random token when crypto.randomUUID is unavailable', () => {
    const original = globalThis.crypto;
    // Simulate an older WebView with no crypto.randomUUID.
    vi.stubGlobal('crypto', undefined);
    try {
      expect(newSignatureToken()).toMatch(/^[a-z0-9]{8}$/);
    } finally {
      vi.stubGlobal('crypto', original);
    }
  });
});

import { resolveSignatureSrc, uploadWaiverSignature } from '../lib/waiverSignature';

// `vi.hoisted` is required here: Vitest hoists `vi.mock` above all other
// statements, so a plain `const mockUpload = vi.fn()` would still be in its
// temporal dead zone when the mock factory runs.
const { mockUpload, mockGetPublicUrl } = vi.hoisted(() => ({
  mockUpload: vi.fn(),
  mockGetPublicUrl: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        upload: (...args: unknown[]) => mockUpload(bucket, ...args),
        getPublicUrl: (path: string) => mockGetPublicUrl(bucket, path),
      }),
    },
  },
}));

describe('resolveSignatureSrc', () => {
  beforeEach(() => {
    mockGetPublicUrl.mockReset();
    mockGetPublicUrl.mockImplementation((_bucket: string, path: string) => ({
      data: { publicUrl: `https://cdn.test/storage/v1/object/public/waiver-signatures/${path}` },
    }));
  });

  it('builds a public URL from signaturePath', () => {
    expect(resolveSignatureSrc({ signaturePath: 'bk1/wv1-tok12345.png' })).toBe(
      'https://cdn.test/storage/v1/object/public/waiver-signatures/bk1/wv1-tok12345.png',
    );
  });

  it('reads from the waiver-signatures bucket', () => {
    resolveSignatureSrc({ signaturePath: 'bk1/wv1-tok12345.png' });
    expect(mockGetPublicUrl).toHaveBeenCalledWith('waiver-signatures', 'bk1/wv1-tok12345.png');
  });

  it('falls back to a legacy inline data URL', () => {
    expect(resolveSignatureSrc({ signatureDataUrl: TINY_PNG })).toBe(TINY_PNG);
    expect(mockGetPublicUrl).not.toHaveBeenCalled();
  });

  it('prefers signaturePath when a row carries both (partially migrated)', () => {
    const src = resolveSignatureSrc({
      signaturePath: 'bk1/wv1-tok12345.png',
      signatureDataUrl: TINY_PNG,
    });
    expect(src).toContain('bk1/wv1-tok12345.png');
    expect(src).not.toBe(TINY_PNG);
  });

  it('returns an empty string when the waiver has neither', () => {
    expect(resolveSignatureSrc({})).toBe('');
  });

  it('returns an empty string for a null waiver', () => {
    expect(resolveSignatureSrc(null)).toBe('');
  });
});

describe('uploadWaiverSignature', () => {
  beforeEach(() => {
    mockUpload.mockReset();
  });

  it('uploads PNG bytes and returns the object path', async () => {
    mockUpload.mockResolvedValue({ error: null });
    const path = await uploadWaiverSignature('bk1', 'wv-1', TINY_PNG);
    expect(path).toMatch(/^bk1\/wv-1-[a-z0-9]{8}\.png$/);
  });

  it('uploads with image/png content type and upsert disabled', async () => {
    mockUpload.mockResolvedValue({ error: null });
    await uploadWaiverSignature('bk1', 'wv-1', TINY_PNG);
    const [bucket, , body, options] = mockUpload.mock.calls[0];
    expect(bucket).toBe('waiver-signatures');
    expect(body).toBeInstanceOf(Uint8Array);
    expect(options).toEqual({ contentType: 'image/png', upsert: false });
  });

  it('returns null (does not throw) when Storage rejects the upload', async () => {
    mockUpload.mockResolvedValue({ error: { message: 'row-level security violation' } });
    await expect(uploadWaiverSignature('bk1', 'wv-1', TINY_PNG)).resolves.toBeNull();
  });

  it('returns null (does not throw) when the upload rejects', async () => {
    mockUpload.mockRejectedValue(new Error('network down'));
    await expect(uploadWaiverSignature('bk1', 'wv-1', TINY_PNG)).resolves.toBeNull();
  });

  it('returns null (does not throw) on a malformed data URL', async () => {
    mockUpload.mockResolvedValue({ error: null });
    await expect(uploadWaiverSignature('bk1', 'wv-1', 'not-a-data-url')).resolves.toBeNull();
    expect(mockUpload).not.toHaveBeenCalled();
  });
});
