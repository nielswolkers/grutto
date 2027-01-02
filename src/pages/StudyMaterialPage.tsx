import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageTitle } from "@/components/PageTitle";
import { ArrowLeft, BookOpen, ExternalLink, Loader2, Play, Search } from "lucide-react";

type PageType = "book" | "method";
type Textbook = {
  id: string;
  title: string;
  edition: string | null;
  education_level: string | null;
  grade_scope: string | null;
  cover_url: string | null;
};
type Resource = {
  id: string;
  title: string;
  subjectName: string;
  methodName: string;
  methodId: string;
  bookId?: string;
  edition?: string | null;
  educationLevel?: string | null;
  gradeScope?: string | null;
  coverUrl?: string | null;
  books: Textbook[];
};
type ResourceSet = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  is_public: boolean;
  updated_at: string;
  cardsCount: number;
  searchText: string;
};
type CatalogChannel = {
  id: string;
  name: string;
  youtube_username: string | null;
  youtube_url: string;
  youtube_channel_id: string | null;
  subject_names: string[];
  sort_order: number;
};
type YouTubeVideo = {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  channelTitle: string;
  channelDbId: string;
  channelUrl: string;
  tags: string[];
};
type VideoPageState = {
  uploadsPlaylistId: string;
  nextPageToken: string;
  afterVideoId: string | null;
};

function relationOne<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] || null : value || null;
}
function normalizeSearch(value: string | null | undefined) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("nl")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function relativeDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}


function getGradeOptions(book: Textbook | null): string[] {
  if (!book) return ["6 vwo"];
  const education = normalizeSearch(book.education_level || "");
  const scopeRaw = String(book.grade_scope || "").toLowerCase();
  const scope = normalizeSearch(scopeRaw);
  const levels: Array<{ key: string; label: string; max: number }> = [
    { key: "vmbo", label: "vmbo-t", max: 4 },
    { key: "havo", label: "havo", max: 5 },
    { key: "vwo", label: "vwo", max: 6 },
  ];
  const options: string[] = [];
  for (const level of levels) {
    if (education && !education.includes(level.key) && !(level.key === "vmbo" && education.includes("vmbo t"))) continue;
    for (let grade = 1; grade <= level.max; grade += 1) {
      const explicitRange = scopeRaw.match(new RegExp(level.key + "\\s+(\\d)\\s*[–-]\\s*(\\d)", "i"));
      if (explicitRange && (grade < Number(explicitRange[1]) || grade > Number(explicitRange[2]))) continue;
      if (!explicitRange && scope.includes("onderbouw") && grade > 3) continue;
      if (!explicitRange && scope.includes("bovenbouw") && grade < (level.key === "vmbo" ? 3 : 4)) continue;
      options.push(grade + " " + level.label);
    }
  }
  return options.length ? options : ["6 vwo"];
}

