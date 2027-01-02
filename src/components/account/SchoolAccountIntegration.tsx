import { useEffect, useRef, useState } from "react";
import { CheckCircle2, GraduationCap, Link2, Loader2, Search, School, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { Input } from "@/components/ui/input";

type SchoolAuthMethod = {
  provider: string;
  display_name: string;
  status: "active" | "pending_setup" | "unavailable";
  scopes: string[] | null;
  notes: string | null;
};
type SchoolSearchResult = {
  id: string;
  sector: string;
  institution_code: string;
  institution_name: string;
  city: string | null;
  school_auth_methods: SchoolAuthMethod[] | null;
};
type SchoolLink = {
  id: string;
  provider: string;
  external_email: string | null;
  display_name: string | null;
  school_verified: boolean;
  linked_at: string;
  last_calendar_sync_at: string | null;
  school_directory: { institution_name: string; city: string | null; sector: string } | null;
};

function formatDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" });
}

export default function SchoolAccountIntegration() {
  const { user } = useAuth();
  const [link, setLink] = useState<SchoolLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [schools, setSchools] = useState<SchoolSearchResult[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<SchoolSearchResult | null>(null);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [linking, setLinking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const syncStarted = useRef(false);

  const loadLink = async () => {
    if (!user) {
      setLink(null);
      setLoading(false);
      return;
    }
    const db = supabase as any;
    const { data, error } = await db.from("school_account_links")
      .select("id,provider,external_email,display_name,school_verified,linked_at,last_calendar_sync_at,school_directory(institution_name,city,sector)")
      .eq("user_id", user.id)
      .order("linked_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.warn("Schoolaccountkoppeling kon niet worden geladen:", error.message);
      setLink(null);
      return;
    }
    const school = Array.isArray(data?.school_directory) ? data.school_directory[0] : data?.school_directory;
    setLink(data ? { ...data, school_directory: school || null } as SchoolLink : null);
  };

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!user) {
        setLink(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      await loadLink();
      if (active) setLoading(false);
    };
    void run();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!pickerOpen) return;
    let active = true;
    const run = async () => {
      setSchoolsLoading(true);
      setErrorMessage("");
      if (!syncStarted.current) {
        syncStarted.current = true;
        const { data, error } = await supabase.functions.invoke("school-directory", { body: { action: "sync" } });
        if (error || data?.error) {
          syncStarted.current = false;
          setErrorMessage(data?.error || error?.message || "De DUO-schoollijst kon niet worden bijgewerkt.");
        }
      }

      const db = supabase as any;
      let query = db.from("school_directory")
        .select("id,sector,institution_code,institution_name,city,school_auth_methods(provider,display_name,status,scopes,notes)")
        .eq("is_active", true);
      const clean = search.trim().replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
      if (clean.length >= 2) {
        const pattern = clean.replace(/\s+/g, "%");
        query = query.or(`institution_name.ilike.%${pattern}%,city.ilike.%${pattern}%,institution_code.ilike.%${pattern}%`);
      }
      const { data, error } = await query.order("institution_name").limit(15);
      if (!active) return;
      if (error) {
        setErrorMessage("Scholen konden niet worden opgehaald. Probeer het opnieuw.");
        setSchools([]);
      } else {
        setSchools((data || []) as SchoolSearchResult[]);
      }
      setSchoolsLoading(false);
    };
    const timer = window.setTimeout(() => { void run(); }, search.trim().length >= 2 ? 220 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [pickerOpen, search]);

  const handleLink = async (school: SchoolSearchResult) => {
    const azure = (school.school_auth_methods || []).find((method) => method.provider === "azure");
    if (!azure || azure.status !== "active") {
      setSelectedSchool(school);
      setErrorMessage(azure?.notes || "De schoollogin voor deze instelling is nog niet door Grutto aangesloten.");
      return;
    }
    if (!user) return;

    setLinking(true);
    setErrorMessage("");
    try {
      localStorage.setItem("grutto_pending_school_link", JSON.stringify({
        userId: user.id,
        schoolId: school.id,
        schoolName: school.institution_name,
        sector: school.sector,
        linkExistingAccount: true,
      }));
      const scopes = [...new Set([
        "email", "openid", "profile", "offline_access",
        "https://graph.microsoft.com/User.Read",
        ...(azure.scopes || []).filter((scope) => scope !== "https://graph.microsoft.com/Calendars.Read"),
      ])].join(" ");
      const desktop = isTauri();
      const desktopCallback = "https://gruttostudy.pages.dev/auth?schoolLogin=1&desktop=1";
      const { data, error } = await supabase.auth.linkIdentity({
        provider: "azure",
        options: {
          redirectTo: desktop
            ? "https://gruttostudy.pages.dev/auth?schoolLink=1&next=%2Faccount"
            : new URL("/auth?schoolLink=1&next=%2Faccount", window.location.origin).toString(),
          scopes,
          queryParams: { prompt: "select_account" },
          skipBrowserRedirect: desktop,
        },
      });
      if (error) throw error;
      if (desktop) {
        if (!data.url) throw new Error("Microsoft heeft geen koppelingslink teruggegeven.");
        const returnedUrl = await invoke<string>("open_school_oauth_window", {
          oauthUrl: data.url,
          callbackUrl: desktopCallback,
        });
        const callback = new URL(returnedUrl);
        const oauthError = callback.searchParams.get("error_description") || callback.searchParams.get("error");
        if (oauthError) throw new Error(oauthError);
        const code = callback.searchParams.get("code")
          || new URLSearchParams(callback.hash.replace(/^#/, "")).get("code");
        if (!code) throw new Error("Microsoft heeft geen geldige koppelingscode teruggegeven.");
        const { error: sessionError } = await supabase.auth.exchangeCodeForSession(code);
        if (sessionError) throw sessionError;

        const { data: sessionData, error: readSessionError } = await supabase.auth.getSession();
        if (readSessionError) throw readSessionError;
        const providerToken = (sessionData.session as (typeof sessionData.session & { provider_token?: string | null }))?.provider_token;
        if (!providerToken) throw new Error("Microsoft heeft geen profieltoegang teruggegeven.");
        const { data: linkData, error: linkError } = await supabase.functions.invoke("microsoft-school-account-link", {
          body: { school_id: school.id, access_token: providerToken },
        });
        if (linkError || linkData?.error) {
          throw new Error(linkData?.error || linkError?.message || "Schoolaccount koppelen is mislukt.");
        }
        localStorage.removeItem("grutto_pending_school_link");
        setPickerOpen(false);
        setSelectedSchool(null);
        await loadLink();
        setLinking(false);
        toast.success("Microsoft-schoolaccount gekoppeld");
      }
    } catch (error) {
      localStorage.removeItem("grutto_pending_school_link");
      const message = error instanceof Error ? error.message : "Schoolaccount koppelen is mislukt.";
      setErrorMessage(message.includes("manual") || message.includes("link")
        ? "Het koppelen van extra loginmethoden moet eerst worden ingeschakeld in Supabase Auth (Manual Identity Linking)."
        : message);
      setLinking(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <GraduationCap className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">Schoolaccount</p>
            {link?.school_verified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                <CheckCircle2 className="h-3 w-3" /> School bevestigd
              </span>
            )}
          </div>
          {loading ? (
            <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Koppeling controleren…</p>
          ) : link ? (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                {link.school_directory?.institution_name || "School"}{link.school_directory?.city ? " · " + link.school_directory.city : ""}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{link.external_email || link.display_name || "Microsoft-schoolaccount"} · Microsoft 365</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {link.last_calendar_sync_at
                  ? "Outlook laatst geïmporteerd: " + formatDate(link.last_calendar_sync_at)
                  : "Schoolaccount gekoppeld. Outlook-agenda is een aparte, optionele koppeling."}
              </p>
              {!link.school_verified && (
                <p className="mt-1 text-[11px] text-muted-foreground">De schoolkeuze is opgeslagen. De bijbehorende Microsoft-tenant is nog niet door de school bevestigd.</p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Nog geen schoolaccount gekoppeld. Koppel je schoolidentiteit aan dit bestaande Grutto-account.
            </p>
          )}
        </div>
        <Link2 className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
      </div>

      {!link && !loading && (
        <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => { setPickerOpen((open) => !open); setSelectedSchool(null); setErrorMessage(""); }} disabled={linking}>
          <School className="mr-2 h-4 w-4" /> Schoolaccount koppelen
        </Button>
      )}

      {pickerOpen && !link && (
        <div className="space-y-3 rounded-xl bg-muted/30 p-3">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Terug naar scholen zoeken" onClick={() => { setSelectedSchool(null); setErrorMessage(""); }} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-background">
              <ArrowLeft className="h-4 w-4" />
            </button>
            <p className="text-sm font-semibold">Zoek je school</p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => { setSearch(event.target.value); setSelectedSchool(null); setErrorMessage(""); }} placeholder="Schoolnaam, plaats of BRIN-code" className="h-10 rounded-xl pl-9" />
          </div>
          {!selectedSchool ? (
            <div className="max-h-52 space-y-1 overflow-y-auto">
              {schoolsLoading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Scholen ophalen…</div>
              ) : schools.length ? schools.map((school) => (
                <button key={school.id} type="button" onClick={() => { setSelectedSchool(school); setErrorMessage(""); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-background">
                  <School className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{school.institution_name}</span>
                    <span className="block text-xs text-muted-foreground">{[school.city, school.sector, school.institution_code].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              )) : <p className="py-3 text-center text-sm text-muted-foreground">{search.trim().length >= 2 ? "Geen school gevonden." : "Typ de naam van je school om te zoeken."}</p>}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl bg-background p-3">
              <p className="text-sm font-semibold">{selectedSchool.institution_name}</p>
              <p className="text-xs text-muted-foreground">{[selectedSchool.city, selectedSchool.sector, selectedSchool.institution_code].filter(Boolean).join(" · ")}</p>
              {(() => {
                const method = (selectedSchool.school_auth_methods || []).find((item) => item.provider === "azure");
                return method?.status === "active" ? (
                  <>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Microsoft vraagt alleen toegang tot je basisprofiel om je schoolidentiteit te koppelen. Outlook-agenda-toegang vraag je later apart aan via Agenda-integraties.
                  </p>
                  <Button type="button" size="sm" className="w-full rounded-full" onClick={() => void handleLink(selectedSchool)} disabled={linking}>
                    {linking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}
                    {linking ? "Microsoft koppelen…" : "Koppel Microsoft 365"}
                  </Button>
                  </>
                ) : (
                  <p className="rounded-lg border border-dashed p-3 text-xs leading-relaxed text-muted-foreground">
                    {method?.notes || ((selectedSchool.sector === "VO" || selectedSchool.sector === "MBO")
                      ? "Veel scholen in het VO en MBO gebruiken Kennisnet Entree. Grutto heeft de aansluiting van deze school nog niet bevestigd en moet eerst als serviceprovider worden geregistreerd."
                      : "De instelling staat in het DUO RIO-register, maar Grutto heeft de officiële loginprovider voor deze school nog niet vastgesteld.")}
                  </p>
                );
              })()}
            </div>
          )}
          {errorMessage && <p className="text-xs text-destructive">{errorMessage}</p>}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Voor het koppelen van een tweede loginmethode moet Supabase Manual Identity Linking ondersteunen en ingeschakeld hebben. Grutto bewaart geen Microsoft-wachtwoord.
          </p>
        </div>
      )}
    </div>
  );
}
