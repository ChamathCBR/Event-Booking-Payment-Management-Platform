import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { User } from '@supabase/supabase-js';
import { wasDeliberateSignOut } from '../lib/sessionPolicy';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // True when the session ended on its own (expired, revoked, or refresh
  // failed) rather than because someone clicked Logout. Drives the "session
  // expired" banner; a deliberate logout reloads the page instead.
  const [sessionExpired, setSessionExpired] = useState(false);
  // Supabase emits SIGNED_OUT on initial load when there was never a session.
  // Only a transition from signed-in → signed-out counts as an expiry.
  const hadSession = useRef(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) hadSession.current = true;
      setUser(session?.user ?? null);
      setLoading(false);
    }).catch((error) => {
      console.error("Auth session error:", error);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        hadSession.current = true;
        setSessionExpired(false);
      } else if (event === 'SIGNED_OUT' && hadSession.current && !wasDeliberateSignOut()) {
        // Session died underneath us. The booking cache is intentionally left
        // in place so unsynced local edits survive until someone signs back in.
        setSessionExpired(true);
        hadSession.current = false;
      }
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  return { user, loading, sessionExpired };
}
