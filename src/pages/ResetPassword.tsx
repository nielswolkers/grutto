import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    // Supabase may return either an implicit-flow recovery hash or a PKCE code.
    const hasRecoveryContext =
      searchParams.get('flow') === 'recovery' ||
      searchParams.has('code') ||
      searchParams.get('type') === 'recovery' ||
      hashParams.get('type') === 'recovery';

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setReady(true);
        setLinkError(false);
      }
    });

    if (hasRecoveryContext) {
      // The client may have exchanged the PKCE code before this component mounted,
      // so also inspect the already-restored session instead of relying only on the event.
      supabase.auth.getSession().then(({ data, error }) => {
        if (!active) return;
        if (data.session && !error) {
          setReady(true);
          setLinkError(false);
        } else {
          setLinkError(true);
        }
      });
    }

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirmation) {
      toast.error('De wachtwoorden komen niet overeen');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Je wachtwoord is gewijzigd');
    navigate('/dashboard', { replace: true });
  };

  return <div className="min-h-screen bg-background flex items-center justify-center p-4">
    <Card className="w-full max-w-md"><CardHeader><CardTitle>Nieuw Grutto-wachtwoord instellen</CardTitle></CardHeader><CardContent>
      {ready ? <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted-foreground">Kies hieronder zelf een nieuw wachtwoord voor je Grutto-account.</p>
        <Input aria-label="Nieuw wachtwoord" placeholder="Nieuw wachtwoord" type="password" autoComplete="new-password" minLength={6} required value={password} onChange={e => setPassword(e.target.value)} />
        <Input aria-label="Herhaal nieuw wachtwoord" placeholder="Herhaal nieuw wachtwoord" type="password" autoComplete="new-password" minLength={6} required value={confirmation} onChange={e => setConfirmation(e.target.value)} />
        <Button type="submit" disabled={loading} className="w-full">{loading ? 'Opslaan…' : 'Nieuw wachtwoord opslaan'}</Button>
      </form> : <div className="space-y-4">
        <p className="text-muted-foreground">{linkError ? 'Deze herstel-link is verlopen of ongeldig. Vraag een nieuwe e-mail voor wachtwoordherstel aan.' : 'Open de herstel-link uit je e-mail om hier een nieuw wachtwoord te kiezen.'}</p>
        <Button onClick={() => navigate('/auth?reset=1')}>Nieuwe herstel-e-mail aanvragen</Button>
      </div>}
    </CardContent></Card>
  </div>;
}
