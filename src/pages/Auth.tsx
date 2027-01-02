import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import gruttoLogo from '@/assets/grutto-logo.png';

function safeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  return raw;
}

async function ensureProfileForUser(user: User) {
  const { data: existingProfile, error: profileLookupError } = await supabase
    .from('profiles')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (profileLookupError) throw profileLookupError;
  if (existingProfile) return;

  const metadata = user.user_metadata || {};
  const email = user.email || '';
  const fullName = String(
    metadata.full_name || metadata.name || metadata.given_name ||
    email.split('@')[0] || 'Grutto gebruiker'
  ).trim();
  const rawUsername = String(
    metadata.username || metadata.user_name || metadata.preferred_username ||
    email.split('@')[0] || ''
  );
  const sanitizedUsername = rawUsername.toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 24);
  const baseUsername = sanitizedUsername.length >= 3
    ? sanitizedUsername
    : `grutto_${user.id.replace(/-/g, '').slice(0, 8)}`;

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const suffix = attempt === 0 ? '' : `_${attempt + 1}`;
    const username = `${baseUsername.slice(0, 30 - suffix.length)}${suffix}`;
    const { data: usernameOwner, error: usernameError } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('username', username)
      .maybeSingle();

    if (usernameError) throw usernameError;
    if (usernameOwner) continue;

    const { error: insertError } = await supabase.from('profiles').insert({
      user_id: user.id,
      full_name: fullName,
      username,
      display_name: fullName.split(/\s+/)[0] || 'Grutto gebruiker',
      avatar_url: metadata.avatar_url || metadata.picture || null,
    });

    if (!insertError) return;

    // A concurrent login may have created this profile between the lookup and insert.
    const { data: concurrentProfile } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (concurrentProfile) return;

    if ((insertError as { code?: string }).code !== '23505') throw insertError;
  }

  throw new Error('Er kon geen unieke Grutto-gebruikersnaam worden aangemaakt.');
}

