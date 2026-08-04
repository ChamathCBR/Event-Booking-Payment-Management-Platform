import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Supabase URL or Anon Key is missing from environment variables.");
  if (import.meta.env.PROD) {
    throw new Error("Missing Supabase URL or anon key in production build.");
  }
}

export const supabase = createClient(
  supabaseUrl || 'https://dummy.supabase.co',
  supabaseAnonKey || 'dummy_anon_key_to_prevent_crash',
  {
    auth: {
      // Both are supabase-js defaults, stated explicitly because they interact
      // with the session policy: autoRefreshToken renews the JWT roughly hourly
      // for as long as a tab is open, which means Supabase's server-side
      // "inactivity timeout" never fires on an unattended dashboard. The
      // client-side idle timer in hooks/useIdleLogout.ts is what actually
      // expires an idle machine — see lib/sessionPolicy.ts.
      persistSession: true,
      autoRefreshToken: true,
    },
  }
);
