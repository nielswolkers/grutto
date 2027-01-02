import { useState, useEffect } from "react";
import { Link as RouterLink } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Link } from "lucide-react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { redirectToGoogleAuth, logoutGoogle } from "@/auth/googleAuth";
import zermeloLogo from "@/assets/zermelo-logo.png";
import outlookLogo from "@/assets/outlook-logo.png";

interface CalendarConnection {
  id: string;
  provider: string;
  ics_url: string;
  display_name: string | null;
  connected_at: string;
}

interface GoogleConnection {
  id: string;
  google_email: string | null;
  google_name: string | null;
  connected_at: string;
}

interface MicrosoftCalendarConnection {
  user_id: string;
  external_email: string | null;
  display_name: string | null;
  connected_at: string;
  last_synced_at: string | null;
}

const CalendarIntegrations = () => {
  const { user } = useAuth();
  const [connections, setConnections] = useState<CalendarConnection[]>([]);
  const [googleConnection, setGoogleConnection] = useState<GoogleConnection | null>(null);
  const [microsoftCalendarConnection, setMicrosoftCalendarConnection] = useState<MicrosoftCalendarConnection | null>(null);
  const [microsoftCalendarLoading, setMicrosoftCalendarLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<'zermelo' | 'outlook' | null>(null);
  const [icsUrl, setIcsUrl] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      loadConnections();
      loadGoogleConnection();
      loadMicrosoftCalendarConnection();
    }
  }, [user]);

  const loadConnections = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('calendar_connections')
        .select('*')
        .eq('user_id', user.id)
        .order('connected_at', { ascending: false });

      if (error) throw error;
      setConnections(data || []);
    } catch (error) {
      console.error('Failed to load calendar connections:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadGoogleConnection = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('google_calendar_connections')
        .select('id, google_email, google_name, connected_at')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) throw error;
      setGoogleConnection(data);
    } catch (error) {
      console.error('Failed to load Google connection:', error);
    }
  };

  const loadMicrosoftCalendarConnection = async () => {
    if (!user) return;
    try {
      const { data, error } = await (supabase as any)
        .from("microsoft_calendar_connections")
        .select("user_id, external_email, display_name, connected_at, last_synced_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      setMicrosoftCalendarConnection(data as MicrosoftCalendarConnection | null);
    } catch (error) {
      console.error("Failed to load Microsoft calendar connection:", error);
    }
  };

  const handleMicrosoftCalendarConnect = async () => {
    if (!user) return;
    setMicrosoftCalendarLoading(true);
    localStorage.setItem("grutto_pending_microsoft_calendar_sync", JSON.stringify({
      userId: user.id,
      returnTo: window.location.pathname,
    }));
    try {
      const desktop = isTauri();
      const desktopCallback = "https://gruttostudy.pages.dev/auth?schoolLogin=1&desktop=1";
      const options = {
        redirectTo: desktop
          ? "https://gruttostudy.pages.dev/auth?outlookSync=1&next=%2Faccount"
          : new URL("/auth?outlookSync=1&next=%2Faccount", window.location.origin).toString(),
        scopes: [
          "email",
          "openid",
          "profile",
          "offline_access",
          "https://graph.microsoft.com/User.Read",
          "https://graph.microsoft.com/Calendars.Read",
        ].join(" "),
        queryParams: { prompt: "select_account" },
        skipBrowserRedirect: desktop,
      };
      const hasAzureIdentity = Boolean(
        user.app_metadata?.provider === "azure" ||
        user.identities?.some((identity) => identity.provider === "azure")
      );
      // Link Microsoft to the current Grutto account when it is not already a login
      // method; otherwise re-authorize the existing Microsoft identity for calendar access.
      const { data, error } = hasAzureIdentity
        ? await supabase.auth.signInWithOAuth({ provider: "azure", options })
        : await supabase.auth.linkIdentity({ provider: "azure", options });
      if (error) throw error;
      if (desktop) {
        if (!data.url) throw new Error("Microsoft heeft geen agenda-autorisatielink teruggegeven.");
        const returnedUrl = await invoke<string>("open_school_oauth_window", {
          oauthUrl: data.url,
          callbackUrl: desktopCallback,
        });
        const callback = new URL(returnedUrl);
        const oauthError = callback.searchParams.get("error_description") || callback.searchParams.get("error");
        if (oauthError) throw new Error(oauthError);
        const code = callback.searchParams.get("code")
          || new URLSearchParams(callback.hash.replace(/^#/, "")).get("code");
        if (!code) throw new Error("Microsoft heeft geen geldige agenda-autorisatiecode teruggegeven.");
        const { error: sessionError } = await supabase.auth.exchangeCodeForSession(code);
        if (sessionError) throw sessionError;

        const { data: sessionData, error: readSessionError } = await supabase.auth.getSession();
        if (readSessionError) throw readSessionError;
        const providerToken = (sessionData.session as (typeof sessionData.session & { provider_token?: string | null }))?.provider_token;
        if (!providerToken) throw new Error("Microsoft heeft geen toegang tot je agenda teruggegeven.");
        const { data: syncData, error: syncError } = await supabase.functions.invoke("microsoft-calendar-sync", {
          body: { access_token: providerToken },
        });
        if (syncError || syncData?.error) {
          throw new Error(syncData?.error || syncError?.message || "Outlook-agenda synchroniseren is mislukt.");
        }
        localStorage.removeItem("grutto_pending_microsoft_calendar_sync");
        await loadMicrosoftCalendarConnection();
        setMicrosoftCalendarLoading(false);
        toast.success(String(syncData.imported_events || 0) + " Outlook-afspraken gesynchroniseerd");
      }
    } catch (error) {
      localStorage.removeItem("grutto_pending_microsoft_calendar_sync");
      const message = error instanceof Error ? error.message : "Microsoft Agenda koppelen is mislukt.";
      toast.error(message);
      setMicrosoftCalendarLoading(false);
    }
  };

  const handleMicrosoftCalendarDisconnect = async () => {
    if (!user) return;
    setMicrosoftCalendarLoading(true);
    try {
      const { error: connectionError } = await (supabase as any)
        .from("microsoft_calendar_connections")
        .delete()
        .eq("user_id", user.id);
      if (connectionError) throw connectionError;
      const { error: eventsError } = await supabase
        .from("calendar_events")
        .delete()
        .eq("user_id", user.id)
        .eq("external_provider", "microsoft");
      if (eventsError) throw eventsError;
      setMicrosoftCalendarConnection(null);
      toast.success("Microsoft Agenda ontkoppeld");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Microsoft Agenda ontkoppelen is mislukt.";
      toast.error(message);
    } finally {
      setMicrosoftCalendarLoading(false);
    }
  };

  const handleConnect = async () => {
    if (!user || !selectedProvider || !icsUrl.trim()) {
      toast.error("Voer een geldige ICS URL in");
      return;
    }

    setSaving(true);
    try {
      // Use edge function to fetch ICS (to avoid CORS issues)
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/fetch-ics`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ url: icsUrl.trim() }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Kon de kalender niet ophalen. Controleer de URL.");
      }
      
      const { content } = await response.json();
      if (!content.includes('BEGIN:VCALENDAR')) {
        throw new Error("Dit is geen geldige ICS kalender URL.");
      }

      const { error } = await supabase
        .from('calendar_connections')
        .insert({
          user_id: user.id,
          provider: selectedProvider,
          ics_url: icsUrl.trim(),
          display_name: displayName.trim() || null,
        });

      if (error) throw error;

      // Create notification
      await supabase.from('notifications').insert({
        recipient_id: user.id,
        sender_id: user.id,
        type: 'calendar_connected',
        message: `${selectedProvider === 'zermelo' ? 'Zermelo' : 'Outlook'} kalender is succesvol gekoppeld`,
      });

      toast.success(`${selectedProvider === 'zermelo' ? 'Zermelo' : 'Outlook'} kalender gekoppeld`);
      setDialogOpen(false);
      setSelectedProvider(null);
      setIcsUrl("");
      setDisplayName("");
      loadConnections();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Kon kalender niet koppelen";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async (connection: CalendarConnection) => {
    if (!user) return;
    try {
      await supabase.from('calendar_connections').delete().eq('id', connection.id);
      toast.success("Kalender ontkoppeld");
      loadConnections();
    } catch (error) {
      toast.error("Kon kalender niet ontkoppelen");
    }
  };

  const handleGoogleConnect = async () => {
    try {
      await redirectToGoogleAuth();
    } catch (error) {
      console.error('Failed to redirect to Google:', error);
      toast.error('Kon niet verbinden met Google');
    }
  };

  const handleGoogleDisconnect = async () => {
    if (!user) return;
    try {
      await supabase.from('google_calendar_connections').delete().eq('user_id', user.id);
      logoutGoogle();
      setGoogleConnection(null);
      toast.success("Google Agenda ontkoppeld");
    } catch (error) {
      toast.error("Kon Google Agenda niet ontkoppelen");
    }
  };

  const openConnectDialog = (provider: 'zermelo' | 'outlook') => {
    setSelectedProvider(provider);
    setDialogOpen(true);
  };

  if (loading) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-20 bg-muted rounded-xl" />
        <div className="h-20 bg-muted rounded-xl" />
        <div className="h-20 bg-muted rounded-xl" />
      </div>
    );
  }

  const zermeloConnection = connections.find(c => c.provider === 'zermelo');
  const outlookConnection = connections.find(c => c.provider === 'outlook');

  return (
    <div className="space-y-4">
      {/* Zermelo */}
      <div className="flex items-center justify-between p-4 bg-secondary/30 rounded-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-white flex items-center justify-center p-1">
            <img src={zermeloLogo} alt="Zermelo" className="w-full h-full object-contain" />
          </div>
          <div>
            <p className="font-medium">Zermelo</p>
            <p className="text-sm text-muted-foreground">
              {zermeloConnection 
                ? zermeloConnection.display_name || 'Verbonden' 
                : 'Schoolrooster synchronisatie'}
            </p>
          </div>
        </div>
        
        {zermeloConnection ? (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-primary">
              <div className="w-2 h-2 bg-primary rounded-full"></div>
              <span className="text-sm">Actief</span>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => handleDisconnect(zermeloConnection)} 
              className="rounded-full"
            >
              Ontkoppelen
            </Button>
          </div>
        ) : (
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => openConnectDialog('zermelo')} 
            className="rounded-full"
          >
            Verbinden
          </Button>
        )}
      </div>

      {/* Microsoft 365 calendar — separate from Microsoft sign-in */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary/30 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-1">
            <img src={outlookLogo} alt="Microsoft Outlook" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="font-medium">Microsoft 365 Agenda</p>
            <p className="text-sm text-muted-foreground">
              {microsoftCalendarConnection?.external_email || "Optioneel: Outlook-agenda synchroniseren"}
            </p>
            {microsoftCalendarConnection?.last_synced_at && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Laatst gesynchroniseerd: {new Date(microsoftCalendarConnection.last_synced_at).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" })}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {microsoftCalendarConnection ? (
            <>
              <span className="flex items-center gap-2 text-sm text-primary">
                <span className="h-2 w-2 rounded-full bg-primary" /> Verbonden
              </span>
              <Button variant="outline" size="sm" onClick={handleMicrosoftCalendarConnect} disabled={microsoftCalendarLoading} className="rounded-full">
                {microsoftCalendarLoading ? "Bezig…" : "Synchroniseren"}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleMicrosoftCalendarDisconnect} disabled={microsoftCalendarLoading} className="rounded-full">
                Ontkoppelen
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={handleMicrosoftCalendarConnect} disabled={microsoftCalendarLoading} className="rounded-full">
              {microsoftCalendarLoading ? "Verbinden…" : "Agenda koppelen"}
            </Button>
          )}
        </div>
      </div>

      {/* Outlook via ICS — kept as a manual alternative */}
      <div className="flex items-center justify-between p-4 bg-secondary/30 rounded-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-white flex items-center justify-center p-1">
            <img src={outlookLogo} alt="Outlook" className="w-full h-full object-contain" />
          </div>
          <div>
            <p className="font-medium">Outlook via ICS-link</p>
            <p className="text-sm text-muted-foreground">
              {outlookConnection
                ? outlookConnection.display_name || 'ICS-link verbonden'
                : 'Handmatige kalenderlink (alternatief)'}
            </p>
          </div>
        </div>
        
        {outlookConnection ? (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-primary">
              <div className="w-2 h-2 bg-primary rounded-full"></div>
              <span className="text-sm">Actief</span>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => handleDisconnect(outlookConnection)} 
              className="rounded-full"
            >
              Ontkoppelen
            </Button>
          </div>
        ) : (
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => openConnectDialog('outlook')} 
            className="rounded-full"
          >
            Verbinden
          </Button>
        )}
      </div>

      {/* Google Calendar */}
      <div className="space-y-3 rounded-xl bg-secondary/30 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white">
              <svg className="h-6 w-6" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.79.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
            </div>
            <div>
              <p className="font-medium">Google Agenda</p>
              <p className="text-sm text-muted-foreground">
                {googleConnection ? googleConnection.google_email || 'Verbonden' : 'Google kalender synchronisatie'}
              </p>
            </div>
          </div>
          {googleConnection ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-primary">
                <div className="h-2 w-2 rounded-full bg-primary"></div>
                <span className="text-sm">Actief</span>
              </div>
              <Button variant="outline" size="sm" onClick={handleGoogleDisconnect} className="rounded-full">
                Ontkoppelen
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={handleGoogleConnect} className="rounded-full">
              Verbinden
            </Button>
          )}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Grutto leest je Google-agenda om afspraken in je Grutto-agenda te tonen. De afspraken worden niet opgenomen in prompts aan Grutto AI.
          {" "}<RouterLink to="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">Lees hoe we Google-gegevens verwerken.</RouterLink>
        </p>
      </div>

      {/* Connect Dialog for ICS */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selectedProvider === 'zermelo' ? 'Zermelo' : 'Outlook via ICS'} koppelen
            </DialogTitle>
            <DialogDescription>
              Voer de ICS kalender link in om je {selectedProvider === 'zermelo' ? 'schoolrooster' : 'Outlook kalender'} te synchroniseren.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="icsUrl">ICS Kalender URL</Label>
              <div className="relative">
                <Link className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="icsUrl"
                  value={icsUrl}
                  onChange={(e) => setIcsUrl(e.target.value)}
                  placeholder="https://..."
                  className="pl-10"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {selectedProvider === 'zermelo' 
                  ? "Je vindt deze link in Zermelo onder Instellingen → Koppeling → ICS"
                  : "Dit is een handmatige ICS-koppeling. Gebruik Microsoft 365 Agenda hierboven voor beveiligd inloggen en synchroniseren."}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="displayName">Weergavenaam (optioneel)</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={selectedProvider === 'zermelo' ? "Mijn rooster" : "Werk kalender"}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="rounded-full">
              Annuleren
            </Button>
            <Button onClick={handleConnect} disabled={saving || !icsUrl.trim()} className="rounded-full">
              {saving ? "Koppelen..." : "Koppelen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CalendarIntegrations;