export default function Auth() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = safeNext(searchParams.get('next'));
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [forgotPassword, setForgotPassword] = useState(searchParams.get('reset') === '1');
  const [resetSent, setResetSent] = useState(false);
  const [microsoftLoading, setMicrosoftLoading] = useState(false);

  const handledUserId = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    const continueWithSession = (session: Session | null) => {
      const user = session?.user ?? null;
      if (!user || forgotPassword || handledUserId.current === user.id) return;
      handledUserId.current = user.id;

      void (async () => {
        try {
          await ensureProfileForUser(user);
          if (!active) return;

          let destination = nextPath;

          const pendingCalendarSync = localStorage.getItem("grutto_pending_microsoft_calendar_sync");
          if (pendingCalendarSync) {
            localStorage.removeItem("grutto_pending_microsoft_calendar_sync");
            try {
              const request = JSON.parse(pendingCalendarSync) as { userId?: string; returnTo?: string };
              destination = safeNext(request.returnTo) || destination;
              if (request.userId && request.userId !== user.id) {
                await supabase.auth.signOut();
                toast({
                  title: "Microsoft-account komt niet overeen",
                  description: "De gekozen Microsoft-identiteit hoort niet bij het Grutto-account waarmee je de agenda wilde koppelen. Log opnieuw in met je oorspronkelijke account.",
                  variant: "destructive",
                });
                return;
              }

              const providerToken = (session as Session & { provider_token?: string | null }).provider_token;
              if (!providerToken) {
                throw new Error("Microsoft heeft geen toegangstoken teruggegeven. Probeer de agenda opnieuw te koppelen.");
              }
              const { data, error } = await supabase.functions.invoke("microsoft-calendar-sync", {
                body: { access_token: providerToken },
              });
              if (error || data?.error) {
                throw new Error(data?.error || error?.message || "Outlook-agenda synchroniseren is mislukt.");
              }
              toast({
                title: "Outlook-agenda gesynchroniseerd",
                description: String(data.imported_events || 0) + " afspraken geïmporteerd van " + String(data.email || "je Microsoft-account") + ".",
              });
            } catch (calendarError) {
              const message = calendarError instanceof Error ? calendarError.message : "Outlook-agenda synchroniseren is mislukt.";
              toast({ title: "Outlook-agenda niet gesynchroniseerd", description: message, variant: "destructive" });
            }
          }

          const pendingSchoolLink = localStorage.getItem("grutto_pending_school_link");
          if (pendingSchoolLink) {
            localStorage.removeItem("grutto_pending_school_link");
            try {
              const selection = JSON.parse(pendingSchoolLink) as { userId?: string; schoolId?: string; schoolName?: string };
              if (selection.userId && selection.userId !== user.id) {
                await supabase.auth.signOut();
                toast({
                  title: "Microsoft-account komt niet overeen",
                  description: "De gekozen Microsoft-identiteit hoort niet bij dit Grutto-account.",
                  variant: "destructive",
                });
                return;
              }
              const providerToken = (session as Session & { provider_token?: string | null }).provider_token;
              if (!selection.schoolId || !providerToken) {
                throw new Error("Microsoft heeft geen profieltoegang teruggegeven. Probeer het schoolaccount opnieuw te koppelen.");
              }
              const { data, error } = await supabase.functions.invoke("microsoft-school-account-link", {
                body: { school_id: selection.schoolId, access_token: providerToken },
              });
              if (error || data?.error) {
                throw new Error(data?.error || error?.message || "Schoolaccount koppelen is mislukt.");
              }
              toast({
                title: "Schoolaccount gekoppeld",
                description: String(data.school || selection.schoolName || "Je school") + " is gekoppeld aan je Grutto-account.",
              });
              if (!data.school_verified) {
                toast({
                  title: "School nog niet geverifieerd",
                  description: "De schooltenant moet nog door de schoolbeheerder worden bevestigd.",
                });
              }
            } catch (schoolLinkError) {
              const message = schoolLinkError instanceof Error ? schoolLinkError.message : "Schoolaccount koppelen is mislukt.";
              toast({ title: "Schoolaccount niet gekoppeld", description: message, variant: "destructive" });
            }
          }

          if (destination) window.location.href = destination;
          else navigate('/dashboard');
        } catch (error) {
          console.error('Could not prepare Grutto profile after sign-in:', error);
          handledUserId.current = null;
          toast({
            title: 'Profiel aanmaken mislukt',
            description: 'Je account is herkend, maar je Grutto-profiel kon niet worden klaargezet. Probeer het opnieuw.',
            variant: 'destructive',
          });
        }
      })();
    };

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) continueWithSession(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        handledUserId.current = null;
        return;
      }
      if (session && event !== 'PASSWORD_RECOVERY') {
        queueMicrotask(() => {
          if (active) continueWithSession(session);
        });
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate, nextPath, forgotPassword]);

  const checkUsernameAvailability = async (usernameToCheck: string): Promise<boolean> => {
    const normalizedUsername = usernameToCheck.trim().toLowerCase();
    if (!normalizedUsername || normalizedUsername.length < 3) {
      setUsernameError('Gebruikersnaam moet minimaal 3 tekens bevatten');
      return false;
    }

    const usernameRegex = /^[a-z0-9_]+$/;
    if (!usernameRegex.test(normalizedUsername)) {
      setUsernameError('Alleen letters, cijfers en underscores toegestaan');
      return false;
    }

    const { data: isAvailable, error } = await supabase.rpc('is_username_available', {
      p_username: normalizedUsername,
    });

    if (error) {
      console.error('Error checking username availability:', error);
      setUsernameError('Gebruikersnaam controleren is tijdelijk niet mogelijk. Probeer opnieuw.');
      return false;
    }

    if (!isAvailable) {
      setUsernameError('Deze gebruikersnaam is al in gebruik');
      return false;
    }

    setUsernameError('');
    return true;
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // Supabase completes the Google callback, then returns here. This URL must be in Supabase's Redirect URL allowlist.
          redirectTo: new URL('/auth', window.location.origin).toString(),
          scopes: 'openid email profile',
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) throw error;
    } catch (error: unknown) {
      console.error('Google sign-in failed:', error);
      const message = error instanceof Error ? error.message : 'Google-inloggen is niet gelukt.';
      toast({ title: 'Google-inloggen mislukt', description: message, variant: 'destructive' });
      setGoogleLoading(false);
    }
  };
  
  const handleMicrosoftSignIn = async () => {
    setMicrosoftLoading(true);
    const desktop = isTauri();
    const desktopCallback = "https://gruttostudy.pages.dev/auth?schoolLogin=1&desktop=1";
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "azure",
        options: {
          redirectTo: desktop
            ? desktopCallback
            : new URL("/auth", window.location.origin).toString(),
          // Basic identity scopes only. Outlook calendar permission is requested separately
          // when the user explicitly connects Microsoft 365 in Account → Integrations.
          scopes: "email openid profile",
          queryParams: { prompt: "select_account" },
          skipBrowserRedirect: desktop,
        },
      });
      if (error) throw error;

      if (desktop) {
        if (!data.url) throw new Error("Microsoft heeft geen aanmeldlink teruggegeven.");
        const returnedUrl = await invoke<string>("open_school_oauth_window", {
          oauthUrl: data.url,
          callbackUrl: desktopCallback,
        });
        const callback = new URL(returnedUrl);
        const oauthError = callback.searchParams.get("error_description") || callback.searchParams.get("error");
        if (oauthError) throw new Error(oauthError);
        const code = callback.searchParams.get("code")
          || new URLSearchParams(callback.hash.replace(/^#/, "")).get("code");
        if (!code) throw new Error("Microsoft heeft geen geldige aanmeldcode teruggegeven.");
        const { error: sessionError } = await supabase.auth.exchangeCodeForSession(code);
        if (sessionError) throw sessionError;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Microsoft-inloggen is niet gelukt.";
      toast({ title: "Microsoft-inloggen mislukt", description: message, variant: "destructive" });
      setMicrosoftLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (forgotPassword) {
        const redirectUrl = new URL('/reset-password?flow=recovery', window.location.origin);
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: redirectUrl.toString(),
        });
        if (error) throw error;
        setResetSent(true);
        return;
      }
      if (isLogin) {
        if (email.trim().includes('@') && !email.trim().startsWith('@')) {
          const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
          if (error) throw error;
        } else {
          const { data, error } = await supabase.functions.invoke('username-login', { body: { username: email.trim(), password } });
          if (error || data?.error || !data?.access_token || !data?.refresh_token) throw new Error(data?.error || 'Ongeldige gebruikersnaam of wachtwoord');
          const { error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
          if (sessionError) throw sessionError;
        }
        toast({ title: 'Welkom terug!', description: 'Je bent succesvol ingelogd.' });
      } else {
        // Validate username availability
        const isUsernameAvailable = await checkUsernameAvailability(username);
        if (!isUsernameAvailable) {
          setLoading(false);
          return;
        }

        // Supabase must have Authentication → Sign In / Providers → Email → Confirm email OFF.
        // With confirmation disabled, signUp returns a session immediately.
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              username: username.trim().toLowerCase(),
              school_name: schoolName.trim() || null,
            },
          },
        });
        if (authError) throw authError;

        if (!authData.user || !authData.session) {
          throw new Error(
            'E-mailbevestiging staat nog aan in Supabase. Zet Authentication → Sign In / Providers → Email → Confirm email uit en probeer daarna opnieuw. Doe dit vóór een nieuwe registratiepoging.'
          );
        }

        // The SIGNED_IN listener above creates the profile before navigating to the app.
        toast({ title: 'Account aangemaakt!', description: 'Je account is direct actief. Je bent nu ingelogd.' });
      }
    } catch (error: any) {
      let message = error.message;
      if (error.message?.includes('User already registered')) {
        message = 'Dit e-mailadres is al geregistreerd. Probeer in te loggen.';
      } else if (error.message?.includes('Invalid login credentials')) {
        message = 'Ongeldige inloggegevens. Controleer je e-mail of gebruikersnaam en wachtwoord.';
      }
      toast({ title: 'Fout', description: message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <img src={gruttoLogo} alt="Grutto" className="h-10 w-auto mx-auto mb-4" />
          <CardTitle>{forgotPassword ? 'Wachtwoord vergeten' : isLogin ? 'Inloggen' : 'Registreren'}</CardTitle>
          <CardDescription>
            {forgotPassword ? 'Ontvang een e-mail met een link om zelf een nieuw wachtwoord in te stellen' : isLogin
              ? 'Voer je gegevens in om in te loggen'
              : 'Maak een nieuw account aan'
            }
          </CardDescription>
        </CardHeader>
        <CardContent>
          {resetSent ? (
            <p className="text-sm">Als dit e-mailadres bij een account hoort, ontvang je een e-mail met een link om zelf een nieuw wachtwoord te kiezen. De link is bedoeld voor wachtwoordherstel, niet voor gewoon inloggen. Controleer ook je spamfolder.</p>
          ) : <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && !forgotPassword && (
              <>
                <div>
                  <Input
                    type="text"
                    placeholder="Volledige naam"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Input
                    type="text"
                    placeholder="Gebruikersnaam"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setUsernameError('');
                    }}
                    onBlur={() => username && checkUsernameAvailability(username)}
                    required
                    className={usernameError ? 'border-destructive' : ''}
                  />
                  {usernameError && (
                    <p className="text-sm text-destructive mt-1">{usernameError}</p>
                  )}
                </div>
                <div>
                  <Input
                    type="text"
                    placeholder="School naam (optioneel)"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                  />
                </div>
              </>
            )}
            <div>
              <Input
                type={isLogin && !forgotPassword ? 'text' : 'email'}
                autoComplete="username"
                aria-label={isLogin && !forgotPassword ? 'E-mailadres of gebruikersnaam' : 'E-mailadres'}
                placeholder={isLogin && !forgotPassword ? 'E-mailadres of @gebruikersnaam' : 'E-mailadres'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            {!forgotPassword && <div>
              <Input
                type="password"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                placeholder="Wachtwoord"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Laden...' : forgotPassword ? 'E-mail voor nieuw wachtwoord versturen' : isLogin ? 'Inloggen' : 'Registreren'}
            </Button>
          </form>}
          {!forgotPassword && (
            <div className="mt-5 space-y-3">
              <div className="relative flex items-center">
                <div className="h-px flex-1 bg-border" />
                <span className="px-3 text-xs font-medium text-muted-foreground">OF</span>
                <div className="h-px flex-1 bg-border" />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || loading}
                className="h-11 w-full border-[#747775] bg-white font-medium text-[#1f1f1f] shadow-none hover:bg-[#f7f8f8] hover:text-[#1f1f1f]"
              >
                {googleLoading ? (
                  <Loader2 className="mr-3 h-4 w-4 animate-spin" />
                ) : (
                  <svg className="mr-3 h-5 w-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.01 13.22l7.98 6.19C11.91 13.72 17.45 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 37.85 46.98 31.7 46.98 24.55z" />
                    <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.45-4.89 2.3-8.18 2.3-6.55 0-12.09-4.22-14.01-10.03l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                )}
                {googleLoading ? 'Verbinden met Google…' : 'Doorgaan met Google'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleMicrosoftSignIn}
                disabled={microsoftLoading || loading || googleLoading}
                className="h-11 w-full border-[#5e5e5e] bg-white font-medium text-[#1f1f1f] shadow-none hover:bg-[#f5f5f5] hover:text-[#1f1f1f]"
              >
                {microsoftLoading ? (
                  <Loader2 className="mr-3 h-4 w-4 animate-spin" />
                ) : (
                  <svg className="mr-3 h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
                    <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
                    <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
                    <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
                  </svg>
                )}
                {microsoftLoading ? "Verbinden met Microsoft…" : "Doorgaan met Microsoft"}
              </Button>
            </div>
          )}
          {isLogin && !forgotPassword && <Button variant="link" className="w-full mt-2" onClick={() => { setForgotPassword(true); setEmail(''); }}>Wachtwoord vergeten?</Button>}
          <div className="mt-4 text-center">
            <Button variant="link"
              type="button"
              onClick={() => {
                if (forgotPassword) { setForgotPassword(false); setResetSent(false); setIsLogin(true); }
                else setIsLogin(!isLogin);
                setUsernameError('');
              }}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              {forgotPassword ? 'Terug naar inloggen' : isLogin
                ? 'Nog geen account? Registreer hier'
                : 'Al een account? Log hier in'
              }
            </Button>
          </div>
          <p className="mt-6 border-t pt-4 text-center text-xs text-muted-foreground">
            Lees hoe Grutto met je gegevens omgaat in het{" "}
            <Link to="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">privacybeleid</Link>.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
