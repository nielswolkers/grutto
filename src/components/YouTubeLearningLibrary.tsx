import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getCurrentMagisterCourses, inferExamLevelFromMagisterYears } from "@/lib/magister";
import { SubjectPackageSelector } from "@/components/SubjectPackageSelector";
import GruttoResourceShareDialog from "@/components/GruttoResourceShareDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageTitle } from "@/components/PageTitle";
import YouTubeLogo from "@/components/YouTubeLogo";
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Clock3, Filter, Loader2, Play, Search,
  Share2, Sparkles, Star, Tag, Upload, Maximize2, Minimize2,
} from "lucide-react";
import { toast } from "sonner";

type Subject = { id: string; name: string; emoji: string; color?: string; source?: string | null };
type YouTubeChannel = {
  id: string;
  name: string;
  youtube_username: string | null;
  youtube_url: string;
  youtube_channel_id: string | null;
  subject_names: string[];
  sort_order: number;
};
type ExamPracticeSite = {
  id: number;
  subject: string;
  name: string;
  url: string;
};
type ChannelMeta = {
  id: string;
  title: string;
  description: string;
  customUrl: string;
  thumbnailUrl: string | null;
  uploadsPlaylistId: string | null;
  sourceUrl: string;
};
type YouTubeVideo = {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  channelTitle: string;
  tags?: string[];
  playlistContext?: string[];
};
type TopicRule = {
  id: string;
  user_id: string;
  subject_id: string | null;
  channel_id: string | null;
  video_id: string | null;
  keyword: string | null;
  scope: "video" | "platform";
  created_at: string;
};
type AssignmentMode = "now" | "video" | "platform";
type AssignmentDraft = { video: YouTubeVideo; keyword: string; subjectId: string; mode: AssignmentMode };

async function functionError(error: any, data: any): Promise<string> {
  if (data?.error) return String(data.error);
  const response = error?.context;
  if (response && typeof response.clone === "function") {
    try {
      const body = await response.clone().json();
      if (body?.error) return String(body.error);
    } catch { /* use the standard message below */ }
  }
  return error?.message || "YouTube kon niet worden geladen.";
}

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

function normalise(value: string) {
  return value.toLocaleLowerCase("nl-NL").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[‐‑‒–—]/g, "-").replace(/\s+/g, " ").trim();
}

function detectMathTrack(value: string): "A" | "B" | "C" | null {
  const text = normalise(value);
  const patterns = [
    /\bwiskunde\s*[-:]?\s*([abc])\b/i,
    /\bwis\s*[-:]?\s*([abc])\b/i,
    /\bwisk\s*[-:]?\s*([abc])\b/i,
    /\bmathematics?\s*([abc])\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1].toUpperCase() as "A" | "B" | "C";
  }
  return null;
}

function detectVideoLevel(value: string): "HAVO" | "VWO" | null {
  const text = normalise(value);
  const havo = /\b(havo|4h|5h|h4|h5|4 havo|5 havo)\b/i.test(text);
  const vwo = /\b(vwo|atheneum|gymnasium|4v|5v|6v|v4|v5|v6|4 vwo|5 vwo|6 vwo)\b/i.test(text);
  // A description can mention both tracks in a generic explanation; only
  // classify when the metadata points unambiguously to one level.
  return havo === vwo ? null : havo ? "HAVO" : "VWO";
}

function subjectKey(value: string) {
  const key = normalise(value)
    .replace(/\b(taal en literatuur|taal)\b/g, "")
    .replace(/\b(vwo|havo|atheneum|gymnasium)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const aliases: Record<string, string> = {
    "wiskunde a": "wiskunde",
    "wiskunde b": "wiskunde",
    "wiskunde c": "wiskunde",
    "nederlandse": "nederlands",
    "nederlands": "nederlands",
    "engelse": "engels",
    "engels": "engels",
    "franse": "frans",
    "frans": "frans",
  };
  return aliases[key] || key;
}

function channelHandle(channel: YouTubeChannel, meta?: ChannelMeta) {
  const raw = channel.youtube_username || meta?.customUrl || "";
  if (!raw) return "";
  if (raw.startsWith("@")) return raw;
  if (raw.startsWith("/@")) return raw.slice(1);
  return `@${raw.replace(/^\/+/, "")}`;
}

function videoMatchesRule(video: YouTubeVideo, rule: TopicRule) {
  const keyword = normalise(rule.keyword || "");
  if (!keyword) return false;
  return normalise(video.title + " " + video.description).includes(keyword);
}



function ExamPracticeSiteCard({
  site,
  preferredLogoUrl = null,
}: {
  site: ExamPracticeSite;
  preferredLogoUrl?: string | null;
}) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  let hostname = "";
  try {
    hostname = new URL(site.url).hostname;
  } catch {
    // Invalid URLs are prevented by the database check; keep a safe visual fallback.
  }
  const faviconUrl = hostname
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`
    : null;
  const logoUrl = preferredLogoUrl || faviconUrl;

  useEffect(() => {
    setFailedLogoUrl(null);
  }, [logoUrl]);

  return (
    <article className="group flex h-[270px] w-[174px] shrink-0 flex-col items-center justify-between rounded-[23px] border bg-card p-2.5 text-center shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
      <span className="relative mb-3 flex h-[137px] w-[137px] items-center justify-center overflow-hidden rounded-[28px] border bg-muted shadow-sm transition-shadow group-hover:shadow-md">
        {logoUrl && failedLogoUrl !== logoUrl ? (
          <img
            src={logoUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className={preferredLogoUrl ? "h-full w-full object-cover" : "h-full w-full object-contain p-6"}
            onError={() => setFailedLogoUrl(logoUrl)}
          />
        ) : (
          <BookOpen className="h-9 w-9 text-muted-foreground" aria-hidden="true" />
        )}
      </span>
      <span className="line-clamp-2 min-h-10 text-[17px] font-medium leading-6">{site.name}</span>
      <a
        href={site.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Oefen bij ${site.name}`}
        className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#111111] px-4 text-sm font-medium text-white transition-colors hover:bg-[#303030] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        Oefen <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </article>
  );
}

