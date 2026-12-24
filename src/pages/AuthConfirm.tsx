import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import gruttoLogo from '@/assets/grutto-logo.png';

type ConfirmationType = 'signup' | 'email' | 'recovery';

export default function AuthConfirm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tokenHash = searchParams.get('token_hash') || '';
  const rawType = searchParams.get('type');
  const confirmationType: ConfirmationType | null =
    rawType === 'signup' || rawType === 'email' || rawType === 'recovery'
      ? rawType
      : null;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isRecovery = confirmationType === 'recovery';
  const canConfirm = Boolean(tokenHash && confirmationType);

  const confirm = async () => {
    if (!canConfirm || !confirmationType) {
      setError('Deze bevestigingslink is onvolledig. Vraag een nieuwe e-mail aan.');
      return;
    }

    setLoading(true);
    setError('');
    const { error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: confirmationType,
    });
    setLoading(false);

    if (verifyError) {
      console.error('Email confirmation failed:', verifyError);
      setError('Deze link is verlopen of al gebruikt. Vraag een nieuwe e-mail aan en open de link daarna één keer.');
      return;
    }

    window.history.replaceState({}, document.title, window.location.pathname);
    navigate(isRecovery ? '/reset-password?flow=recovery' : '/auth', { replace: true });
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <img src={gruttoLogo} alt="Grutto" className="h-10 w-auto mx-auto mb-4" />
          <CardTitle>{isRecovery ? 'Wachtwoordherstel bevestigen' : 'E-mailadres bevestigen'}</CardTitle>
          <CardDescription>
            {isRecovery
              ? 'Klik hieronder om de herstel-link te activeren en daarna zelf een nieuw wachtwoord te kiezen.'
              : 'Klik hieronder om je e-mailadres te bevestigen en je Grutto-account te activeren.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="w-full" onClick={confirm} disabled={!canConfirm || loading}>
            {loading ? 'Bevestigen…' : isRecovery ? 'Herstellink activeren' : 'E-mailadres bevestigen'}
          </Button>
          {!canConfirm && (
            <Button className="w-full" variant="outline" onClick={() => navigate(isRecovery ? '/auth?reset=1' : '/auth')}>
              {isRecovery ? 'Nieuwe herstel-e-mail aanvragen' : 'Terug naar Grutto'}
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
