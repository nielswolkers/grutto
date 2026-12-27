import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { User, Session } from '@supabase/supabase-js';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let authEventVersion = 0;

    // Subscribe before reading the persisted session so auth changes cannot be missed.
    // INITIAL_SESSION is not allowed to end loading: getSession() is the authoritative
    // hydration step and prevents ProtectedRoute from briefly redirecting to /auth
    // (which then sends the user to /dashboard) during a hard refresh on a deep link.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!mounted) return;

        if (event !== 'INITIAL_SESSION') authEventVersion += 1;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);

        if (event !== 'INITIAL_SESSION') setLoading(false);
      }
    );

    const versionAtReadStart = authEventVersion;
    supabase.auth.getSession().then(({ data: { session: storedSession }, error }) => {
      if (!mounted) return;

      // If a sign-in/sign-out/refresh event arrived while getSession was pending,
      // keep the newer event's state rather than overwriting it with this snapshot.
      if (authEventVersion === versionAtReadStart) {
        setSession(storedSession);
        setUser(storedSession?.user ?? null);
      }

      if (error) console.error('Could not restore the Supabase session:', error);
      setLoading(false);
    }).catch((error) => {
      if (!mounted) return;
      console.error('Could not restore the Supabase session:', error);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return { user, session, loading, signOut };
}