export default function YouTubeLearningLibrary({ embedded = false, onDetailViewChange }: { embedded?: boolean; onDetailViewChange?: (isDetailView: boolean) => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [headerSearchQuery, setHeaderSearchQuery] = useState("");
  const [headerSearchExpanded, setHeaderSearchExpanded] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [examLevel, setExamLevel] = useState(null as "HAVO" | "VWO" | null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [channels, setChannels] = useState<YouTubeChannel[]>([]);
  const [examPracticeSites, setExamPracticeSites] = useState<ExamPracticeSite[]>([]);
  const [loadingExamPracticeSites, setLoadingExamPracticeSites] = useState(true);
  const [examPracticeSitesError, setExamPracticeSitesError] = useState<string | null>(null);
  const [channelMeta, setChannelMeta] = useState<Record<string, ChannelMeta>>({});
  const [channelErrors, setChannelErrors] = useState<Record<string, string>>({});
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [searchedVideos, setSearchedVideos] = useState<YouTubeVideo[]>([]);
  const [searchNextPageToken, setSearchNextPageToken] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideo | null>(null);
  const [playerStarted, setPlayerStarted] = useState(false);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [topicRules, setTopicRules] = useState<TopicRule[]>([]);
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [channelSearchOpen, setChannelSearchOpen] = useState(false);
  const [favoriteChannels, setFavoriteChannels] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("grutto_favorite_youtube_channels") || "[]"); }
    catch { return []; }
  });
  const [showFavoriteVideos, setShowFavoriteVideos] = useState(false);
  const [videoOpenedFromFavorites, setVideoOpenedFromFavorites] = useState(false);
  const [channelFavoritesOnly, setChannelFavoritesOnly] = useState(false);
  const [favoriteVideos, setFavoriteVideos] = useState<any[]>(() => {
    try { return JSON.parse(localStorage.getItem("grutto_saved_youtube_videos") || "[]"); }
    catch { return []; }
  });
  const pageRequestInFlight = useRef(false);
  const searchRequestId = useRef(0);
  const [assignmentDraft, setAssignmentDraft] = useState<AssignmentDraft | null>(null);
  const [savingRule, setSavingRule] = useState(false);
  const [temporaryAssignments, setTemporaryAssignments] = useState<Record<string, { subjectId: string; keyword: string }>>({});
  const [transcript, setTranscript] = useState("");
  const [transcriptName, setTranscriptName] = useState("");
  const transcriptInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!user) {
      setLoadingSubjects(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingSubjects(true);
      try {
        const [subjectsResult, currentCourses, yearResult] = await Promise.all([
          supabase.from("subjects").select("id,name,emoji,color,sort_order,source").eq("user_id", user.id).order("sort_order"),
          getCurrentMagisterCourses(user.id),
          supabase.from("magister_years").select("label,class_label,begin_date,end_date").eq("user_id", user.id),
        ]);
        if (subjectsResult.error) throw subjectsResult.error;
        if (!cancelled) {
          const rows = ((subjectsResult.data || []) as Subject[]).filter(
            (subject) => !/^(mentor|coach|coachuur|lichamelijke opvoeding|profielwerkstuk)$/i.test(subject.name.trim()),
          );
          // Magister course labels can be more specific than the package
          // labels (e.g. "Wiskunde B" vs "Wiskunde"). Match canonical names.
          const currentCanonicalNames = new Set((currentCourses || []).map(subjectKey));
          const activeMagisterCanonicalNames = new Set(
            rows
              .filter((subject) => subject.source === "magister" && currentCanonicalNames.has(subjectKey(subject.name)))
              .map((subject) => subjectKey(subject.name)),
          );
          const visible = currentCourses === null || currentCourses.length === 0
            ? rows.filter((subject) => subject.source !== "legacy_timer")
            : rows.filter((subject) => {
                if (subject.source === "manual") return true;
                if (subject.source === "magister") return currentCanonicalNames.has(subjectKey(subject.name));
                // Canonical matching handles Magister labels such as
                // "Nederlandse taal en literatuur" vs "Nederlands".
                return subject.source === "legacy_timer"
                  && currentCanonicalNames.has(subjectKey(subject.name))
                  && !activeMagisterCanonicalNames.has(subjectKey(subject.name));
              });
          setSubjects(visible);
          setExamLevel(inferExamLevelFromMagisterYears((yearResult.data || []).map((year: any) => ({ ...year, label: year.label || year.class_label }))));
        }
      } catch (error) {
        console.error("YouTube-vakken ophalen mislukt:", error);
        if (!cancelled) toast.error("Je vakkenpakket kon niet worden geladen.");
      } finally {
        if (!cancelled) setLoadingSubjects(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingChannels(true);
      const { data, error } = await (supabase as any).from("youtube_channels")
        .select("id,name,youtube_username,youtube_url,youtube_channel_id,subject_names,sort_order")
        .order("sort_order", { ascending: true });
      if (error) {
        console.error("YouTube-catalogus ophalen mislukt:", error);
        if (!cancelled) toast.error("De YouTube-kanaalcatalogus kon niet worden geladen.");
      } else if (!cancelled) {
        setChannels((data || []) as YouTubeChannel[]);
      }
      if (!cancelled) setLoadingChannels(false);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadExamPracticeSites = async () => {
      setLoadingExamPracticeSites(true);
      const { data, error } = await (supabase as any)
        .from("exam_practice_sites")
        .select("id,subject,name,url")
        .order("name", { ascending: true })
        .order("subject", { ascending: true });

      if (cancelled) return;
      if (error) {
        console.error("Oefenwebsites ophalen mislukt:", error);
        setExamPracticeSitesError("De oefenwebsites konden niet worden geladen.");
      } else {
        setExamPracticeSites((data || []) as ExamPracticeSite[]);
        setExamPracticeSitesError(null);
      }
      setLoadingExamPracticeSites(false);
    };

    void loadExamPracticeSites();
    return () => { cancelled = true; };
  }, []);

  const loadTopicRules = useCallback(async () => {
    if (!user) return;
    const { data, error } = await (supabase as any).from("youtube_topic_rules")
      .select("id,user_id,subject_id,channel_id,video_id,keyword,scope,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("YouTube-themaregels ophalen mislukt:", error);
      return;
    }
    setTopicRules((data || []) as TopicRule[]);
  }, [user]);

  useEffect(() => { void loadTopicRules(); }, [loadTopicRules]);

  const selectedChannel = useMemo(
    () => channels.find((channel) => channel.id === selectedChannelId) || null,
    [channels, selectedChannelId],
  );
  const currentMeta = selectedChannelId ? channelMeta[selectedChannelId] : null;

  useEffect(() => {
    const query = searchText.trim();
    const channelId = currentMeta?.id;
    const requestId = ++searchRequestId.current;
    if (!selectedChannelId || !channelId || !query) {
      setSearchedVideos([]); setSearchNextPageToken(null); setSearchLoading(false);
      return;
    }
    setSearchLoading(true); setSearchedVideos([]); setSearchNextPageToken(null);
    const timeout = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase.functions.invoke("youtube-library", { body: { action: "searchVideos", channelId, query } });
        if (requestId !== searchRequestId.current) return;
        if (error || data?.error) throw new Error(await functionError(error, data));
        setSearchedVideos((data?.videos || []) as YouTubeVideo[]); setSearchNextPageToken(data?.nextPageToken || null);
      } catch (error) {
        if (requestId === searchRequestId.current) { setSearchedVideos([]); setSearchNextPageToken(null); toast.error(error instanceof Error ? error.message : "Zoeken in alle kanaalvideo's is mislukt."); }
      } finally { if (requestId === searchRequestId.current) setSearchLoading(false); }
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [searchText, selectedChannelId, currentMeta?.id]);

  const loadMoreSearchResults = useCallback(async () => {
    if (!currentMeta?.id || !searchText.trim() || !searchNextPageToken || searchLoadingMore) return;
    const requestId = searchRequestId.current; setSearchLoadingMore(true);
    try {
      const { data, error } = await supabase.functions.invoke("youtube-library", { body: { action: "searchVideos", channelId: currentMeta.id, query: searchText.trim(), pageToken: searchNextPageToken } });
      if (error || data?.error) throw new Error(await functionError(error, data));
      if (requestId !== searchRequestId.current) return;
      const incoming = (data?.videos || []) as YouTubeVideo[];
      setSearchedVideos((current) => [...current, ...incoming.filter((video) => !current.some((item) => item.videoId === video.videoId))]);
      setSearchNextPageToken(data?.nextPageToken || null);
    } catch (error) {
      if (requestId === searchRequestId.current) toast.error(error instanceof Error ? error.message : "Meer zoekresultaten konden niet worden geladen.");
    } finally { if (requestId === searchRequestId.current) setSearchLoadingMore(false); }
  }, [currentMeta?.id, searchText, searchNextPageToken, searchLoadingMore]);



  useEffect(() => {
    onDetailViewChange?.(Boolean(selectedChannelId || selectedVideo));
    return () => onDetailViewChange?.(false);
  }, [selectedChannelId, selectedVideo, onDetailViewChange]);
  const visibleChannels = useMemo(() => {
    if (!selectedSubjectId) return channels;
    const selected = subjects.find((subject) => subject.id === selectedSubjectId);
    if (!selected) return channels;
    const selectedKey = subjectKey(selected.name);
    return channels.filter((channel) =>
      (channel.subject_names || []).some((name) => {
        const channelKey = subjectKey(name);
        return channelKey === selectedKey
          || channelKey.startsWith(selectedKey + " ")
          || selectedKey.startsWith(channelKey + " ");
      }),
    );
  }, [channels, selectedSubjectId, subjects]);

  const visibleExamPracticeSites = useMemo(() => {
    const selected = subjects.find((subject) => subject.id === selectedSubjectId) || null;
    const matchingSites = examPracticeSites.filter((site) => {
      if (!selected) return true;

      const selectedName = normalise(selected.name);
      const siteSubject = normalise(site.subject);
      if (selectedName === siteSubject) return true;

      // Keep Wiskunde A/B/C separate when a specific track is selected.
      // A generic "Wiskunde" subject can use the resources for all tracks;
      // duplicate websites are removed below.
      if (selectedName.startsWith("wiskunde") && siteSubject.startsWith("wiskunde")) {
        const selectedTrack = detectMathTrack(selected.name);
        return selectedTrack ? detectMathTrack(site.subject) === selectedTrack : true;
      }

      return subjectKey(site.subject) === subjectKey(selected.name);
    });

    const uniqueSites = new Map<string, ExamPracticeSite>();
    for (const site of matchingSites) {
      const key = `${normalise(site.name)}|${site.url.replace(/\/+$/, "").toLowerCase()}`;
      if (!uniqueSites.has(key)) uniqueSites.set(key, site);
    }
    return [...uniqueSites.values()];
  }, [examPracticeSites, selectedSubjectId, subjects]);

  const loadChannelMeta = useCallback(async (channel: YouTubeChannel) => {
    if (channelMeta[channel.id]) return channelMeta[channel.id];
    const { data, error } = await supabase.functions.invoke("youtube-library", {
      body: { action: "channel", channelDbId: channel.id },
    });
    if (error || data?.error || !data?.channel) {
      const message = await functionError(error, data);
      setChannelErrors((current) => ({ ...current, [channel.id]: message }));
      throw new Error(message);
    }
    const meta = data.channel as ChannelMeta;
    setChannelMeta((current) => ({ ...current, [channel.id]: meta }));
    setChannelErrors((current) => {
      const next = { ...current };
      delete next[channel.id];
      return next;
    });
    return meta;
  }, [channelMeta]);

  useEffect(() => {
    if (!channels.length) return;
    let cancelled = false;
    const visibleIds = new Set(visibleChannels.map((channel) => channel.id));
    const missing = channels.filter((channel) => visibleIds.has(channel.id) && !channelMeta[channel.id] && !channelErrors[channel.id]);
    if (!missing.length) return;
    (async () => {
      const { data, error } = await supabase.functions.invoke("youtube-library", {
        body: { action: "channels", channelDbIds: missing.map((channel) => channel.id) },
      });
      if (cancelled) return;
      if (error || data?.error) {
        const message = await functionError(error, data);
        setChannelErrors((current) => {
          const next = { ...current };
          for (const channel of missing) next[channel.id] = message;
          return next;
        });
        return;
      }
      for (const row of data?.channels || []) {
        if (row.channel) {
          setChannelMeta((current) => ({ ...current, [row.channelDbId]: row.channel }));
          setChannelErrors((current) => {
            const next = { ...current };
            delete next[row.channelDbId];
            return next;
          });
        } else if (row.error) {
          setChannelErrors((current) => ({ ...current, [row.channelDbId]: String(row.error) }));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [channels, visibleChannels, channelMeta, channelErrors]);

  const loadVideos = useCallback(async (meta: ChannelMeta, pageToken?: string, append = false) => {
    if (append && pageRequestInFlight.current) return;
    if (append) pageRequestInFlight.current = true;
    if (!meta.uploadsPlaylistId) {
      pageRequestInFlight.current = false;
      toast.error("Voor dit kanaal is nog geen uploads-afspeellijst beschikbaar.");
      return;
    }
    if (append) setLoadingMore(true);
    else {
      setLoadingVideos(true);
      setVideos([]);
      setNextPageToken(null);
      setSelectedVideo(null);
      setActiveTopic(null);
      setSearchText("");
    }
    try {
      const { data, error } = await supabase.functions.invoke("youtube-library", {
        body: { action: "videos", uploadsPlaylistId: meta.uploadsPlaylistId, pageToken, afterVideoId: append ? videos[videos.length - 1]?.videoId : undefined },
      });
      if (error || data?.error) throw new Error(await functionError(error, data));
      const incoming = (data?.videos || []) as YouTubeVideo[];
      if (append && incoming.length === 0 && data?.nextPageToken === pageToken) {
        throw new Error("YouTube gaf geen nieuwe video's terug. Probeer het opnieuw.");
      }
      setVideos((current) => append
        ? [...current, ...incoming.filter((video) => !current.some((item) => item.videoId === video.videoId))]
        : incoming);
      setNextPageToken(data?.nextPageToken || null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "De video's konden niet worden geladen.");
    } finally {
      setLoadingVideos(false);
      setLoadingMore(false);
      if (append) pageRequestInFlight.current = false;
    }
  }, [videos]);

  const channelSlug = (channel: YouTubeChannel, meta?: ChannelMeta) => {
    const raw = meta?.customUrl || channel.youtube_username || channel.name;
    return normalise(raw.replace(/^\/@?/, "").replace(/^@/, "")).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  };

  const openChannel = async (channel: YouTubeChannel, updateUrl = true) => {
    setSelectedChannelId(channel.id);
    setSelectedVideo(null);
    setSearchedVideos([]); setSearchNextPageToken(null);
    setChannelSearchOpen(false);
    setSearchText("");
    pageRequestInFlight.current = false;
    setTranscript("");
    setTranscriptName("");
    try {
      const meta = channelMeta[channel.id] || await loadChannelMeta(channel);
      if (updateUrl) navigate("/" + channelSlug(channel, meta));
      await loadVideos(meta);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Dit YouTube-kanaal kon niet worden geopend.");
    }
  };

  const deepLinkOpened = useRef("");
  useEffect(() => {
    if (!channels.length) return;
    const parts = location.pathname.split("/").filter(Boolean);
    const isVideoRoute = parts[0] === "video" && parts.length >= 3;
    if (!isVideoRoute) {
      const slug = parts[0];
      if (!slug || slug === "lesmateriaal") return;
      const target = channels.find((channel) => {
        const candidates = [
          channelSlug(channel),
          channel.youtube_username?.replace(/^@/, "").toLowerCase(),
          channel.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        ].filter(Boolean);
        return candidates.includes(slug.toLowerCase());
      });
      if (!target || selectedChannelId === target.id || deepLinkOpened.current === location.pathname) return;
      deepLinkOpened.current = location.pathname;
      void openChannel(target, false);
      return;
    }

    const videoId = parts[1];
    const slug = parts[2];
    const target = channels.find((channel) => {
      const candidates = [
        channelSlug(channel),
        channel.youtube_username?.replace(/^@/, "").toLowerCase(),
        channel.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      ].filter(Boolean);
      return candidates.includes(slug.toLowerCase());
    });

    if (target) {
      if (selectedChannelId === target.id || deepLinkOpened.current === location.pathname) return;
      deepLinkOpened.current = location.pathname;
      void openChannel(target, false);
      return;
    }

    // Older shared links could contain a slug derived from the YouTube URL
    // rather than Grutto's catalog slug. Resolve the video itself, then map
    // its YouTube channel ID back to the catalog so even those links work.
    if (deepLinkOpened.current === location.pathname) return;
    deepLinkOpened.current = location.pathname;
    let cancelled = false;
    void (async () => {
      try {
        const videoResult = await supabase.functions.invoke("youtube-library", {
          body: { action: "video", videoId },
        });
        if (cancelled) return;
        if (videoResult.error || videoResult.data?.error || !videoResult.data?.video) {
          throw new Error(videoResult.data?.error || "Deze gedeelde video kon niet worden gevonden.");
        }
        const video = videoResult.data.video as YouTubeVideo & { channelId: string };
        let matchingChannel = channels.find((channel) => channel.youtube_channel_id === video.channelId);
        let matchingMeta: ChannelMeta | null = null;
        if (!matchingChannel) {
          const channelResult = await supabase.functions.invoke("youtube-library", {
            body: { action: "channels", channelDbIds: channels.map((channel) => channel.id) },
          });
          if (cancelled) return;
          if (channelResult.error || channelResult.data?.error) {
            throw new Error(channelResult.data?.error || "Het YouTube-kanaal kon niet worden gekoppeld.");
          }
          const match = (channelResult.data?.channels || []).find((row: any) => row.channel?.id === video.channelId);
          if (match) {
            matchingChannel = channels.find((channel) => channel.id === match.channelDbId);
            matchingMeta = match.channel as ChannelMeta;
          }
        }
        if (!matchingChannel) throw new Error("Deze video hoort niet bij een kanaal in de Grutto-catalogus.");
        if (!matchingMeta) matchingMeta = await loadChannelMeta(matchingChannel);
        if (cancelled) return;
        setChannelMeta((current) => ({ ...current, [matchingChannel!.id]: matchingMeta! }));
        setSelectedChannelId(matchingChannel.id);
        setVideos((current) => current.some((item) => item.videoId === video.videoId) ? current : [...current, video]);
        setSelectedVideo(video);
        setPlayerStarted(false);
      } catch (error) {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "Deze gedeelde video kon niet worden geopend.");
      }
    })();
    return () => { cancelled = true; };
  }, [channels, location.pathname, selectedChannelId]);

  useEffect(() => {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts[0] !== "video" || !parts[1] || !selectedChannelId || !currentMeta?.id) return;
    const videoId = parts[1];
    if (selectedVideo?.videoId === videoId) return;
    const match = videos.find((video) => video.videoId === videoId);
    if (match) {
      setSelectedVideo(match);
      setPlayerStarted(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.functions.invoke("youtube-library", {
        body: { action: "video", videoId },
      });
      if (cancelled) return;
      if (error || data?.error || !data?.video) {
        toast.error(data?.error || "Deze videolink kon niet worden geladen.");
        return;
      }
      if (data.video.channelId !== currentMeta.id) {
        toast.error("Deze video hoort niet bij het gekozen kanaal.");
        return;
      }
      setSelectedVideo(data.video as YouTubeVideo);
      setPlayerStarted(false);
    })();
    return () => { cancelled = true; };
  }, [location.pathname, selectedChannelId, videos, currentMeta?.id, selectedVideo?.videoId]);

  const clearVideoContext = useCallback(() => {
    window.dispatchEvent(new CustomEvent("grutto-ai-context", { detail: null }));
  }, []);

  useEffect(() => {
    if (location.pathname !== "/lesmateriaal" || navigationType !== "POP") return;

    // Returning to the Lesmateriaal root through browser history must also
    // reset the channel detail state, otherwise the URL and view can diverge.
    deepLinkOpened.current = "";
    setSelectedChannelId(null);
    setSelectedVideo(null);
    setPlayerStarted(false);
    setVideos([]);
    setSearchedVideos([]);
    setNextPageToken(null);
    setSearchNextPageToken(null);
    setSearchText("");
    setChannelSearchOpen(false);
    setChannelFavoritesOnly(false);
    clearVideoContext();
  }, [location.pathname, navigationType, clearVideoContext]);

  useEffect(() => {
    if (location.pathname !== "/lesmateriaal" || !videoOpenedFromFavorites || !selectedVideo) return;
    setSelectedVideo(null);
    setSelectedChannelId(null);
    setVideos([]);
    setPlayerStarted(false);
    setShowFavoriteVideos(true);
    setChannelFavoritesOnly(false);
    setVideoOpenedFromFavorites(false);
    clearVideoContext();
  }, [location.pathname, videoOpenedFromFavorites, selectedVideo, clearVideoContext]);


  useEffect(() => {
    if (!selectedVideo || !selectedChannel || !currentMeta) {
      clearVideoContext();
      return;
    }
    window.dispatchEvent(new CustomEvent("grutto-ai-context", {
      detail: {
        youtube_video: {
          video_id: selectedVideo.videoId,
          title: selectedVideo.title,
          description: selectedVideo.description.slice(0, 10000),
          channel_name: currentMeta.title,
          channel_url: selectedChannel.youtube_url,
          video_url: `https://www.youtube.com/watch?v=${selectedVideo.videoId}`,
          transcript_available: Boolean(transcript.trim()),
          transcript: transcript.trim().slice(0, 45000),
          transcript_file_name: transcriptName || null,
        },
      },
    }));
  }, [selectedVideo, selectedChannel, currentMeta, transcript, transcriptName, clearVideoContext]);

  useEffect(() => () => clearVideoContext(), [clearVideoContext]);

  useEffect(() => {
    if (!playerFullscreen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPlayerFullscreen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [playerFullscreen]);

  const assignedSubjectForVideo = useCallback((video: YouTubeVideo, channel: YouTubeChannel | null) => {
    const temporary = temporaryAssignments[video.videoId];
    if (temporary) return temporary.subjectId;
    const exactRule = topicRules.find((rule) => rule.scope === "video" && rule.video_id === video.videoId);
    if (exactRule?.subject_id) return exactRule.subject_id;
    const platformRule = topicRules.find((rule) => rule.scope === "platform" && videoMatchesRule(video, rule) && rule.subject_id);
    if (platformRule?.subject_id) return platformRule.subject_id;
    if (channel) {
      const match = subjects.find((subject) =>
        (channel.subject_names || []).some((name) => subjectKey(name) === subjectKey(subject.name)),
      );
      return match?.id || null;
    }
    return null;
  }, [temporaryAssignments, topicRules, subjects]);

  const selectedSubject = subjects.find((subject) => subject.id === selectedSubjectId) || null;
  const filteredVideos = useMemo(() => {
    const query = normalise(searchText);
    const sourceVideos = query ? searchedVideos : videos;
    const course = normalise(selectedSubject?.name || "");
    const mathTrack = detectMathTrack(selectedSubject?.name || "");
    const favoriteIds = new Set(favoriteVideos.map((item) => item.videoId));
    return sourceVideos.filter((video) => {
      if (channelFavoritesOnly && !favoriteIds.has(video.videoId)) return false;
      const text = normalise([video.title, video.description, video.channelTitle, ...(video.tags || []), ...(video.playlistContext || [])].join(" "));
      if (query && !text.includes(query)) return false;
      if (selectedSubjectId) {
        const assigned = assignedSubjectForVideo(video, selectedChannel);
        const videoMathTrack = detectMathTrack(text);
        const isMathCourse = Boolean(mathTrack) || /\bwiskunde\b/i.test(course);
        // An explicitly different A/B/C track must never leak through a
        // generic "Wiskunde" subject assignment.
        if (isMathCourse && videoMathTrack && mathTrack && videoMathTrack !== mathTrack) return false;
        const courseMatch = course && (text.includes(course) || (isMathCourse && Boolean(videoMathTrack)));
        if (assigned !== selectedSubjectId && !courseMatch) return false;
      }
      const videoLevel = detectVideoLevel(text);
      if (examLevel && videoLevel && videoLevel !== examLevel) return false;
      if (activeTopic && !text.includes(normalise(activeTopic))) return false;
      return true;
    });
  }, [videos, searchedVideos, searchText, selectedSubjectId, selectedSubject, activeTopic, selectedChannel, assignedSubjectForVideo, examLevel, channelFavoritesOnly, favoriteVideos]);

  const selectedVideoIsFavorite = Boolean(
    selectedVideo && favoriteVideos.some((video) => video.videoId === selectedVideo.videoId),
  );

  const toggleSelectedVideoFavorite = () => {
    if (!selectedVideo || !selectedChannel) return;

    const alreadySaved = favoriteVideos.some((video) => video.videoId === selectedVideo.videoId);
    const nextFavorites = alreadySaved
      ? favoriteVideos.filter((video) => video.videoId !== selectedVideo.videoId)
      : [{
          videoId: selectedVideo.videoId,
          title: selectedVideo.title,
          description: selectedVideo.description || "",
          publishedAt: selectedVideo.publishedAt || null,
          thumbnailUrl: selectedVideo.thumbnailUrl || `https://i.ytimg.com/vi/${selectedVideo.videoId}/hqdefault.jpg`,
          channelId: selectedChannel.id,
          channel: currentMeta?.title || selectedChannel.name,
          subjectName: selectedSubject?.name || "",
        }, ...favoriteVideos];

    try {
      window.localStorage.setItem("grutto_saved_youtube_videos", JSON.stringify(nextFavorites));
    } catch {
      toast.error("Je video kon niet bij Favorieten worden opgeslagen.");
      return;
    }

    setFavoriteVideos(nextFavorites);
    toast.success(alreadySaved ? "Video uit Favorieten verwijderd." : "Video bewaard bij Favorieten.");
  };

  const topicOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const rule of topicRules) {
      if (rule.keyword?.trim()) unique.add(rule.keyword.trim());
    }
    for (const assignment of Object.values(temporaryAssignments)) {
      if (assignment.keyword.trim()) unique.add(assignment.keyword.trim());
    }
    return [...unique].sort((a, b) => a.localeCompare(b, "nl"));
  }, [topicRules, temporaryAssignments]);

  const startAssignment = (video: YouTubeVideo) => {
    const assigned = assignedSubjectForVideo(video, selectedChannel);
    setAssignmentDraft({
      video,
      keyword: "",
      subjectId: assigned || selectedSubjectId || subjects[0]?.id || "",
      mode: "now",
    });
  };

  const saveAssignment = async () => {
    if (!user || !assignmentDraft) return;
    if (!assignmentDraft.subjectId) {
      toast.error("Kies eerst een vak uit je vakkenpakket.");
      return;
    }
    if (!assignmentDraft.keyword.trim()) {
      toast.error("Vul een thema of trefwoord in.");
      return;
    }
    setSavingRule(true);
    try {
      if (assignmentDraft.mode === "now") {
        setTemporaryAssignments((current) => ({
          ...current,
          [assignmentDraft.video.videoId]: {
            subjectId: assignmentDraft.subjectId,
            keyword: assignmentDraft.keyword.trim(),
          },
        }));
      } else {
        const payload = {
          user_id: user.id,
          subject_id: assignmentDraft.subjectId,
          channel_id: assignmentDraft.mode === "video" ? selectedChannel?.id || null : null,
          video_id: assignmentDraft.mode === "video" ? assignmentDraft.video.videoId : null,
          keyword: assignmentDraft.keyword.trim(),
          scope: assignmentDraft.mode === "video" ? "video" : "platform",
        };
        const { error } = await (supabase as any).from("youtube_topic_rules").insert(payload);
        if (error) throw error;
        await loadTopicRules();
      }
      toast.success(
        assignmentDraft.mode === "now"
          ? "Thema is toegepast voor deze sessie."
          : assignmentDraft.mode === "video"
            ? "Thema is opgeslagen voor deze video."
            : "Thema wordt voortaan op heel Grutto toegepast.",
      );
      setAssignmentDraft(null);
    } catch (error) {
      console.error("YouTube-themaregel opslaan mislukt:", error);
      toast.error("De themaregel kon niet worden opgeslagen.");
    } finally {
      setSavingRule(false);
    }
  };

  const handleTranscriptFile = async (file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Een ondertitelbestand mag maximaal 2 MB zijn.");
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("Dit ondertitelbestand bevat geen tekst.");
      setTranscript(text.slice(0, 45000));
      setTranscriptName(file.name);
      toast.success("Ondertiteltekst toegevoegd aan de context van Grutto AI.");
    } catch {
      toast.error("Het ondertitelbestand kon niet worden gelezen.");
    }
  };

  const askGruttoAi = () => {
    window.dispatchEvent(new CustomEvent("grutto-ai-open", { detail: { mode: "youtube" } }));
    toast.success("YouTube-modus van Grutto AI is geopend.");
  };

  if (loadingSubjects || loadingChannels) {
    return (
      <div className="flex min-h-[220px] items-center justify-center">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Lesmateriaal laden…</span>
      </div>
    );
  }

  return (
    <div className="w-full space-y-8">
      {!embedded && !selectedChannel && (
        <div className="mb-6">
          <PageTitle className="whitespace-nowrap">Lesmateriaal</PageTitle>
        </div>
      )}
      {!selectedChannel && <div className="flex w-full min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1 overflow-hidden">
          <SubjectPackageSelector
            subjects={subjects}
            selectedSubjectId={selectedSubjectId}
            onChange={(id) => {
              setSelectedSubjectId(id);
              setSelectedChannelId(null);
              setSelectedVideo(null);
            }}
            allLabel="Alle vakken"
            emptyLabel="Voeg eerst vakken toe in je Studiesets-vakkenpakket."
            testIdPrefix="youtube"
          />
        </div>
        
      </div>}

      {!selectedChannel && createPortal(<div className="grutto-ai-action-island fixed right-[112px] top-[55.5px] -translate-y-1/2 z-40 max-sm:right-[calc(env(safe-area-inset-right)+87px)] max-sm:top-[calc(env(safe-area-inset-top)+43.5px)] flex shrink-0 items-center gap-1 overflow-hidden rounded-full border bg-muted p-1 shadow-sm backdrop-blur">
          <div className={`flex items-center overflow-hidden transition-[width] duration-300 ease-out ${headerSearchExpanded ? "w-[220px]" : "w-9"}`}>
            {headerSearchExpanded && <input autoFocus value={headerSearchQuery} onChange={(event) => setHeaderSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && headerSearchQuery.trim()) navigate("/zoeken?q=" + encodeURIComponent(headerSearchQuery.trim())); }} placeholder="Zoek lesmateriaal…" className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none" />}
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-full" aria-label="Zoek lesmateriaal" onClick={() => { if (headerSearchExpanded && headerSearchQuery.trim()) navigate("/zoeken?q=" + encodeURIComponent(headerSearchQuery.trim())); else setHeaderSearchExpanded((open) => !open); }}><Search className="h-4 w-4" /></Button>
          </div>
          <Button type="button" variant="ghost" size="icon" className={`h-9 w-9 shrink-0 rounded-full ${showFavoriteVideos ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/70 hover:text-foreground"}`} aria-label="Filter favoriete video’s" title="Favoriete video’s" onClick={() => setShowFavoriteVideos((current) => !current)}><Filter className="h-4 w-4" /></Button>
        </div>, document.body)}

      {Object.values(channelErrors).some((message) => message.includes("YOUTUBE_API_KEY")) && (
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/[0.04]">
          <CardContent className="flex flex-col gap-2 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-medium">YouTube-koppeling moet nog worden geactiveerd</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Maak een API-key aan met YouTube Data API v3 ingeschakeld en voeg die als secret <code>YOUTUBE_API_KEY</code> toe aan de Supabase Edge Functions. Daarna kunnen Grutto de kanaalprofielen en videolijsten ophalen.
              </p>
            </div>
            <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener noreferrer" className="shrink-0 text-sm font-medium underline underline-offset-4">
              YouTube Data API activeren
            </a>
          </CardContent>
        </Card>
      )}

      {Object.values(channelErrors).length > 0 && (
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/[0.04]">
          <CardContent className="flex items-start gap-3 p-4 text-sm">
            <YouTubeLogo className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium">YouTube-kanalen konden niet volledig worden geladen</p>
              <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">
                {Object.values(channelErrors)[0]}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {!selectedChannel ? (
        <section className="space-y-6">
          {showFavoriteVideos ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3"><h3 className="text-base font-semibold">Favoriete video’s</h3><span className="text-xs text-muted-foreground">{favoriteVideos.length} video’s</span></div>
              {(() => {
                const selected = subjects.find((subject) => subject.id === selectedSubjectId) || null;
                const saved = favoriteVideos.filter((video) => {
                  if (!selected) return true;
                  const savedSubject = normalise(video.subjectName || "");
                  if (savedSubject) return subjectKey(savedSubject) === subjectKey(selected.name);
                  const channel = channels.find((item) => item.id === video.channelId || normalise(item.name) === normalise(video.channel || ""));
                  return Boolean(channel?.subject_names?.some((name) => subjectKey(name) === subjectKey(selected.name)));
                });
                return saved.length ? <div className="flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden pb-4 [scrollbar-width:thin]">{saved.map((video) => { const channel = channels.find((item) => item.id === video.channelId || normalise(item.name) === normalise(video.channel || "")); const meta = channel ? channelMeta[channel.id] : null; const subjectLabel = video.subjectName || subjects.find((subject) => (channel?.subject_names || []).some((name) => subjectKey(name) === subjectKey(subject.name)))?.name || ""; const thumbnail = video.thumbnailUrl || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`; return <Card key={video.videoId} className="group w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl"><button type="button" onClick={async () => { if (!channel) { toast.error("Dit kanaal staat niet meer in de Lesmateriaal-catalogus; de video kan daarom niet in de Grutto-speler worden geopend."); return; } setVideoOpenedFromFavorites(true); setShowFavoriteVideos(false); setChannelFavoritesOnly(false); setSelectedChannelId(channel.id); try { const loadedMeta = channelMeta[channel.id] || await loadChannelMeta(channel); setChannelMeta((current) => ({ ...current, [channel.id]: loadedMeta })); setSelectedVideo({ videoId: video.videoId, title: video.title, description: video.description || "", publishedAt: video.publishedAt || null, thumbnailUrl: thumbnail, channelTitle: loadedMeta.title || channel.name, tags: [], playlistContext: [] }); navigate("/video/" + video.videoId + "/" + channelSlug(channel, loadedMeta)); setPlayerStarted(false); setTranscript(""); setTranscriptName(""); } catch { toast.error("Deze favoriete video kon niet worden geopend."); } }} className="block w-full text-left"><div className="relative aspect-video overflow-hidden bg-muted"><img src={thumbnail} alt="" className="h-full w-full object-cover" loading="lazy" onError={(event) => { const image = event.currentTarget; if (!image.src.includes("mqdefault.jpg")) image.src = `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`; }} /><span className="absolute inset-0 flex items-center justify-center"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-black shadow"><Play className="ml-0.5 h-5 w-5 fill-current" /></span></span></div><CardContent className="p-4"><h5 className="line-clamp-2 text-sm font-semibold leading-5">{video.title}</h5><div className="mt-3 flex flex-wrap items-center gap-2"><span className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-muted/70 py-1 pl-1 pr-3 text-xs font-medium text-foreground">{meta?.thumbnailUrl && <img src={meta.thumbnailUrl} alt="" className="h-5 w-5 shrink-0 rounded-full object-cover" loading="lazy" />}<span className="truncate">{meta?.title || channel?.name || video.channel}</span></span>{subjectLabel && <span className="inline-flex rounded-full border px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{subjectLabel}</span>}</div></CardContent></button></Card>; })}</div> : <Card className="rounded-2xl"><CardContent className="p-8 text-center text-sm text-muted-foreground">Geen favoriete video’s gevonden voor dit vak. Bewaar video’s met de sterknop.</CardContent></Card>;
              })()}
            </div>
          ) : <>
          <div className="flex items-end justify-between gap-3">
            <h3 className="text-base font-semibold">YouTube-kanalen</h3>
          </div>

          {visibleChannels.length === 0 ? (
            <Card className="rounded-2xl">
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                Geen kanalen gevonden voor dit vak. Kies een ander vak of bekijk alle kanalen.
              </CardContent>
            </Card>
          ) : (
            <div className="relative -mx-1">
              <motion.div layout className="flex gap-[28px] overflow-x-auto px-2 pb-5 [scrollbar-width:thin]">
                <AnimatePresence mode="popLayout">
                  {visibleChannels.map((channel) => {
                    const meta = channelMeta[channel.id];
                    const error = channelErrors[channel.id];
                    return (
                      <motion.div
                        key={channel.id}
                        layout
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ type: "spring", stiffness: 380, damping: 28 }}
                        className="w-[174px] shrink-0"
                      >
                    <button
                      type="button"
                      onClick={() => void openChannel(channel)}
                      className="group flex h-[270px] w-full flex-col items-center justify-between rounded-[23px] border bg-card p-2.5 text-center shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <span className="relative mb-3 flex h-[137px] w-[137px] items-center justify-center overflow-hidden rounded-full border bg-muted shadow-sm transition-shadow group-hover:shadow-md">
                        {meta?.thumbnailUrl ? (
                          <img src={meta.thumbnailUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : error ? (
                          <YouTubeLogo className="h-8 w-8" />
                        ) : (
                          <span className="text-sm font-semibold text-muted-foreground">{channel.name.slice(0, 2).toUpperCase()}</span>
                        )}
                        
                      </span>
                      <span className="line-clamp-2 min-h-10 text-[17px] font-medium leading-6">{channel.name}</span>
                      <span className="mt-0.5 max-w-full truncate text-xs text-muted-foreground">{channelHandle(channel, meta)}</span>
                    </button>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </motion.div>
            </div>
          )}
          </>}

          <div className="space-y-4">
            <h3 className="text-base font-semibold">Onze favoriete oefensites</h3>
            {loadingExamPracticeSites ? (
              <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Oefenwebsites ophalen…
              </div>
            ) : examPracticeSitesError ? (
              <Card className="rounded-2xl">
                <CardContent className="p-6 text-center text-sm text-muted-foreground">
                  {examPracticeSitesError}
                </CardContent>
              </Card>
            ) : visibleExamPracticeSites.length === 0 ? (
              <Card className="rounded-2xl">
                <CardContent className="p-6 text-center text-sm text-muted-foreground">
                  Geen oefenwebsites gevonden voor dit vak.
                </CardContent>
              </Card>
            ) : (
              <div className="relative -mx-1">
                <motion.div layout className="flex gap-[28px] overflow-x-auto px-2 pb-5 [scrollbar-width:thin]">
                  <AnimatePresence mode="popLayout">
                    {visibleExamPracticeSites.map((site) => {
                      const matchingChannel = channels.find(
                        (channel) => normalise(channel.name) === normalise(site.name),
                      );
                      return (
                        <motion.div
                          key={`${site.subject}-${site.name}-${site.url}`}
                          layout
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.85 }}
                          transition={{ type: "spring", stiffness: 380, damping: 28 }}
                          className="w-[174px] shrink-0"
                        >
                          <ExamPracticeSiteCard
                            site={site}
                            preferredLogoUrl={matchingChannel ? channelMeta[matchingChannel.id]?.thumbnailUrl : null}
                          />
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </motion.div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="space-y-7">
          {!selectedVideo ? (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <div className="inline-flex min-h-[46px] shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
                  <Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground" onClick={() => {
                    deepLinkOpened.current = "";
                    setSelectedChannelId(null); setSelectedVideo(null); setPlayerStarted(false); setVideos([]); setSearchText(""); setSearchedVideos([]); setSearchNextPageToken(null); setNextPageToken(null); setChannelSearchOpen(false); clearVideoContext();
                    navigate("/lesmateriaal", { replace: true });
                  }} aria-label="Terug naar kanalen"><ArrowLeft className="h-4 w-4" /></Button>
                </div>
                <div className="flex min-w-0 items-center gap-3">
                  {currentMeta?.thumbnailUrl && <img src={currentMeta.thumbnailUrl} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />}
                  <h1 className="min-w-0 truncate text-lg font-semibold">{currentMeta?.title || selectedChannel.name}</h1>
                </div>
                {createPortal(<div className="grutto-ai-action-island fixed right-[112px] top-[55.5px] -translate-y-1/2 z-40 max-sm:right-[calc(env(safe-area-inset-right)+87px)] max-sm:top-[calc(env(safe-area-inset-top)+43.5px)] flex shrink-0 items-center gap-1 overflow-hidden rounded-full border bg-muted p-1 shadow-sm backdrop-blur transition-[width] duration-300 ease-out">

                  <Button type="button" variant="ghost" size="icon" className={`h-9 w-9 shrink-0 rounded-full ${channelFavoritesOnly ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/70 hover:text-foreground"}`} aria-label="Filter favoriete video’s" title="Alleen favoriete video’s" onClick={() => setChannelFavoritesOnly((value) => !value)}><Filter className="h-4 w-4" /></Button>
                  <div className={`flex items-center overflow-hidden transition-[width] duration-300 ease-out ${channelSearchOpen ? "w-[220px]" : "w-9"}`}>
                    {channelSearchOpen && <input autoFocus value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Zoek binnen dit kanaal…" className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none" />}
                    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-full" aria-label={channelSearchOpen ? "Zoeken sluiten" : "Zoeken binnen kanaal"} onClick={() => {
                      if (channelSearchOpen) setSearchText("");
                      setChannelSearchOpen((open) => !open);
                    }}><Search className="h-4 w-4" /></Button>
                  </div>
                </div>, document.body)}
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">Selecteer een video om in Grutto af te spelen.</p>
                <p className="shrink-0 text-xs tabular-nums text-muted-foreground">{filteredVideos.length} video's</p>
              </div>

              {topicOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 inline-flex items-center gap-1 text-xs text-muted-foreground"><Filter className="h-3.5 w-3.5" /> Thema</span>
                  <button type="button" onClick={() => setActiveTopic(null)} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${!activeTopic ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-background/70 hover:text-foreground"}`}>Alle</button>
                  {topicOptions.map((topic) => (
                    <button key={topic} type="button" onClick={() => setActiveTopic(activeTopic === topic ? null : topic)} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${activeTopic === topic ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-background/70 hover:text-foreground"}`}>{topic}</button>
                  ))}
                </div>
              )}

              {searchLoading || loadingVideos ? (
                <div className="flex min-h-[200px] items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Video's ophalen…</div>
              ) : filteredVideos.length === 0 ? (
                <Card className="rounded-2xl"><CardContent className="p-8 text-center text-sm text-muted-foreground">Geen video's die overeenkomen met de gekozen filters.</CardContent></Card>
              ) : (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredVideos.map((video) => {
                    return (
                      <Card key={video.videoId} className="group overflow-hidden rounded-2xl">
                        <button type="button" onClick={() => { setVideoOpenedFromFavorites(false); setSelectedVideo(video); setPlayerStarted(false); setTranscript(""); setTranscriptName(""); navigate("/video/" + video.videoId + "/" + channelSlug(selectedChannel, currentMeta || undefined)); }} className="block w-full text-left">
                          <div className="relative aspect-video overflow-hidden bg-muted">
                            {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]" />}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/15"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-black shadow"><Play className="ml-0.5 h-5 w-5 fill-current" /></span></span>
                          </div>
                          <CardContent className="p-4">
                            <h5 className="line-clamp-2 text-sm font-semibold leading-5">{video.title}</h5>
                            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">{formatDate(video.publishedAt) && <><Clock3 className="h-3 w-3" />{formatDate(video.publishedAt)}</>}</div>
                          </CardContent>
                        </button>
                        <div className="flex items-center justify-end border-t px-3 py-2">
                          
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}

              {(searchText.trim() ? searchNextPageToken : nextPageToken) && (
                <div className="flex justify-center">
                  <Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-muted-foreground hover:bg-background/70 hover:text-foreground" disabled={searchText.trim() ? searchLoadingMore || searchLoading : loadingMore || loadingVideos} onClick={() => {
                    if (searchText.trim()) void loadMoreSearchResults();
                    else if (currentMeta && nextPageToken) void loadVideos(currentMeta, nextPageToken, true);
                  }}>
                    {(searchText.trim() ? searchLoadingMore : loadingMore) ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ChevronDown className="mr-2 h-4 w-4" />}
                    {searchText.trim() ? "Meer zoekresultaten laden" : "Meer video’s laden"}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div className="min-w-0 space-y-5">
              <div className="flex min-w-0 items-center gap-3 pr-[280px]">
                <div className="inline-flex min-h-[46px] shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
                  <Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground" onClick={() => { setSelectedVideo(null); setPlayerStarted(false); if (videoOpenedFromFavorites) { setSelectedChannelId(null); setVideos([]); setShowFavoriteVideos(true); setChannelFavoritesOnly(false); setVideoOpenedFromFavorites(false); clearVideoContext(); navigate("/lesmateriaal"); } else { navigate("/" + channelSlug(selectedChannel, currentMeta || undefined)); } }} aria-label="Terug naar kanaal"><ArrowLeft className="h-4 w-4" /></Button>
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <h1 className="min-w-0 truncate text-base font-semibold">{selectedVideo.title}</h1>
                  <span className="max-w-[42%] shrink-0 truncate rounded-full border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">{currentMeta?.title || selectedChannel.name}</span>
                </div>
                {createPortal(<div className="grutto-ai-action-island fixed right-[112px] top-[55.5px] -translate-y-1/2 z-40 max-sm:right-[calc(env(safe-area-inset-right)+87px)] max-sm:top-[calc(env(safe-area-inset-top)+43.5px)] flex shrink-0 items-center gap-1 rounded-full border bg-muted p-1 shadow-sm backdrop-blur">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={`h-9 rounded-full px-3 ${selectedVideoIsFavorite ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/70 hover:text-foreground"}`}
                    onClick={toggleSelectedVideoFavorite}
                    aria-label={selectedVideoIsFavorite ? "Verwijder video uit Favorieten" : "Bewaar video"}
                    aria-pressed={selectedVideoIsFavorite}
                    title={selectedVideoIsFavorite ? "Bewaard bij Favorieten" : "Bewaar video"}
                  >
                    <Star className={`mr-1.5 h-4 w-4 ${selectedVideoIsFavorite ? "fill-current" : ""}`} />
                    {selectedVideoIsFavorite ? "Bewaard" : "Bewaar"}
                  </Button>
                  <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border/80" />
                  <Button type="button" variant="ghost" size="sm" className="h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground" onClick={() => setShareOpen(true)}><Share2 className="mr-1.5 h-4 w-4" /> Deel</Button>
                </div>, document.body)}
              </div>
                <div className="space-y-0">
                  <div className={playerFullscreen
                    ? "fixed inset-0 z-[100] flex items-center justify-center bg-black p-0"
                    : "relative mt-8 aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-sm"}>
                    <div className={playerFullscreen ? "absolute inset-0 bg-black" : "absolute inset-0 overflow-hidden rounded-2xl bg-black"}>
                      <iframe
                        title={selectedVideo.title}
                        src={`https://www.youtube-nocookie.com/embed/${selectedVideo.videoId}?autoplay=0&controls=1&rel=0&playsinline=1&fs=0&iv_load_policy=3`}
                        className="h-full w-full border-0"
                        allow="autoplay; encrypted-media; gyroscope; picture-in-picture"
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-3 top-3 z-10 h-10 w-10 rounded-full border border-white/20 bg-black/65 text-white shadow-lg backdrop-blur hover:bg-black/85 hover:text-white"
                      onClick={() => setPlayerFullscreen((current) => !current)}
                      aria-label={playerFullscreen ? "Verklein speler" : "Speel op volledig scherm"}
                      title={playerFullscreen ? "Verklein speler" : "Volledig scherm"}
                    >
                      {playerFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
                    </Button>
                  </div>
                </div>
            </div>
          )}
        </section>
      )}

      {assignmentDraft && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/25 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAssignmentDraft(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="youtube-topic-title" className="w-full max-w-md rounded-3xl border bg-background p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="youtube-topic-title" className="font-semibold">Thema toewijzen</h3>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{assignmentDraft.video.title}</p>
              </div>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground" onClick={() => setAssignmentDraft(null)}>×</Button>
            </div>
            <label className="mb-1 block text-sm font-medium" htmlFor="youtube-topic-keyword">Thema / trefwoord</label>
            <input id="youtube-topic-keyword" autoFocus value={assignmentDraft.keyword} onChange={(event) => setAssignmentDraft((draft) => draft ? { ...draft, keyword: event.target.value } : draft)} placeholder="Bijv. differentiëren, elektriciteit…" className="mb-4 h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
            <label className="mb-1 block text-sm font-medium" htmlFor="youtube-topic-subject">Vak uit je pakket</label>
            <select id="youtube-topic-subject" value={assignmentDraft.subjectId} onChange={(event) => setAssignmentDraft((draft) => draft ? { ...draft, subjectId: event.target.value } : draft)} className="mb-4 h-10 w-full rounded-xl border bg-background px-3 text-sm">
              <option value="">Selecteer vak…</option>
              {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.emoji} {subject.name}</option>)}
            </select>
            <div className="space-y-2">
              {([
                ["now", "Nu toepassen", "Alleen in deze sessie, zonder opslaan."],
                ["video", "Eenmalig voor deze video", "Onthoud de toewijzing voor deze video."],
                ["platform", "Voortaan op heel Grutto gebruiken", "Pas dit trefwoord automatisch toe op overeenkomende YouTube-video's in Grutto."],
              ] as Array<[AssignmentMode, string, string]>).map(([mode, label, description]) => (
                <label key={mode} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${assignmentDraft.mode === mode ? "border-foreground/30 bg-muted/60" : "border-border"}`}>
                  <input type="radio" name="youtube-assignment-mode" checked={assignmentDraft.mode === mode} onChange={() => setAssignmentDraft((draft) => draft ? { ...draft, mode } : draft)} className="mt-1" />
                  <span><span className="block text-sm font-medium">{label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{description}</span></span>
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="ghost" className="h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground" onClick={() => setAssignmentDraft(null)}>Annuleren</Button>
              <Button type="button" className="h-9 rounded-full px-4 shadow-sm" disabled={savingRule} onClick={() => void saveAssignment()}>{savingRule ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />} Toepassen</Button>
            </div>
          </div>
        </div>
      )}
      <GruttoResourceShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        resourceType="youtube_video"
        resourceId={selectedVideo?.videoId || null}
        title={selectedVideo?.title || "YouTube-video"}
        payload={{
          video: selectedVideo ? {
            video_id: selectedVideo.videoId,
            video_url: `https://www.youtube.com/watch?v=${selectedVideo.videoId}`,
            channel_name: currentMeta?.title || selectedVideo.channelTitle,
            channel_url: selectedChannel?.youtube_url || "",
            channel_slug: selectedChannel ? channelSlug(selectedChannel, currentMeta || undefined) : "",
            transcript: transcript.trim().slice(0, 45000),
            transcript_file_name: transcriptName || null,
          } : {},
        }}
      />
    </div>
  );
}
