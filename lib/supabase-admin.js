import { createClient } from '@supabase/supabase-js';

const isProductionRuntime = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';

// Prefer the standard Supabase service_role JWT key.
// The Vercel Supabase integration may set SUPABASE_SERVICE_ROLE_KEY to a short
// `sb_secret_…` token which is NOT a valid Supabase JWT and causes hangs.
// Fall back to the anon key which is a proper JWT and sufficient for inserts.
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

function pickServiceKey() {
  const candidates = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_SECRET_KEY,
  ];

  // Only use the env var if it looks like a real Supabase JWT (starts with eyJ)
  for (const key of candidates) {
    if (key && key.startsWith('eyJ')) {
      return key;
    }
  }

  if (isProductionRuntime) {
    throw new Error('[supabase-admin] SUPABASE_SERVICE_ROLE_KEY must be set to a Supabase service_role JWT in production runtime');
  }

  // Fall back to the anon key (always a valid JWT). Read from env only — never
  // hardcode a real key in source, even the anon key: it's still a live
  // credential for the production project and shouldn't live in git history.
  if (SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.startsWith('eyJ')) {
    console.warn('[supabase-admin] No valid service role JWT found, falling back to anon key');
    return SUPABASE_ANON_KEY;
  }

  throw new Error('[supabase-admin] Missing Supabase service role or anon JWT. Set SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) in your environment — see .env.example.');
}

const SUPABASE_SERVICE_KEY = pickServiceKey();
if (!SUPABASE_URL) {
  throw new Error('[supabase-admin] Missing Supabase URL. Set SUPABASE_URL (or VITE_SUPABASE_URL) in your environment — see .env.example.');
}
console.log('[supabase-admin] URL:', SUPABASE_URL);
console.log('[supabase-admin] Key type:', SUPABASE_SERVICE_KEY?.startsWith('eyJ') ? 'JWT' : 'non-JWT', '| length:', SUPABASE_SERVICE_KEY?.length);

export const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
