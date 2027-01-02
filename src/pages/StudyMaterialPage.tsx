import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { PageTitle } from "@/components/PageTitle";
import { ArrowLeft, BookOpen, ExternalLink, Loader2, Play, Search } from "lucide-react";

type PageType = "book" | "method";
type Textbook = { id: string; title: string; edition: string | null; education_level: string | null; grade_scope: string | null; cover_url: string | null; };
type Resource = {
  id: string; title: string; subjectName: string; methodName: string; methodId: string;
  bookId?: string; edition?: string | null; educationLevel?: string | null;
  gradeScope?: string | null; coverUrl?: string | null; books: Textbook[];
};
type ResourceSet = { id: string; title: string; description: string; emoji: string; is_public: boolean; updated_at: string; cardsCount: number; };
type CatalogChannel = { id: string; name: string; youtube_username: string | null; youtube_url: string; youtube_channel_id: string | null; subject_names: string[]; sort_order: number; };
type YouTubeVideo = { videoId: string; title: string; description: string; publishedAt: string | null; thumbnailUrl: string | null; channelTitle: string; channelDbId: string; channelUrl: string; tags: string[]; };

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] || null : value || null;
}
function relativeDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

export default function StudyMaterialPage({ type }: { type: PageType }) {
  const { bookId, methodId } = useParams<{ bookId: string; methodId: string }>();
  const resourceId = type === "book" ? bookId : methodId;
  const { user } = useAuth();
  const navigate = useNavigate();
  const [resource, setResource] = useState<Resource | null>(null);
  const [sets, setSets] = useState<ResourceSet[]>([]);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [setQuery, setSetQuery] = useState("");
  const [videoQuery, setVideoQuery] = useState("");

  useEffect(() => {
    if (!user || !resourceId) return;
    let active = true;
    const db = supabase as any;
    const load = async () => {
      setLoading(true); setPageError(null); setVideoError(null); setResource(null); setSets([]); setVideos([]);
      try {
        let nextResource: Resource | null = null;
        if (type === "book") {
          const { data, error } = await db.from("study_textbooks")
            .select("id,title,edition,education_level,grade_scope,cover_url,method_id,study_textbook_methods(id,method_name,subject_name,source_url)")
            .eq("id", resourceId).eq("is_active", true).maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("Dit lesboek staat niet (meer) in de catalogus.");
          const method = relationOne(data.study_textbook_methods);
          if (!method) throw new Error("De boekenreeks van dit lesboek kon niet worden gevonden.");
          nextResource = {
            id: data.id, title: data.title, subjectName: method.subject_name, methodName: method.method_name,
            methodId: method.id, bookId: data.id, edition: data.edition, educationLevel: data.education_level,
            gradeScope: data.grade_scope, coverUrl: data.cover_url, books: [],
          };
        } else {
          const { data, error } = await db.from("study_textbook_methods")
            .select("id,method_name,subject_name,source_url,study_textbooks(id,title,edition,education_level,grade_scope,cover_url,is_active)")
            .eq("id", resourceId).eq("is_active", true).maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("Deze lesmethode staat niet (meer) in de catalogus.");
          const books = ((data.study_textbooks || []) as (Textbook & { is_active?: boolean })[]).filter((book) => book.is_active !== false);
          nextResource = { id: data.id, title: data.method_name, subjectName: data.subject_name, methodName: data.method_name, methodId: data.id, books };
        }
        if (!active || !nextResource) return;
        setResource(nextResource);

        let setQueryBuilder = db.from("study_sets")
          .select("id,title,description,emoji,is_public,updated_at,method_id,textbook_id")
          .order("updated_at", { ascending: false }).limit(250);
        if (type === "book") {
          setQueryBuilder = setQueryBuilder.or(`textbook_id.eq.${nextResource.bookId},and(textbook_id.is.null,method_id.eq.${nextResource.methodId})`);
        } else {
          setQueryBuilder = setQueryBuilder.eq("method_id", nextResource.methodId);
        }

        const [setsResult, channelsResult] = await Promise.all([
          setQueryBuilder,
          db.from("youtube_channels").select("id,name,youtube_username,youtube_url,youtube_channel_id,subject_names,sort_order")
            .contains("subject_names", [nextResource.subjectName]).order("sort_order", { ascending: true }).limit(20),
        ]);
        if (setsResult.error) throw setsResult.error;
        const setRows = setsResult.data || [];
        const setIds = setRows.map((row: any) => row.id);
        let counts = new Map<string, number>();
        if (setIds.length) {
          const { data: cardRows, error: cardError } = await db.from("study_cards").select("set_id").in("set_id", setIds);
          if (cardError) throw cardError;
          for (const card of cardRows || []) counts.set(card.set_id, (counts.get(card.set_id) || 0) + 1);
        }
        if (!active) return;
        setSets(setRows.map((row: any) => ({
          id: row.id, title: row.title || "Naamloze studieset", description: row.description || "",
          emoji: row.emoji || "📚", is_public: row.is_public === true, updated_at: row.updated_at,
          cardsCount: counts.get(row.id) || 0,
        })));

        if (channelsResult.error) { setVideoError("De gekoppelde YouTube-kanalen konden niet worden geladen."); return; }
        const channels = (channelsResult.data || []) as CatalogChannel[];
        if (!channels.length) return;
        setLoadingVideos(true);
        try {
          const channelLookup = await supabase.functions.invoke("youtube-library", { body: { action: "channels", channelDbIds: channels.map((channel) => channel.id) } });
          if (channelLookup.error || channelLookup.data?.error) throw new Error(channelLookup.data?.error || channelLookup.error?.message || "De YouTube-kanalen konden niet worden opgehaald.");
          const resolvedChannels = new Map<string, any>();
          for (const result of channelLookup.data?.channels || []) if (result.channel) resolvedChannels.set(result.channelDbId, result.channel);
          const videoResults = await Promise.all(channels.map(async (channel) => {
            const meta = resolvedChannels.get(channel.id);
            if (!meta?.uploadsPlaylistId) return [];
            const { data, error } = await supabase.functions.invoke("youtube-library", { body: { action: "videos", uploadsPlaylistId: meta.uploadsPlaylistId } });
            if (error || data?.error) return [];
            return ((data?.videos || []) as any[]).map((video) => ({ ...video, channelDbId: channel.id, channelUrl: channel.youtube_url } as YouTubeVideo));
          }));
          const uniqueVideos = new Map<string, YouTubeVideo>();
          for (const video of videoResults.flat()) if (!uniqueVideos.has(video.videoId)) uniqueVideos.set(video.videoId, video);
          const orderedVideos = [...uniqueVideos.values()].sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());
          if (active) setVideos(orderedVideos);
        } catch (error) {
          console.error("Gekoppelde lesvideo’s konden niet worden geladen:", error);
          if (active) setVideoError(error instanceof Error ? error.message : "De gekoppelde lesvideo’s konden niet worden geladen.");
        }
      } catch (error) {
        console.error("StudyGo-lesmateriaalpagina kon niet worden geladen:", error);
        if (active) setPageError(error instanceof Error ? error.message : "De lesmateriaalpagina kon niet worden geladen.");
      } finally {
        if (active) { setLoading(false); setLoadingVideos(false); }
      }
    };
    void load();
    return () => { active = false; };
  }, [type, resourceId, user?.id]);

  const visibleSets = useMemo(() => {
    const query = setQuery.trim().toLocaleLowerCase("nl");
    return sets.filter((set) => !query || [set.title, set.description].some((value) => value.toLocaleLowerCase("nl").includes(query)));
  }, [sets, setQuery]);
  const visibleVideos = useMemo(() => {
    const query = videoQuery.trim().toLocaleLowerCase("nl");
    return videos.filter((video) => !query || [video.title, video.description, video.channelTitle, ...(video.tags || [])].join(" ").toLocaleLowerCase("nl").includes(query));
  }, [videos, videoQuery]);

  if (loading) return <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (pageError || !resource) return (
    <div className="mx-auto max-w-4xl space-y-4 py-8">
      <Button type="button" variant="ghost" className="rounded-full" onClick={() => navigate("/flashcards")}><ArrowLeft className="mr-2 h-4 w-4" /> Terug naar Flashcards</Button>
      <Card className="rounded-2xl"><CardContent className="p-8 text-center text-sm text-muted-foreground">{pageError || "Lesmateriaal niet gevonden."}</CardContent></Card>
    </div>
  );

  return (
    <div className="w-full space-y-8">
      <div className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" onClick={() => navigate("/flashcards")} aria-label="Terug naar Flashcards"><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{type === "book" ? "Lesboek" : "Lesmethode / boekenreeks"} · {resource.subjectName}</p>
          <PageTitle>{resource.title}</PageTitle>
          {type === "book" && resource.edition && <p className="mt-1 text-sm text-muted-foreground">{[resource.edition, resource.educationLevel, resource.gradeScope].filter(Boolean).join(" · ")}</p>}
        </div>
        {type === "book" && resource.coverUrl && <img src={resource.coverUrl} alt={resource.title} className="h-24 w-16 shrink-0 rounded-lg border object-cover shadow-sm" />}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>Boekenreeks:</span>
        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => navigate(`/flashcards/lesmethoden/${encodeURIComponent(resource.methodId)}`)}>{resource.methodName}</button>
        {type === "method" && <span>· {resource.books.length} beschikbare boek-/editievermeldingen</span>}
      </div>

      {type === "method" && resource.books.length > 0 && (
        <section className="space-y-3">
          <div><h2 className="text-lg font-semibold">Boeken en edities</h2><p className="text-sm text-muted-foreground">Open een specifieke editie om de bijbehorende studiesets en video’s te bekijken.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {resource.books.map((book) => (
              <button key={book.id} type="button" onClick={() => navigate(`/flashcards/boeken/${book.id}`)} className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition hover:border-primary/50 hover:shadow-md">
                {book.cover_url ? <img src={book.cover_url} alt="" className="h-20 w-14 shrink-0 rounded object-cover" loading="lazy" /> : <span className="flex h-20 w-14 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground"><BookOpen className="h-6 w-6" /></span>}
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{book.title}</span><span className="mt-1 block text-xs text-muted-foreground">{[book.edition, book.education_level, book.grade_scope].filter(Boolean).join(" · ")}</span></span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Gekoppelde studiesets</h2><p className="text-sm text-muted-foreground">{sets.length} studiesets gekoppeld aan {type === "book" ? "dit boek of de boekenreeks" : "deze lesmethode"}.</p></div>
          {sets.length > 0 && <div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={setQuery} onChange={(event) => setSetQuery(event.target.value)} placeholder="Zoek in studiesets..." className="pl-9" /></div>}
        </div>
        {visibleSets.length === 0 ? (
          <Card className="rounded-2xl"><CardContent className="p-7 text-center text-sm text-muted-foreground">{sets.length ? "Geen studiesets gevonden voor deze zoekterm." : "Er zijn nog geen studiesets aan dit lesmateriaal gekoppeld."}</CardContent></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSets.map((set) => <button key={set.id} type="button" onClick={() => navigate(`/flashcards/${set.id}`)} className="min-w-0 rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/50 hover:shadow-md">
              <div className="flex items-center gap-2"><span className="text-2xl">{set.emoji}</span><span className="truncate font-semibold">{set.title}</span></div>
              {set.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{set.description}</p>}
              <p className="mt-3 text-xs text-muted-foreground">{set.cardsCount} kaarten{set.is_public ? " · Openbaar" : ""}</p>
            </button>)}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Gekoppelde lesvideo’s</h2><p className="text-sm text-muted-foreground">Video’s uit de YouTube-kanalen die in Grutto aan {resource.subjectName} zijn gekoppeld.</p></div>
          {videos.length > 0 && <div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={videoQuery} onChange={(event) => setVideoQuery(event.target.value)} placeholder="Zoek in video’s..." className="pl-9" /></div>}
        </div>
        {loadingVideos ? <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Video’s van vakkanalen ophalen…</div>
        : videoError ? <Card className="rounded-2xl"><CardContent className="p-7 text-center text-sm text-muted-foreground">{videoError}</CardContent></Card>
        : visibleVideos.length === 0 ? <Card className="rounded-2xl"><CardContent className="p-7 text-center text-sm text-muted-foreground">{videos.length ? "Geen video’s gevonden voor deze zoekterm." : "Er zijn nog geen video’s beschikbaar van de gekoppelde vakkanalen."}</CardContent></Card>
        : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleVideos.map((video) => <a key={video.videoId} href={`https://www.youtube.com/watch?v=${video.videoId}`} target="_blank" rel="noreferrer" className="group min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:border-primary/50 hover:shadow-md">
            <div className="relative aspect-video overflow-hidden bg-muted"><img src={video.thumbnailUrl || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]" /><span className="absolute inset-0 flex items-center justify-center"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-black shadow"><Play className="ml-0.5 h-5 w-5 fill-current" /></span></span></div>
            <div className="space-y-1 p-3"><p className="line-clamp-2 text-sm font-semibold">{video.title}</p><p className="truncate text-xs text-muted-foreground">{video.channelTitle}</p><p className="text-xs text-muted-foreground">{relativeDate(video.publishedAt)}</p><span className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-primary">Bekijk op YouTube <ExternalLink className="h-3 w-3" /></span></div>
          </a>)}
        </div>}
      </section>
    </div>
  );
}