export default function StudyMaterialPage({ type }: { type: PageType }) {
  const { bookId, methodId } = useParams<{ bookId: string; methodId: string }>();
  const resourceId = type === "book" ? bookId : methodId;
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedBookId = searchParams.get("book");
  const requestedGrade = searchParams.get("grade");
  const [chapterQuery, setChapterQuery] = useState("");
  const [chapters, setChapters] = useState<Array<{ id: string; grade_level: string; chapter_number: number; title: string; sort_order: number }>>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [resource, setResource] = useState<Resource | null>(null);
  const [sets, setSets] = useState<ResourceSet[]>([]);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [videoPaging, setVideoPaging] = useState<Record<string, VideoPageState>>({});
  const [loading, setLoading] = useState(true);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [loadingMoreVideos, setLoadingMoreVideos] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [setQuery, setSetQuery] = useState("");
  const [videoQuery, setVideoQuery] = useState("");

  useEffect(() => {
    if (!user || !resourceId) return;
    let active = true;
    const db = supabase as any;

    const load = async () => {
      setLoading(true);
      setLoadingVideos(true);
      setPageError(null);
      setVideoError(null);
      setResource(null);
      setSets([]);
      setVideos([]);
      setVideoPaging({});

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
          const { data: siblingBooks, error: siblingBooksError } = await db.from("study_textbooks")
            .select("id,title,edition,education_level,grade_scope,cover_url")
            .eq("method_id", method.id)
            .eq("is_active", true)
            .order("sort_order")
            .order("edition");
          if (siblingBooksError) throw siblingBooksError;
          nextResource = {
            id: data.id,
            title: data.title,
            subjectName: method.subject_name,
            methodName: method.method_name,
            methodId: method.id,
            bookId: data.id,
            edition: data.edition,
            educationLevel: data.education_level,
            gradeScope: data.grade_scope,
            coverUrl: data.cover_url,
            books: (siblingBooks || []) as Textbook[],
          };
        } else {
          const { data, error } = await db.from("study_textbook_methods")
            .select("id,method_name,subject_name,source_url,study_textbooks(id,title,edition,education_level,grade_scope,cover_url,is_active)")
            .eq("id", resourceId).eq("is_active", true).maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("Deze lesmethode staat niet (meer) in de catalogus.");
          const books = ((data.study_textbooks || []) as (Textbook & { is_active?: boolean })[])
            .filter((book) => book.is_active !== false)
            .sort((a, b) => String(a.edition || "").localeCompare(String(b.edition || ""), "nl", { numeric: true }));
          nextResource = {
            id: data.id,
            title: data.method_name,
            subjectName: data.subject_name,
            methodName: data.method_name,
            methodId: data.id,
            books,
          };
        }
        if (!active || !nextResource) return;
        setResource(nextResource);

        const setSelection = "id,title,description,emoji,is_public,updated_at,method_id,textbook_id";
        const makeSetQuery = () => db.from("study_sets")
          .select(setSelection)
          .order("updated_at", { ascending: false })
          .limit(1000);

        let setRows: any[] = [];
        if (type === "book") {
          // A book page includes sets attached to this exact edition plus general
          // sets attached to the parent method (where no edition was selected).
          const [bookSetsResult, generalMethodSetsResult] = await Promise.all([
            makeSetQuery().eq("textbook_id", nextResource.bookId),
            makeSetQuery().eq("method_id", nextResource.methodId).is("textbook_id", null),
          ]);
          if (bookSetsResult.error) throw bookSetsResult.error;
          if (generalMethodSetsResult.error) throw generalMethodSetsResult.error;
          const uniqueSets = new Map<string, any>();
          for (const row of [...(bookSetsResult.data || []), ...(generalMethodSetsResult.data || [])]) {
            uniqueSets.set(row.id, row);
          }
          setRows = [...uniqueSets.values()].sort((a, b) =>
            new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
          );
        } else {
          const { data, error } = await makeSetQuery().eq("method_id", nextResource.methodId);
          if (error) throw error;
          setRows = data || [];
        }

        const setIds = setRows.map((row) => row.id);
        const cardsBySet = new Map<string, Array<{ term: string; definition: string }>>();
        if (setIds.length) {
          const { data: cardRows, error: cardError } = await db.from("study_cards")
            .select("set_id,term,definition")
            .in("set_id", setIds);
          if (cardError) throw cardError;
          for (const card of cardRows || []) {
            const current = cardsBySet.get(card.set_id) || [];
            current.push({ term: card.term || "", definition: card.definition || "" });
            cardsBySet.set(card.set_id, current);
          }
        }
        if (!active) return;
        setSets(setRows.map((row) => {
          const cards = cardsBySet.get(row.id) || [];
          return {
            id: row.id,
            title: row.title || "Naamloze studieset",
            description: row.description || "",
            emoji: row.emoji || "📚",
            is_public: row.is_public === true,
            updated_at: row.updated_at,
            cardsCount: cards.length,
            searchText: cards.map((card) => card.term + " " + card.definition).join(" "),
          };
        }));

        // Channel assignments are matched case- and accent-insensitively. This
        // avoids silently missing a channel because its subject label differs
        // only in spelling or capitalization.
        const { data: channelsData, error: channelsError } = await db.from("youtube_channels")
          .select("id,name,youtube_username,youtube_url,youtube_channel_id,subject_names,sort_order")
          .order("sort_order", { ascending: true })
          .limit(100);
        if (channelsError) throw new Error("De gekoppelde YouTube-kanalen konden niet worden geladen.");
        const subjectNeedle = normalizeSearch(nextResource.subjectName);
        const channels = ((channelsData || []) as CatalogChannel[]).filter((channel) =>
          (channel.subject_names || []).some((subject) => normalizeSearch(subject) === subjectNeedle)
        );
        if (!channels.length) return;

        const channelLookup = await supabase.functions.invoke("youtube-library", {
          body: { action: "channels", channelDbIds: channels.map((channel) => channel.id) },
        });
        if (channelLookup.error || channelLookup.data?.error) {
          throw new Error(channelLookup.data?.error || channelLookup.error?.message || "De YouTube-kanalen konden niet worden opgehaald.");
        }

        const resolvedChannels = new Map<string, any>();
        const channelErrors: string[] = [];
        for (const result of channelLookup.data?.channels || []) {
          if (result.channel) resolvedChannels.set(result.channelDbId, result.channel);
          else if (result.error) channelErrors.push(result.error);
        }

        const initialVideoResults = await Promise.all(channels.map(async (channel) => {
          const meta = resolvedChannels.get(channel.id);
          if (!meta?.uploadsPlaylistId) return { channel, videos: [] as YouTubeVideo[], paging: null as VideoPageState | null, error: null as string | null };
          const { data, error } = await supabase.functions.invoke("youtube-library", {
            body: { action: "videos", uploadsPlaylistId: meta.uploadsPlaylistId },
          });
          if (error || data?.error) {
            return {
              channel,
              videos: [] as YouTubeVideo[],
              paging: null as VideoPageState | null,
              error: data?.error || error?.message || "Video’s konden niet worden opgehaald.",
            };
          }
          const channelVideos = ((data?.videos || []) as any[]).map((video) => ({
            ...video,
            channelTitle: video.channelTitle || meta.title || channel.name,
            channelDbId: channel.id,
            channelUrl: channel.youtube_url,
          } as YouTubeVideo));
          return {
            channel,
            videos: channelVideos,
            paging: data?.nextPageToken ? {
              uploadsPlaylistId: meta.uploadsPlaylistId,
              nextPageToken: data.nextPageToken,
              afterVideoId: channelVideos[channelVideos.length - 1]?.videoId || null,
            } : null,
            error: null as string | null,
          };
        }));

        const uniqueVideos = new Map<string, YouTubeVideo>();
        const nextPaging: Record<string, VideoPageState> = {};
        for (const result of initialVideoResults) {
          for (const video of result.videos) if (!uniqueVideos.has(video.videoId)) uniqueVideos.set(video.videoId, video);
          if (result.paging) nextPaging[result.channel.id] = result.paging;
          if (result.error) channelErrors.push(result.error);
        }
        const orderedVideos = [...uniqueVideos.values()].sort((a, b) =>
          new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime()
        );
        if (active) {
          setVideos(orderedVideos);
          setVideoPaging(nextPaging);
          if (channelErrors.length) setVideoError([...new Set(channelErrors)].join(" "));
        }
      } catch (error) {
        console.error("StudyGo-lesmateriaalpagina kon niet worden geladen:", error);
        if (active) setPageError(error instanceof Error ? error.message : "De lesmateriaalpagina kon niet worden geladen.");
      } finally {
        if (active) {
          setLoading(false);
          setLoadingVideos(false);
        }
      }
    };

    void load();
    return () => { active = false; };
  }, [type, resourceId, user?.id]);

  const selectedBook = useMemo<Textbook | null>(() => {
    if (!resource) return null;
    if (type === "book") {
      return resource.books.find((book) => book.id === (requestedBookId || resource.bookId))
        || {
          id: resource.bookId || resource.id,
          title: resource.title,
          edition: resource.edition || null,
          education_level: resource.educationLevel || null,
          grade_scope: resource.gradeScope || null,
          cover_url: resource.coverUrl || null,
        };
    }
    return resource.books.find((book) => book.id === requestedBookId) || resource.books[0] || null;
  }, [resource, type, requestedBookId]);

  const gradeOptions = useMemo(() => getGradeOptions(selectedBook), [selectedBook]);
  const selectedGrade = requestedGrade && gradeOptions.includes(requestedGrade)
    ? requestedGrade
    : gradeOptions.includes("6 vwo") ? "6 vwo" : gradeOptions[0] || "6 vwo";

  useEffect(() => {
    if (!user || !selectedBook?.id || !selectedGrade) {
      setChapters([]);
      setChaptersLoading(false);
      return;
    }
    let active = true;
    setChaptersLoading(true);
    const db = supabase as any;
    db.from("study_textbook_chapters")
      .select("id,grade_level,chapter_number,title,sort_order")
      .eq("textbook_id", selectedBook.id)
      .eq("grade_level", selectedGrade)
      .order("sort_order", { ascending: true })
      .then(({ data, error }: any) => {
        if (!active) return;
        if (error) {
          console.warn("Hoofdstukken konden niet worden geladen:", error.message);
          setChapters([]);
        } else {
          setChapters((data || []) as typeof chapters);
        }
        setChaptersLoading(false);
      });
    return () => { active = false; };
  }, [user?.id, selectedBook?.id, selectedGrade]);

  const visibleChapters = useMemo(() => {
    const query = normalizeSearch(chapterQuery);
    return chapters.filter((chapter) =>
      !query || normalizeSearch(chapter.chapter_number + " " + chapter.title).includes(query)
    );
  }, [chapters, chapterQuery]);

  const changeBook = (bookId: string) => {
    if (!resource) return;
    const book = resource.books.find((candidate) => candidate.id === bookId);
    const options = getGradeOptions(book || null);
    const grade = options.includes(selectedGrade) ? selectedGrade : options.includes("6 vwo") ? "6 vwo" : options[0];
    const params = new URLSearchParams(searchParams);
    params.set("book", bookId);
    if (grade) params.set("grade", grade);
    navigate("/flashcards/lesmethoden/" + encodeURIComponent(resource.methodId) + "?" + params.toString());
    setChapterQuery("");
  };

  const changeGrade = (grade: string) => {
    const params = new URLSearchParams(searchParams);
    if (selectedBook?.id) params.set("book", selectedBook.id);
    params.set("grade", grade);
    if (type === "book" && resource) {
      navigate("/flashcards/lesmethoden/" + encodeURIComponent(resource.methodId) + "?" + params.toString(), { replace: true });
    } else {
      setSearchParams(params, { replace: true });
    }
  };

  const loadMoreVideos = async () => {
    if (loadingMoreVideos) return;
    const currentPaging = videoPaging;
    const entries = Object.entries(currentPaging);
    if (!entries.length) return;

    setLoadingMoreVideos(true);
    const nextPaging: Record<string, VideoPageState> = { ...currentPaging };
    const newVideos: YouTubeVideo[] = [];
    const errors: string[] = [];

    try {
      const results = await Promise.all(entries.map(async ([channelDbId, state]) => {
        const { data, error } = await supabase.functions.invoke("youtube-library", {
          body: {
            action: "videos",
            uploadsPlaylistId: state.uploadsPlaylistId,
            pageToken: state.nextPageToken,
            afterVideoId: state.afterVideoId || undefined,
          },
        });
        if (error || data?.error) {
          return { channelDbId, state, videos: [] as YouTubeVideo[], nextPageToken: null as string | null, error: data?.error || error?.message || "Meer video’s ophalen is mislukt." };
        }
        const batch = ((data?.videos || []) as any[]).map((video) => ({
          ...video,
          channelDbId,
          channelUrl: videos.find((existing) => existing.channelDbId === channelDbId)?.channelUrl || "",
        } as YouTubeVideo));
        return {
          channelDbId,
          state,
          videos: batch,
          nextPageToken: (data?.nextPageToken as string | null) || null,
          error: null as string | null,
        };
      }));

      for (const result of results) {
        newVideos.push(...result.videos);
        if (result.error) errors.push(result.error);
        if (!result.nextPageToken || result.videos.length === 0) {
          delete nextPaging[result.channelDbId];
        } else {
          nextPaging[result.channelDbId] = {
            ...result.state,
            nextPageToken: result.nextPageToken,
            afterVideoId: result.videos[result.videos.length - 1]?.videoId || result.state.afterVideoId,
          };
        }
      }

      setVideos((current) => {
        const merged = new Map(current.map((video) => [video.videoId, video]));
        for (const video of newVideos) if (!merged.has(video.videoId)) merged.set(video.videoId, video);
        return [...merged.values()].sort((a, b) =>
          new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime()
        );
      });
      setVideoPaging(nextPaging);
      if (errors.length) setVideoError((current) => [current, ...errors].filter(Boolean).join(" "));
    } catch (error) {
      console.error("Meer lesvideo’s konden niet worden geladen:", error);
      setVideoError(error instanceof Error ? error.message : "Meer lesvideo’s konden niet worden geladen.");
    } finally {
      setLoadingMoreVideos(false);
    }
  };

  const visibleSets = useMemo(() => {
    const query = normalizeSearch(setQuery);
    return sets.filter((set) =>
      !query || normalizeSearch([set.title, set.description, set.searchText].join(" ")).includes(query)
    );
  }, [sets, setQuery]);

  const visibleVideos = useMemo(() => {
    const query = normalizeSearch(videoQuery);
    return videos.filter((video) =>
      !query || normalizeSearch([video.title, video.description, video.channelTitle, ...(video.tags || [])].join(" ")).includes(query)
    );
  }, [videos, videoQuery]);

  if (loading) return (
    <div className="flex min-h-[300px] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
    </div>
  );

  if (pageError || !resource) return (
    <div className="mx-auto max-w-4xl space-y-4 py-8">
      <Button type="button" variant="ghost" className="rounded-full" onClick={() => navigate("/flashcards")}>
        <ArrowLeft className="mr-2 h-4 w-4" /> Terug naar Flashcards
      </Button>
      <Card className="rounded-2xl">
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          {pageError || "Lesmateriaal niet gevonden."}
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div className="w-full space-y-8">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" onClick={() => navigate("/flashcards")} aria-label="Terug naar Flashcards">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary">
            <BookOpen className="h-4 w-4" /> {resource.subjectName}
          </span>
        </div>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {selectedBook?.cover_url && (
            <img src={selectedBook.cover_url} alt={selectedBook.title} className="h-28 w-20 shrink-0 rounded-xl border bg-card object-cover shadow-sm" />
          )}
          <div className="min-w-0 flex-1 space-y-4">
            <div className="min-w-0">
              <PageTitle>{[resource.methodName, selectedGrade, selectedBook?.edition].filter(Boolean).join(" · ") || resource.title}</PageTitle>
              {selectedBook?.grade_scope && <p className="mt-1 text-sm text-muted-foreground">{selectedBook.grade_scope}</p>}
            </div>
            <div className="grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Leerjaar</p>
                <Select value={selectedGrade} onValueChange={changeGrade} disabled={!selectedBook || gradeOptions.length === 0}>
                  <SelectTrigger className="h-10 rounded-xl bg-card"><SelectValue placeholder="Kies leerjaar" /></SelectTrigger>
                  <SelectContent>
                    {gradeOptions.map((grade) => <SelectItem key={grade} value={grade}>{grade}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Editie</p>
                <Select value={selectedBook?.id || ""} onValueChange={changeBook} disabled={!resource.books.length}>
                  <SelectTrigger className="h-10 rounded-xl bg-card"><SelectValue placeholder="Kies editie" /></SelectTrigger>
                  <SelectContent>
                    {resource.books.map((book) => (
                      <SelectItem key={book.id} value={book.id}>
                        {[book.title, book.edition].filter(Boolean).join(" · ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-border/70" />

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Hoofdstukken</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {chapters.length ? `${chapters.length} hoofdstukken voor ${selectedGrade}` : `Inhoud van ${resource.methodName} · ${selectedGrade}`}
            </p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={chapterQuery} onChange={(event) => setChapterQuery(event.target.value)} placeholder="Onderwerp zoeken..." className="h-10 rounded-full pl-9" />
          </div>
        </div>
        {chaptersLoading ? (
          <div className="flex items-center gap-2 rounded-2xl border bg-card p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Hoofdstukken laden...</div>
        ) : visibleChapters.length === 0 ? (
          <Card className="rounded-2xl">
            <CardContent className="p-6 text-sm text-muted-foreground">
              {chapters.length ? "Geen hoofdstukken gevonden voor deze zoekterm." : "De hoofdstukken voor deze editie en dit leerjaar zijn nog niet aan Grutto toegevoegd."}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {visibleChapters.map((chapter) => (
              <div key={chapter.id} className="flex min-h-[64px] items-center gap-3 rounded-2xl border bg-card px-4 py-3 transition-colors hover:border-primary/40">
                <span className="w-9 shrink-0 text-center text-base font-bold tabular-nums text-primary">{chapter.chapter_number}</span>
                <span className="font-medium">{chapter.title}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Gekoppelde studiesets</h2>
            <p className="text-sm text-muted-foreground">
              {sets.length} studiesets gekoppeld aan {type === "book" ? "dit boek en de algemene sets van de boekenreeks" : "deze lesmethode"}.
            </p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={setQuery} onChange={(event) => setSetQuery(event.target.value)} placeholder="Zoek titel, beschrijving of kaartinhoud..." className="pl-9" />
          </div>
        </div>
        {visibleSets.length === 0 ? (
          <Card className="rounded-2xl">
            <CardContent className="p-7 text-center text-sm text-muted-foreground">
              {sets.length ? "Geen studiesets gevonden voor deze zoekterm." : "Er zijn nog geen studiesets aan dit lesmateriaal gekoppeld. Koppel bij het aanmaken of bewerken van een set de juiste lesmethode of editie."}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSets.map((set) => (
              <button key={set.id} type="button" onClick={() => navigate("/flashcards/" + set.id)} className="min-w-0 rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/50 hover:shadow-md">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{set.emoji}</span>
                  <span className="truncate font-semibold">{set.title}</span>
                </div>
                {set.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{set.description}</p>}
                <p className="mt-3 text-xs text-muted-foreground">{set.cardsCount} kaarten{set.is_public ? " · Openbaar" : ""}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Gekoppelde lesvideo’s</h2>
            <p className="text-sm text-muted-foreground">
              Video’s uit de YouTube-kanalen die in Grutto aan {resource.subjectName} zijn gekoppeld. Laad extra pagina’s om ook oudere video’s te doorzoeken.
            </p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={videoQuery} onChange={(event) => setVideoQuery(event.target.value)} placeholder="Zoek in videonaam, beschrijving of kanaal..." className="pl-9" />
          </div>
        </div>
        {videoError && <p className="text-sm text-destructive">{videoError}</p>}
        {loadingVideos ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Video’s van vakkanalen ophalen…
          </div>
        ) : visibleVideos.length === 0 ? (
          <Card className="rounded-2xl">
            <CardContent className="p-7 text-center text-sm text-muted-foreground">
              {videos.length ? "Geen video’s gevonden voor deze zoekterm." : "Er zijn nog geen video’s beschikbaar van de gekoppelde vakkanalen."}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleVideos.map((video) => (
              <a key={video.videoId} href={"https://www.youtube.com/watch?v=" + video.videoId} target="_blank" rel="noreferrer" className="group min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:border-primary/50 hover:shadow-md">
                <div className="relative aspect-video overflow-hidden bg-muted">
                  <img src={video.thumbnailUrl || "https://i.ytimg.com/vi/" + video.videoId + "/hqdefault.jpg"} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]" />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-black shadow">
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    </span>
                  </span>
                </div>
                <div className="space-y-1 p-3">
                  <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{video.channelTitle}</p>
                  <p className="text-xs text-muted-foreground">{relativeDate(video.publishedAt)}</p>
                  <span className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-primary">
                    Bekijk op YouTube <ExternalLink className="h-3 w-3" />
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}
        {Object.keys(videoPaging).length > 0 && !loadingVideos && (
          <div className="flex justify-center pt-2">
            <Button type="button" variant="outline" className="rounded-full" onClick={() => void loadMoreVideos()} disabled={loadingMoreVideos}>
              {loadingMoreVideos ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Video’s laden...</> : "Meer video’s laden"}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
