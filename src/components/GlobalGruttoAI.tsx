import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight, ArrowUp, BookOpen, Copy, FileText, History, Image as ImageIcon,
  Loader2, Maximize2, Minimize2, Paperclip, Plus, RefreshCw, Share2, Star, ThumbsDown, ThumbsUp, X,
} from "lucide-react";
import {
  ResponsiveContainer, CartesianGrid, XAxis, YAxis, Tooltip, Legend,
  LineChart, Line, BarChart, Bar,
} from "recharts";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { recognizeImageText } from "@/lib/imageTextRecognition";
import gruttoIcon from "@/assets/grutto-icon.png";
import GruttoResourceShareDialog from "@/components/GruttoResourceShareDialog";
import YouTubeLogo from "@/components/YouTubeLogo";

async function getScholarFunctionError(error: any): Promise<string> {
  const response = error?.context;
  if (response && typeof response.clone === "function") {
    try {
      const body = await response.clone().json();
      if (body?.error) {
        return String(body.error);
      }
    } catch { /* Response body was not JSON. */ }
  }
  return error?.message || "Grutto AI kon niet antwoorden.";
}

const IMAGE_MIMES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];
const TEXT_MIMES = ["text/plain", "text/markdown", "text/csv", "application/csv"];
const DOC_MIMES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
const TEXT_EXT = ["txt", "md", "csv"];
const DOC_EXT = ["pdf", "docx", "pptx", "xlsx"];
const IMG_EXT = ["jpg", "jpeg", "png", "webp", "gif"];
const MAX_FILE_MB = 20;

type Attachment = {
  id: string;
  kind: "image" | "file";
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  text?: string;
};

type ResultItem = {
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  cited_by_count: number;
  open_access: boolean;
  link: string;
  reason: string;
  citation: string;
  source?: "scholar" | "news";
  published_date?: string | null;
  updated_date?: string | null;
  favicon?: string | null;
  access?: "open" | "paywall" | "unknown";
  kind?: "press_release" | "blog" | null;
};
type StudySetRef = { id: string; title: string; emoji?: string; action: "created" | "updated" };
type DataCard = {
  type: "grade";
  title: string;
  value: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  href?: string;
};
type AiChart = {
  type: "line" | "bar";
  title: string;
  subtitle?: string;
  x_key: string;
  x_label?: string;
  y_min?: number;
  y_max?: number;
  series: Array<{ data_key: string; label: string }>;
  data: Array<Record<string, string | number | null>>;
};
type AppAction = { type: "start_exam_practice"; level?: "HAVO" | "VWO"; subject?: string; topic?: string; section?: string };
type AssistantPayload = {
  intro?: string;
  results?: ResultItem[];
  comparison?: string;
  followUps?: string[];
  study_sets?: StudySetRef[];
  data_cards?: DataCard[];
  charts?: AiChart[];
  app_action?: AppAction | null;
};
type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  payload?: AssistantPayload;
  hasAttachments?: boolean;
};
type StarredRow = {
  id: string;
  title: string;
  link: string;
  venue: string | null;
  favicon: string | null;
  source: string;
};
type Thread = { id: string; title: string; updated_at: string; mode?: "general" | "youtube"; youtube_video_id?: string | null };
type PageContext = {
  pathname: string;
  page: string;
  [key: string]: unknown;
};

const PAGE_NAMES: Array<[string, string]> = [
  ["/dashboard", "Home"],
  ["/agenda", "Agenda"],
  ["/studie", "Studie"],
  ["/cijfers", "Cijfers"],
  ["/taken", "Taken"],
  ["/studiesets", "Studiesets en flashcards"],
  ["/bestanden", "Bestanden"],
  ["/notities", "Notities"],
  ["/whiteboard", "Whiteboard"],
  ["/ontdekken", "Ontdekken"],
  ["/examentraining", "Examentraining"],
  ["/communities", "Communities"],
  ["/zoeken", "Zoeken"],
  ["/meldingen", "Meldingen"],
  ["/account", "Account"],
  ["/instellingen", "Instellingen"],
  ["/grutto-ai", "Grutto AI"],
];

function pageName(pathname: string) {
  const match = PAGE_NAMES.find(([path]) => pathname === path || pathname.startsWith(path + "/"));
  return match?.[1] || "Grutto";
}

function extOf(name: string) {
  return (name.split(".").pop() || "").toLowerCase();
}

function acceptedKind(file: File): "image" | "file" | null {
  const ext = extOf(file.name);
  if (IMAGE_MIMES.includes(file.type) || IMG_EXT.includes(ext)) return "image";
  if (DOC_MIMES.includes(file.type) || DOC_EXT.includes(ext) || TEXT_MIMES.includes(file.type) || TEXT_EXT.includes(ext)) return "file";
  return null;
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

async function buildAttachment(file: File): Promise<Attachment | null> {
  const kind = acceptedKind(file);
  if (!kind) {
    toast.error(`Niet ondersteund bestand: ${file.name}`);
    return null;
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    toast.error(`${file.name} is te groot (maximaal ${MAX_FILE_MB} MB).`);
    return null;
  }
  const dataUrl = await readDataUrl(file);
  const attachment: Attachment = {
    id: crypto.randomUUID(),
    kind,
    name: file.name,
    mime: file.type || "",
    size: file.size,
    dataUrl,
  };
  if (kind === "image") {
    attachment.text = await recognizeImageText(dataUrl);
  }
  if (TEXT_MIMES.includes(file.type) || TEXT_EXT.includes(extOf(file.name))) {
    try {
      attachment.text = await readText(file);
    } catch {
      // The original file remains available as an attachment.
    }
  }
  return attachment;
}

function stripUiMarkup(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/^\s*json\s*/i, "")
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$2")
      .replace(/[\*\x60_]+/g, "")
      .trim()
    : "";
}

function parsePayload(content: string, payload?: AssistantPayload): AssistantPayload {
  if (payload && (payload.results?.length || payload.study_sets?.length || payload.data_cards?.length || payload.charts?.length || payload.app_action || payload.intro || payload.comparison)) return payload;
  const cleaned = content || "";
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      return {
        intro: stripUiMarkup(parsed.intro),
        results: Array.isArray(parsed.results) ? parsed.results : [],
        comparison: stripUiMarkup(parsed.comparison),
        followUps: Array.isArray(parsed.followUps) ? parsed.followUps.map(stripUiMarkup).filter(Boolean) : [],
        study_sets: Array.isArray(parsed.study_sets) ? parsed.study_sets : [],
        data_cards: Array.isArray(parsed.data_cards) ? parsed.data_cards : [],
        charts: Array.isArray(parsed.charts) ? parsed.charts : [],
        app_action: parsed.app_action?.type === "start_exam_practice" ? parsed.app_action : null,
      };
    } catch {
      // Render a plain-text answer instead.
    }
  }
  return payload || { intro: stripUiMarkup(content), results: [], comparison: "", followUps: [], study_sets: [], data_cards: [], charts: [], app_action: null };
}

function ensureProtocol(value: string) {
  const text = (value || "").trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  if (text.startsWith("//")) return "https:" + text;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(text)) return "https://" + text;
  return text;
}

function hostOf(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function formatDateNl(value?: string | null) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]))
    .toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

function readWhiteboard() {
  try {
    const boards = JSON.parse(localStorage.getItem("workspace_boards") || "[]");
    return (Array.isArray(boards) ? boards : []).map((board: any) => ({
      name: board.name,
      cards: (board.cards || []).map((card: any) => card.type === "note"
        ? { type: "note", title: card.title, content: String(card.content || "").slice(0, 1500) }
        : card.type === "todo"
          ? { type: "todo", title: card.title, items: (card.items || []).map((item: any) => ({ text: item.text, completed: item.completed })) }
          : card.type === "link"
            ? { type: "link", url: card.url, title: card.title }
            : { type: card.type }),
    }));
  } catch {
    return null;
  }
}

const gruttoAiPanelVariants: Variants = {
  closed: {
    clipPath: "inset(0 0 calc(100% - 63px) calc(100% - 63px) round 50%)",
    transition: { duration: 0.190464, delay: 0.08, ease: [0.4, 0, 1, 1] },
  },
  open: {
    clipPath: "inset(0 round 34px)",
    transition: { duration: 0.525, ease: [0.22, 1, 0.36, 1] },
  },
};

const gruttoAiGlowBoundsVariants: Variants = {
  closed: {
    top: "-7px",
    right: "-7px",
    bottom: "-7px",
    left: "-7px",
    transition: { duration: 0.190464, delay: 0.08, ease: [0.4, 0, 1, 1] },
  },
  open: {
    top: "-3px",
    right: "-3px",
    bottom: "-3px",
    left: "-3px",
    transition: { duration: 0.525, ease: [0.22, 1, 0.36, 1] },
  },
};

const gruttoAiGlowShapeVariants: Variants = {
  closed: {
    clipPath: "inset(0 0 calc(100% - 77px) calc(100% - 77px) round 50%)",
    transition: { duration: 0.190464, delay: 0.08, ease: [0.4, 0, 1, 1] },
  },
  open: {
    clipPath: "inset(0 round 37px)",
    transition: { duration: 0.525, ease: [0.22, 1, 0.36, 1] },
  },
};

const gruttoAiContentVariants: Variants = {
  closed: { opacity: 0, transition: { duration: 0.07, ease: "easeOut" } },
  open: { opacity: 1, transition: { duration: 0.18, delay: 0.14, ease: "easeOut" } },
};

export default function GlobalGruttoAI({ activationKey = 0 }: { activationKey?: number }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [hiddenActivities, setHiddenActivities] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [youtubeMode, setYoutubeMode] = useState(false);
  const [showVideoAiTip, setShowVideoAiTip] = useState(false);
  const lastVideoTipVisitRef = useRef<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState("Gesprek met Grutto AI");
  const [sharePayload, setSharePayload] = useState<Record<string, unknown>>({ messages: [] });
  const youtubeVideoIdRef = useRef<string | null>(null);
  const [draft, setDraft] = useState("");
  const [composerLines, setComposerLines] = useState(1);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [progressLabel, setProgressLabel] = useState("Je vraag analyseren");
  const progressSequenceRef = useRef(0);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [starred, setStarred] = useState<StarredRow[]>([]);
  const [pageContext, setPageContext] = useState<PageContext>({
    pathname: location.pathname,
    page: pageName(location.pathname),
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resizeComposerTextarea = useCallback((element: HTMLTextAreaElement | null) => {
    if (!element) return;
    element.style.height = "auto";
    const styles = window.getComputedStyle(element);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 24;
    const verticalPadding =
      (Number.parseFloat(styles.paddingTop) || 0) +
      (Number.parseFloat(styles.paddingBottom) || 0);
    const collapsedMaxHeight = lineHeight * 5 + verticalPadding;
    const panelHeight = panelRef.current?.clientHeight || Math.max(0, window.innerHeight - 40);
    // Keep the entire rounded composer within half the chat panel when expanded.
    const expandedMaxHeight = Math.max(collapsedMaxHeight, panelHeight * 0.5 - 16);
    const maxHeight = composerExpanded ? expandedMaxHeight : collapsedMaxHeight;
    const measuredHeight = element.scrollHeight;
    const nextHeight = Math.min(measuredHeight, maxHeight);
    element.style.maxHeight = `${maxHeight}px`;
    element.style.height = `${Math.max(lineHeight + verticalPadding, nextHeight)}px`;
    element.style.overflowY = measuredHeight > maxHeight + 1 ? "auto" : "hidden";
    setComposerLines(Math.max(1, Math.ceil((measuredHeight - verticalPadding) / lineHeight)));
  }, [composerExpanded]);
  const starredLinks = useMemo(() => new Set(starred.map((row) => row.link)), [starred]);

  useLayoutEffect(() => {
    resizeComposerTextarea(inputRef.current);
  }, [draft, composerExpanded, composerLines, resizeComposerTextarea]);

  useEffect(() => {
    if (!open || !composerExpanded) return;
    const remeasure = () => resizeComposerTextarea(inputRef.current);
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [open, composerExpanded, resizeComposerTextarea]);

  useEffect(() => {
    if (!youtubeVideoIdRef.current) setPageContext({ pathname: location.pathname, page: pageName(location.pathname) });
  }, [location.pathname]);

  // Show the video-specific launcher hint during the first three player visits per account.
  useEffect(() => {
    const videoPathSegments = location.pathname.split("/").filter(Boolean);
    const isVideoPlayer = videoPathSegments[0] === "video" && videoPathSegments.length >= 3;
    if (!isVideoPlayer) {
      lastVideoTipVisitRef.current = null;
      setShowVideoAiTip(false);
      return;
    }
    if (!user?.id) return;

    const visitKey = user.id + ":" + location.pathname;
    if (lastVideoTipVisitRef.current === visitKey) return;
    lastVideoTipVisitRef.current = visitKey;

    const storageKey = "grutto_video_ai_tip_visits:" + user.id;
    try {
      const storedVisits = Number(window.localStorage.getItem(storageKey) || "0");
      const visits = Number.isFinite(storedVisits) && storedVisits > 0 ? storedVisits : 0;
      const shouldShowTip = visits < 3;
      setShowVideoAiTip(shouldShowTip);
      if (shouldShowTip) window.localStorage.setItem(storageKey, String(visits + 1));
    } catch {
      // Keep the hint available if browser storage is blocked.
      setShowVideoAiTip(true);
    }
  }, [location.pathname, user?.id]);

  const isCommunityOrPersonProfilePage =
    location.pathname.startsWith("/community/") ||
    location.pathname.startsWith("/groep/") ||
    location.pathname.startsWith("/profiel/");

  useEffect(() => {
    if (isCommunityOrPersonProfilePage) setOpen(false);
  }, [isCommunityOrPersonProfilePage]);

  useEffect(() => {
    const handleVisibility = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string; hidden?: boolean }>).detail;
      const source = detail?.source;
      if (!source) return;
      setHiddenActivities((current) => {
        if (detail.hidden) return current.includes(source) ? current : [...current, source];
        return current.filter((entry) => entry !== source);
      });
      if (detail.hidden) setOpen(false);
    };
    window.addEventListener("grutto-ai-visibility", handleVisibility);
    return () => window.removeEventListener("grutto-ai-visibility", handleVisibility);
  }, []);

  useEffect(() => {
    const openFromContext = (event: Event) => {
      const detail = (event as CustomEvent<{ mode?: string }>).detail;
      if (detail?.mode === "youtube") setYoutubeMode(true);
      setOpen(true);
    };
    window.addEventListener("grutto-ai-open", openFromContext);
    return () => window.removeEventListener("grutto-ai-open", openFromContext);
  }, []);

  useEffect(() => {
    const handleContext = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown> | null>).detail;
      const video = detail?.youtube_video && typeof detail.youtube_video === "object"
        ? detail.youtube_video as Record<string, unknown>
        : null;
      const videoId = typeof video?.video_id === "string" ? video.video_id : null;
      if (videoId) {
        if (youtubeVideoIdRef.current !== videoId) {
          setActiveId(null);
          setMessages([]);
          setDraft("");
          setAttachments([]);
          setHistoryOpen(false);
        }
        youtubeVideoIdRef.current = videoId;
        setYoutubeMode(true);
        setPageContext({ pathname: location.pathname, page: "YouTube", youtube_video: video });
        return;
      }
      const wasYoutube = youtubeVideoIdRef.current !== null || youtubeMode;
      youtubeVideoIdRef.current = null;
      setYoutubeMode(false);
      if (wasYoutube) {
        setActiveId(null);
        setMessages([]);
        setDraft("");
        setAttachments([]);
        setHistoryOpen(false);
      }
      setPageContext({ pathname: location.pathname, page: pageName(location.pathname) });
    };
    const handleShareContent = (event: Event) => {
      const detail = (event as CustomEvent<{ content?: string }>).detail;
      if (!detail?.content?.trim()) return;
      setShareTitle("Grutto AI-antwoord");
      setSharePayload({
        messages: [{ role: "assistant", content: detail.content }],
        ...(youtubeMode ? { youtube_video: {
          video_id: (pageContext.youtube_video as any)?.video_id || null,
          title: (pageContext.youtube_video as any)?.title || "YouTube-video",
          video_url: (pageContext.youtube_video as any)?.video_url || null,
          channel_name: (pageContext.youtube_video as any)?.channel_name || null,
          transcript: String((pageContext.youtube_video as any)?.transcript || "").slice(0, 45000),
          transcript_file_name: (pageContext.youtube_video as any)?.transcript_file_name || null,
        } } : {}),
      });
      setShareOpen(true);
    };
    window.addEventListener("grutto-ai-context", handleContext);
    window.addEventListener("grutto-ai-share-content", handleShareContent);
    return () => {
      window.removeEventListener("grutto-ai-context", handleContext);
      window.removeEventListener("grutto-ai-share-content", handleShareContent);
    };
  }, [location.pathname, youtubeMode, pageContext]);

  const loadThreads = useCallback(async () => {
    if (!user) return;
    setHistoryLoading(true);
    let query = supabase
      .from("scholar_threads")
      .select("id, title, updated_at, mode, youtube_video_id")
      .eq("user_id", user.id)
      .eq("mode", youtubeMode ? "youtube" : "general")
      .order("updated_at", { ascending: false })
      .limit(40);
    if (youtubeMode) {
      const currentVideoId = String((pageContext.youtube_video as any)?.video_id || "");
      if (currentVideoId) query = query.eq("youtube_video_id", currentVideoId);
    }
    const { data, error } = await query;
    if (error) {
      toast.error("Je gespreksgeschiedenis kon niet worden geladen.");
    } else {
      setThreads((data || []) as Thread[]);
    }
    setHistoryLoading(false);
  }, [user, youtubeMode, pageContext]);

  const toggleHistory = () => {
    const nextOpen = !historyOpen;
    setHistoryOpen(nextOpen);
    if (nextOpen) void loadThreads();
  };

  const openThread = (thread: Thread) => {
    if (activeId !== thread.id) {
      setActiveId(thread.id);
      setMessages([]);
    }
    setDraft("");
    setComposerExpanded(false);
    setAttachments([]);
    setHistoryOpen(false);
  };

  const loadStarred = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("starred_sources")
      .select("id, title, link, venue, favicon, source")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) {
      console.warn("Opgeslagen bronnen konden niet worden geladen:", error.message);
      return;
    }
    setStarred((data || []) as StarredRow[]);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadStarred();
  }, [user, loadStarred]);

  useEffect(() => {
    // While sending, keep the optimistic user message on screen. A just-created
    // thread can briefly be empty in the database; loading it here would erase
    // the message before its insert finishes.
    if (sending) return;
    if (!activeId || !user) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    const loadMessages = async () => {
      const { data, error } = await supabase
        .from("scholar_messages")
        .select("id, role, parts")
        .eq("thread_id", activeId)
        .order("created_at", { ascending: true })
        .limit(500);
      if (cancelled) return;
      if (error) {
        toast.error("Dit gesprek kon niet worden geladen.");
        return;
      }
      setMessages((data || []).map((row: any) => ({
        id: row.id,
        role: row.role,
        content: typeof row.parts?.text === "string" ? row.parts.text : "",
        payload: row.role === "assistant" ? parsePayload(String(row.parts?.text || ""), row.parts?.payload) : undefined,
        hasAttachments: Array.isArray(row.parts?.attachment_names) && row.parts.attachment_names.length > 0,
      })));
    };
    void loadMessages();
    return () => { cancelled = true; };
  }, [activeId, user, sending]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (!open) {
      setHistoryOpen(false);
      return;
    }
    window.setTimeout(() => inputRef.current?.focus(), 160);
  }, [open]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const built = await Promise.all(Array.from(files).map(async (file) => {
      try { return await buildAttachment(file); }
      catch (error: any) { toast.error(error?.message || "De bijlage kon niet worden gelezen."); return null; }
    }));
    const valid = built.filter(Boolean) as Attachment[];
    if (valid.length) setAttachments((current) => [...current, ...valid]);
  }, []);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const files = event.clipboardData?.files;
      if (files?.length) void addFiles(files);
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [addFiles]);

  const newConversation = () => {
    setActiveId(null);
    setMessages([]);
    setDraft("");
    setComposerExpanded(false);
    setAttachments([]);
    setHistoryOpen(false);
  };

  const createThread = async () => {
    if (!user) return null;
    const { data, error } = await supabase
      .from("scholar_threads")
      .insert({
        user_id: user.id,
        title: youtubeMode ? "YouTube-gesprek" : "Nieuw gesprek",
        mode: youtubeMode ? "youtube" : "general",
        youtube_video_id: youtubeMode ? String((pageContext.youtube_video as any)?.video_id || "") || null : null,
      })
      .select("id, title, updated_at")
      .single();
    if (error || !data) {
      toast.error("Kon geen nieuw Grutto AI-gesprek aanmaken.");
      return null;
    }
    setActiveId(data.id);
    return data.id as string;
  };

  const send = async (text: string, baseMessages?: Message[]) => {
    const prompt = text.trim();
    const previous = baseMessages ?? messages;
    if ((!prompt && (youtubeMode || attachments.length === 0)) || sending || !user) return;

    setSending(true);
    setDraft("");
    setComposerExpanded(false);
    const sentAttachments = youtubeMode ? [] : attachments;
    setAttachments([]);
    const names = sentAttachments.map((attachment) => attachment.name);
    const visibleContent = prompt || `(${sentAttachments.length} bijlage${sentAttachments.length === 1 ? "" : "n"})`;
    const optimisticUser: Message = { id: crypto.randomUUID(), role: "user", content: visibleContent, hasAttachments: sentAttachments.length > 0 };
    setMessages([...previous, optimisticUser]);

    let threadId = activeId;
    if (!threadId) threadId = await createThread();
    if (!threadId) {
      setSending(false);
      return;
    }

    const { data: savedUser, error: saveUserError } = await supabase
      .from("scholar_messages")
      .insert({
        thread_id: threadId,
        role: "user",
        parts: { text: visibleContent, attachment_names: names },
      })
      .select("id")
      .single();
    if (saveUserError) {
      toast.error("Je vraag kon niet worden opgeslagen.");
      setSending(false);
      return;
    }
    setMessages((current) => current.map((message) => message.id === optimisticUser.id ? { ...message, id: savedUser.id } : message));

    const userHistoryContent = prompt || "Analyseer de meegestuurde bijlagen.";
    const history = [
      ...previous,
      { ...optimisticUser, id: savedUser.id, content: userHistoryContent + (names.length ? "\n\n[Bijlagen: " + names.join(", ") + "]" : "") },
    ].map((message) => ({ role: message.role, content: message.content }));
    const payloadAttachments = sentAttachments.map((attachment) => ({
      kind: attachment.kind,
      name: attachment.name,
      mime: attachment.mime,
      dataUrl: attachment.text ? undefined : attachment.dataUrl,
      text: attachment.text,
    }));

    let progressChannel: any = null;
    try {
      setProgressLabel("Je vraag analyseren");
      progressSequenceRef.current = 0;
      const progressTopic = `grutto-ai:progress:${threadId}`;
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(subscriptionTimeout);
          resolve();
        };
        const subscriptionTimeout = window.setTimeout(finish, 900);
        progressChannel = supabase
          .channel(progressTopic, { config: { private: true } })
          .on("broadcast", { event: "progress" }, ({ payload }) => {
            const sequence = Number(payload?.sequence) || 0;
            if (sequence > progressSequenceRef.current && typeof payload?.label === "string" && payload.label.trim()) {
              progressSequenceRef.current = sequence;
              setProgressLabel(payload.label);
            }
          })
          .subscribe((status) => {
            if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
              finish();
            }
          });
      });

      if (previous.length === 0) {
        const title = (prompt || names[0] || "Nieuw gesprek").slice(0, 60);
        const { error } = await supabase.from("scholar_threads").update({ title }).eq("id", threadId).eq("user_id", user.id);
      }

      const { data, error } = await supabase.functions.invoke("scholar-chat", {
        body: {
          messages: history,
          thread_id: threadId,
          attachments: youtubeMode ? [] : payloadAttachments,
          whiteboard: youtubeMode ? null : readWhiteboard(),
          app_context: youtubeMode ? {
            youtube_video: {
              video_id: (pageContext.youtube_video as any)?.video_id || null,
              transcript: String((pageContext.youtube_video as any)?.transcript || "").slice(0, 45000),
            },
          } : pageContext,
          exam_context: youtubeMode ? null : pageContext.exam_context,
          youtube_mode: youtubeMode,
        },
      });
      if (error) throw new Error(await getScholarFunctionError(error));
      if (data?.error) throw new Error(data.error);

      const payload: AssistantPayload = {
        intro: stripUiMarkup(data?.intro || ""),
        results: Array.isArray(data?.results) ? data.results : [],
        comparison: stripUiMarkup(data?.comparison || ""),
        followUps: Array.isArray(data?.followUps) ? data.followUps.map(stripUiMarkup).filter(Boolean) : [],
        study_sets: Array.isArray(data?.study_sets) ? data.study_sets : [],
        data_cards: Array.isArray(data?.data_cards) ? data.data_cards : [],
        charts: Array.isArray(data?.charts) ? data.charts : [],
        app_action: data?.app_action?.type === "start_exam_practice" ? data.app_action : null,
      };
      if (data?.search?.log?.some((entry: any) => entry.tool === "save_exam_goals")) {
        window.dispatchEvent(new Event("grutto-ai-goals-updated"));
      }
      const assistant: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: payload.intro || "",
        payload,
      };
      const { data: savedAssistant, error: saveAssistantError } = await supabase
        .from("scholar_messages")
        .insert({
          thread_id: threadId,
          role: "assistant",
          parts: { text: payload.intro || "", payload, search: data?.search, ai_usage: data?.ai_usage } as any,
        })
        .select("id")
        .single();
      if (saveAssistantError) throw saveAssistantError;
      assistant.id = savedAssistant.id;
      setMessages((current) => [...current, assistant]);
      if (payload.app_action?.type === "start_exam_practice") {
        setOpen(false);
        navigate("/examentraining", { state: { gruttoAiAction: payload.app_action } });
      }
      await supabase.from("scholar_threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId).eq("user_id", user.id);
      void loadStarred();
      void loadThreads();
    } catch (error: any) {
      const message = error?.message || "Er ging iets mis. Probeer het opnieuw.";
      toast.error(message);
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: message,
        payload: { intro: message, results: [], followUps: [], study_sets: [] },
      }]);
    } finally {
      if (progressChannel) {
        void supabase.removeChannel(progressChannel);
      }
      setProgressLabel("Je vraag analyseren");
      setSending(false);
    }
  };

  const shareConversation = async () => {
    if (!messages.length) return;
    const transcript = messages.map((message) => {
      const speaker = message.role === "user" ? "Jij" : "Grutto AI";
      const parts = [`${speaker}: ${message.content || ""}`];
      if (message.hasAttachments) parts.push("[Bijlage meegestuurd]");
      if (message.role === "assistant" && message.payload?.results?.length) {
        parts.push(message.payload.results.map((result) =>
          `- ${result.title}${result.citation ? `\n  ${result.citation}` : result.link ? `\n  ${result.link}` : ""}`
        ).join("\n"));
      }
      if (message.role === "assistant" && message.payload?.study_sets?.length) {
        parts.push("Studiesets: " + message.payload.study_sets.map((set) => set.title).join(", "));
      }
      if (message.role === "assistant" && message.payload?.comparison) parts.push(message.payload.comparison);
      return parts.join("\n");
    }).join("\n\n");
    setShareTitle(threads.find((thread) => thread.id === activeId)?.title || (youtubeMode ? "YouTube-gesprek met Grutto AI" : "Gesprek met Grutto AI"));
    setSharePayload({
      messages: [{ role: "assistant", content: transcript }],
      ...(youtubeMode ? { youtube_video: pageContext.youtube_video } : {}),
    });
    setShareOpen(true);
  };

  const regenerateMessage = async (assistantId: string) => {
    const assistantIndex = messages.findIndex((message) => message.id === assistantId);
    if (assistantIndex < 0 || sending) return;
    let userIndex = assistantIndex - 1;
    while (userIndex >= 0 && messages[userIndex].role !== "user") userIndex -= 1;
    if (userIndex < 0) return;

    if (messages[userIndex].hasAttachments) {
      toast.error("Stuur de vraag opnieuw met het bestand om dit antwoord te laten hergenereren.");
      return;
    }
    const prompt = messages[userIndex].content;
    const discardedIds = messages.slice(userIndex).map((message) => message.id);
    const previous = messages.slice(0, userIndex);
    if (activeId) {
      const { error } = await supabase
        .from("scholar_messages")
        .delete()
        .eq("thread_id", activeId)
        .in("id", discardedIds);
      if (error) {
        toast.error("Het antwoord kon niet opnieuw worden gegenereerd.");
        return;
      }
    }
    setMessages(previous);
    void send(prompt, previous);
  };

  const toggleStar = async (result: ResultItem) => {
    if (!user) return;
    const link = ensureProtocol(result.link || "");
    const existing = starred.find((row) => row.link === link);
    if (existing) {
      const { error } = await supabase.from("starred_sources").delete().eq("id", existing.id).eq("user_id", user.id);
      if (error) {
        toast.error("Bron kon niet uit je favorieten worden verwijderd.");
        return;
      }
      setStarred((current) => current.filter((row) => row.id !== existing.id));
      return;
    }
    const { data, error } = await supabase.from("starred_sources").insert({
      user_id: user.id,
      title: result.title,
      link,
      venue: result.venue,
      authors: result.authors,
      published_date: result.published_date || null,
      source: result.source || "scholar",
      citation: result.citation,
      favicon: result.favicon || null,
    }).select("id, title, link, venue, favicon, source").single();
    if (error) {
      toast.error("Bron bewaren is mislukt.");
      return;
    }
    setStarred((current) => [data as StarredRow, ...current]);
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) void addFiles(event.target.files);
    event.currentTarget.value = "";
  };

  const suggestions = useMemo(() => youtubeMode ? [
    "Vat deze video stap voor stap samen en benoem de belangrijkste inzichten.",
    "Leg de belangrijkste begrippen uit deze video eenvoudig uit, met voorbeelden.",
    "Welke formules, regels of stappen worden in deze video gebruikt? Leg uit wanneer ik ze toepas.",
    "Overhoor me over de inhoud van deze video. Stel één vraag tegelijk en geef feedback op mijn antwoord.",
  ] : [
    "Onderzoek dit onderwerp met wetenschappelijke studies uit OpenAlex en recente nieuwsbronnen.",
    "Bekijk mijn planning, deadlines en openstaande taken en maak een haalbaar studieplan.",
    "Analyseer mijn cijfers en studievoortgang. Waar moet ik de meeste aandacht aan geven?",
    "Maak een studieset met flashcards van dit onderwerp.",
  ], [youtubeMode]);

  // The standalone /grutto-ai route has its own full-page interface and persistent history.
  if (location.pathname === "/grutto-ai") return null;

  const launcherHidden = hiddenActivities.length > 0 || isCommunityOrPersonProfilePage;

  return (
    <>
      <AnimatePresence>
        {showVideoAiTip && !open && !launcherHidden && (
          <motion.div
            key="video-ai-tip"
            initial={{ opacity: 0, x: 8, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="pointer-events-none fixed right-[calc(2rem+63px+12px)] top-[calc(1.5rem+31.5px)] z-40 -translate-y-1/2 max-sm:right-[calc(env(safe-area-inset-right)+12px+63px+8px)] max-sm:top-[calc(env(safe-area-inset-top)+12px+31.5px)]"
          >
            <span className="block whitespace-nowrap rounded-full border border-border/70 bg-background/95 px-3.5 py-2 text-xs font-medium text-foreground shadow-lg backdrop-blur-md">
              Vraag Grutto AI over deze video
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.button
        type="button"
        aria-label="Open Grutto AI"
        title="Grutto AI"
        aria-hidden={launcherHidden}
        tabIndex={launcherHidden ? -1 : 0}
        onClick={() => setOpen(true)}
        initial={activationKey > 0 ? { scale: 0.001, opacity: 0 } : false}
        animate={{ scale: launcherHidden ? 0.001 : 1, opacity: launcherHidden ? 0 : 1 }}
        transition={{ duration: 0.48, ease: [0.18, 1, 0.3, 1] }}
        style={{ transformOrigin: "center center", pointerEvents: launcherHidden ? "none" : "auto" }}
        className="fixed right-8 top-6 max-sm:right-[calc(env(safe-area-inset-right)+12px)] max-sm:top-[calc(env(safe-area-inset-top)+12px)] z-40 flex h-[63px] w-[63px] shrink-0 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-black/5 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span
          aria-hidden="true"
          className="grutto-ai-launcher-glow pointer-events-none absolute -inset-[2px] rounded-full"
        />
        <span className="relative flex h-[63px] w-[63px] items-center justify-center rounded-full bg-white">
          <span aria-hidden="true" className="h-9 w-9 bg-primary" style={{ maskImage: `url(${gruttoIcon})`, WebkitMaskImage: `url(${gruttoIcon})`, maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskPosition: "center", WebkitMaskPosition: "center" }} />
        </span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <>
            <motion.button
              type="button"
              aria-label="Sluit Grutto AI"
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[70] cursor-default bg-black/[0.025] backdrop-blur-[5px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Grutto AI"
              className="pointer-events-none fixed bottom-4 right-8 top-6 z-[71] w-[min(36vw,520px)] min-w-[340px] max-w-[calc(100vw-2rem)] max-sm:bottom-[calc(env(safe-area-inset-bottom)+8px)] max-sm:left-3 max-sm:right-3 max-sm:top-[calc(env(safe-area-inset-top)+8px)] max-sm:w-auto max-sm:min-w-0"
              initial="closed"
              animate="open"
              exit="closed"
              variants={{ open: { opacity: 1 }, closed: { opacity: 1 } }}
            >
              <motion.div
                aria-hidden="true"
                className="grutto-ai-overlay-glow pointer-events-none absolute z-0"
                variants={gruttoAiGlowBoundsVariants}
              >
                <motion.div
                  className="grutto-ai-overlay-glow-source absolute inset-0"
                  variants={gruttoAiGlowShapeVariants}
                />
              </motion.div>
              <motion.div
                ref={panelRef}
                className="pointer-events-auto absolute inset-0 z-10 flex flex-col overflow-hidden rounded-[34px] border border-white/90 bg-white text-[#1f1f1f] ring-1 ring-black/5 shadow-[0_24px_80px_rgba(15,23,42,0.18)]" style={{ transformOrigin: "100% 0%" }}
                variants={gruttoAiPanelVariants}
              >
                <motion.div className="flex h-full min-h-0 flex-col" variants={gruttoAiContentVariants}>
                <header className="flex h-[76px] shrink-0 items-center justify-between pl-6 pr-5">
                  <h2 className="text-[22px] font-semibold tracking-[-0.035em]">Grutto AI</h2>
                  <div className="flex shrink-0 items-center gap-2">
                    <motion.div
                      layout
                      transition={{ layout: { type: "spring", stiffness: 520, damping: 38, mass: 0.72 } }}
                      className="flex h-11 items-center gap-0.5 rounded-full border border-[#e7e7e7] bg-muted/50 p-1 shadow-sm"
                    >
                      <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/80 hover:text-foreground" onClick={toggleHistory} aria-label="Gespreksgeschiedenis" title="Geschiedenis" aria-expanded={historyOpen}>
                        <History className="h-[18px] w-[18px]" />
                      </Button>
                      <AnimatePresence initial={false}>
                        {messages.length > 0 && (
                          <motion.div
                            key="share-conversation-action"
                            layout
                            initial={{ width: 0, opacity: 0, x: 14, scale: 0.82 }}
                            animate={{ width: 36, opacity: 1, x: 0, scale: 1 }}
                            exit={{ width: 0, opacity: 0, x: 14, scale: 0.82 }}
                            transition={{
                              width: { type: "spring", stiffness: 520, damping: 38, mass: 0.72 },
                              opacity: { duration: 0.16, ease: "easeOut" },
                              x: { type: "spring", stiffness: 520, damping: 34 },
                              scale: { type: "spring", stiffness: 520, damping: 34 },
                            }}
                            className="flex h-9 shrink-0 items-center justify-center overflow-hidden"
                          >
                            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:bg-background/80 hover:text-foreground" onClick={() => void shareConversation()} aria-label="Deel volledig gesprek" title="Deel gesprek">
                              <Share2 className="h-[18px] w-[18px]" />
                            </Button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full bg-[#dedede] text-[#333333] shadow-sm hover:bg-[#d2d2d2] hover:text-[#222222]" onClick={newConversation} aria-label="Nieuw gesprek" title="Nieuw gesprek">
                        <Plus className="h-[18px] w-[18px]" />
                      </Button>
                    </motion.div>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e7e7e7] bg-muted/50 p-1 shadow-sm">
                      <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/80 hover:text-foreground" onClick={() => { setHistoryOpen(false); setOpen(false); }} aria-label="Sluiten" title="Sluiten">
                        <X className="h-[22px] w-[22px]" />
                      </Button>
                    </div>
                  </div>
                </header>

                <AnimatePresence>
                  {historyOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -7, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -5, scale: 0.985 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      role="dialog"
                      aria-label="Gespreksgeschiedenis"
                      className="absolute left-5 top-[68px] z-30 w-[min(292px,calc(100%-2.5rem))] overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white shadow-[0_12px_36px_rgba(15,23,42,0.16)]"
                    >
                      <div className="border-b border-[#eeeeee] px-4 py-3 text-sm font-semibold">Recente gesprekken</div>
                      <div className="max-h-[min(52vh,360px)] overflow-y-auto p-1.5">
                        {historyLoading ? (
                          <div className="flex items-center justify-center gap-2 px-3 py-6 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Geschiedenis laden…</div>
                        ) : threads.length === 0 ? (
                          <p className="px-3 py-6 text-center text-xs text-muted-foreground">Nog geen eerdere gesprekken.</p>
                        ) : (
                          threads.map((thread) => (
                            <button
                              key={thread.id}
                              type="button"
                              onClick={() => openThread(thread)}
                              className={
                                "flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-[#f3f3f3] " +
                                (activeId === thread.id ? "bg-[#eeeeee]" : "")
                              }
                            >
                              <span className="min-w-0 flex-1 truncate font-medium">{thread.title || "Nieuw gesprek"}</span>
                              <span className="ml-3 shrink-0 text-[10px] text-muted-foreground">{new Date(thread.updated_at).toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-white px-5 py-7 text-[#1f1f1f]">
                  {messages.length === 0 ? (
                    <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center py-10 text-center">
                      <h3 className="text-xl font-semibold tracking-tight">Waar kan ik je mee helpen?</h3>
                      <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#e7e7e7] bg-white px-3 py-1.5 shadow-sm" aria-label={youtubeMode ? "AI-modus: YouTube" : "AI-model: Cloudflare GLM"}>
                        {youtubeMode ? <YouTubeLogo className="h-[17px] w-[17px]" /> : <svg viewBox="0 0 24 24" className="h-[17px] w-[17px] shrink-0" role="img" aria-label="Cloudflare"><path fill="#F38020" d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1610.0-.2380.0112-.0560.0-.1050.0415-.1270.0976l-.3378 1.1744c-.1475.5068-.0910.9707.1543 1.3164.2250.3164.6050.4989 1.0625.5195l1.8437.1133c.0557 0 .1050.0263.1329.0703.0280.0430.0350.1070.0214.1562-.0280.0840-.1132.1485-.2040.1553l-1.9210.1123c-1.0410.0488-2.1580.8867-2.5527 1.9140l-.1406.3585c-.0280.0710.0215.1416.0986.1416h6.5977c.0770 0 .1474-.0489.1690-.1260.1122-.4082.1757-.8370.1757-1.2803 0-2.6025-2.1250-4.7270-4.7344-4.7270"/></svg>}
                        <span className="text-xs font-medium text-[#555555]">{youtubeMode ? "YouTube" : "Cloudflare GLM"}</span>
                      </div>
                      <div className="mt-5 grid gap-2 text-left">
                        {suggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => void send(suggestion)}
                            className="rounded-2xl border border-border/70 bg-background px-4 py-3 text-sm transition hover:bg-muted/60"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mx-auto w-full max-w-[780px] space-y-8">
                      {messages.map((message, messageIndex) => message.role === "user" ? (
                        <div key={message.id} className="flex justify-end">
                          <div className="max-w-[86%] whitespace-pre-wrap rounded-[24px] bg-[#f2f2f2] px-5 py-3 text-[15px] leading-7 text-[#1f1f1f] sm:max-w-[78%]">
                            {message.content}
                          </div>
                        </div>
                      ) : (
                        <AssistantMessage
                          key={message.id}
                          message={message}
                          onFollowUp={(value) => void send(value)}
                          onRegenerate={() => void regenerateMessage(message.id)}
                          starredLinks={starredLinks}
                          onToggleStar={toggleStar}
                          threadId={activeId}
                          userPrompt={[...messages.slice(0, messageIndex)].reverse().find((previous) => previous.role === "user")?.content || ""}
                        />
                      ))}
                    </div>
                  )}
                  {sending && (
                    <div
                      className="mt-12 min-h-7"
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      <span className="grutto-ai-progress-shimmer text-[15px] leading-6 font-medium">{progressLabel}</span>
                    </div>
                  )}
                </div>

                <footer className="shrink-0 bg-white px-4 pb-4 pt-2">
                  <div className="mx-auto w-full max-w-[860px]">
                    {attachments.length > 0 && (
                      <div className="mb-2 flex max-h-24 flex-wrap gap-2 overflow-y-auto rounded-2xl border bg-background/80 p-2">
                        {attachments.map((attachment) => (
                          <div key={attachment.id} className="flex max-w-[220px] items-center gap-2 rounded-lg bg-muted px-2 py-1 text-xs">
                            {attachment.kind === "image" ? <ImageIcon className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}
                            <span className="truncate">{attachment.name}</span>
                            <button type="button" onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))} aria-label="Bijlage verwijderen">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <motion.div
                      layout
                      initial={false}
                      animate={{ borderRadius: composerLines > 1 ? 26 : 999 }}
                      transition={{
                        layout: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                        borderRadius: { duration: 0.18, ease: "easeOut" },
                      }}
                      className="w-full border border-[#dedede] bg-white px-2 py-1.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,image/*,application/pdf,text/*"
                        className="hidden"
                        onChange={onFileChange}
                      />
                      <div className="relative flex min-w-0 items-end gap-2">
                        <Button type="button" size="icon" variant="ghost" className="mb-0 h-9 w-9 shrink-0 rounded-full" onClick={() => fileInputRef.current?.click()} aria-label="Bestand toevoegen" title="Bestand of afbeelding toevoegen">
                          <Plus className="h-5 w-5" />
                        </Button>
                        <Textarea
                          ref={inputRef}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              void send(draft);
                            }
                          }}
                          placeholder="Vraag Grutto AI iets…"
                          rows={1}
                          className="!min-h-[36px] min-w-0 flex-1 resize-none border-0 bg-transparent px-3 py-1.5 text-[15px] leading-6 shadow-none outline-none transition-[height] duration-300 ease-out placeholder:text-[#8b8b8b] focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                          disabled={sending}
                        />
                        {(composerLines >= 5 || composerExpanded) && (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="absolute right-0 top-0 z-10 h-8 w-8 rounded-full bg-white/90 p-0 text-[#555555] shadow-sm ring-1 ring-black/5 backdrop-blur-sm hover:bg-[#f1f1f1]"
                            onClick={() => setComposerExpanded((current) => !current)}
                            aria-label={composerExpanded ? "Verklein invoerveld" : "Vergroot invoerveld"}
                            title={composerExpanded ? "Verklein invoerveld" : "Vergroot invoerveld"}
                          >
                            {composerExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                          </Button>
                        )}
                        <Button size="icon" className="mb-0 h-9 w-9 min-h-9 min-w-9 shrink-0 self-end rounded-full p-0 bg-[#111111] text-white hover:bg-[#303030]" disabled={(!draft.trim() && attachments.length === 0) || sending} onClick={() => void send(draft)} aria-label="Versturen">
                          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                        </Button>
                      </div>
                    </motion.div>
                    <p className="mt-2 text-center text-[11px] text-[#777777]">Grutto AI kan fouten maken. Controleer belangrijke informatie.</p>
                  </div>
                </footer>
                </motion.div>
              </motion.div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      <GruttoResourceShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        resourceType="scholar_thread"
        title={shareTitle}
        resourceId={activeId}
        payload={sharePayload}
      />
    </>
  );
}

function AssistantMessage({
  message,
  onFollowUp,
  onRegenerate,
  starredLinks,
  onToggleStar,
  threadId,
  userPrompt,
}: {
  message: Message;
  onFollowUp: (value: string) => void;
  onRegenerate: () => void;
  starredLinks: Set<string>;
  onToggleStar: (result: ResultItem) => void;
  threadId: string | null;
  userPrompt: string;
}) {
  const payload = parsePayload(message.content, message.payload);
  const saveRating = async (rating: "up" | "down") => {
    const responseText = payload.intro || message.content || payload.comparison || "";
    const { data, error } = await supabase.functions.invoke("scholar-chat", {
      body: {
        feedback: {
          category: "response_rating",
          thread_id: threadId,
          message_id: message.id,
          user_prompt: userPrompt,
          assistant_response: responseText,
          expected_behavior: rating === "up" ? "Gebruiker beoordeelde het antwoord als nuttig." : "Gebruiker beoordeelde het antwoord als niet nuttig; controleer op fouten of gemiste context.",
          rating: rating === "up" ? 5 : 1,
          surface: "global_grutto_ai",
        },
      },
    });
    if (error || data?.error || data?.saved !== true) {
      toast.error("Je feedback kon niet worden opgeslagen.");
      return;
    }
    toast.success("Feedback opgeslagen. Bedankt!");
  };
  const results = payload.results || [];
  return (
    <div className="space-y-4">
      {(payload.intro || message.content) && (
        <p className="whitespace-pre-wrap text-base leading-relaxed text-[#1f1f1f]">{stripUiMarkup(payload.intro || message.content)}</p>
      )}
      {payload.data_cards?.length ? (
        <div className="space-y-2">
          {payload.data_cards.map((card, index) => (
            <a
              key={card.title + "-" + index}
              href={card.href || "/cijfers"}
              className="block rounded-2xl border bg-card p-4 shadow-sm transition hover:border-primary/40 hover:bg-muted/30"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{card.title}</p>
                  <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight text-foreground">{card.value}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{card.subtitle}</p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <FileText className="h-4 w-4" />
                </div>
              </div>
              {card.details?.length ? (
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3">
                  {card.details.map((detail, detailIndex) => (
                    <div key={detail.label + "-" + detailIndex} className="min-w-0">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{detail.label}</p>
                      <p className="mt-0.5 truncate text-xs font-medium text-foreground">{detail.value}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              <p className="mt-3 flex items-center justify-end gap-1 text-xs font-medium text-muted-foreground">Bekijk cijfers <ArrowRight className="h-3.5 w-3.5" /></p>
            </a>
          ))}
        </div>
      ) : null}
      {payload.charts?.length ? (
        <div className="space-y-3">
          {payload.charts.map((chart, index) => <GruttoAIChart key={chart.title + "-" + index} chart={chart} />)}
        </div>
      ) : null}
      <div className="space-y-3">
        {results.map((result, index) => (
          <ResearchResultCard
            key={result.link || result.title || index}
            result={result}
            index={index}
            isStarred={starredLinks.has(ensureProtocol(result.link || ""))}
            onToggleStar={onToggleStar}
          />
        ))}
      </div>
      {payload.study_sets?.length ? (
        <div className="space-y-2 pt-1">
          {payload.study_sets.map((set) => (
            <a key={set.id} href={"/studieset/" + set.id} className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition hover:bg-muted/40">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-xl">{set.emoji || "📚"}</div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Studieset {set.action === "updated" ? "bijgewerkt" : "aangemaakt"}</p>
                <p className="truncate text-sm font-semibold">{set.title}</p>
              </div>
              <BookOpen className="h-4 w-4 text-muted-foreground" />
              <ArrowRight className="h-4 w-4" />
            </a>
          ))}
        </div>
      ) : null}
      {payload.comparison && <p className="whitespace-pre-wrap text-base leading-relaxed text-[#555555]">{stripUiMarkup(payload.comparison)}</p>}
      {payload.followUps?.length ? (
        <div className="pt-1">
          <p className="mb-2 text-sm font-medium">Verder onderzoeken</p>
          <div className="flex flex-wrap gap-2">
            {payload.followUps.map((followUp, index) => (
              <button key={index} type="button" onClick={() => onFollowUp(stripUiMarkup(followUp))} className="rounded-full border bg-background px-3 py-1.5 text-left text-xs transition hover:bg-muted">
                {stripUiMarkup(followUp)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <MessageActions content={payload.intro || message.content || payload.comparison || ""} onRegenerate={onRegenerate} onRate={saveRating} />
    </div>
  );
}

function GruttoAIChart({ chart }: { chart: AiChart }) {
  const seriesColors = ["#2563eb", "#0d9488", "#9333ea", "#ea580c", "#db2777", "#65a30d"];
  const assessmentAxis = chart.x_label === "Toets";
  const axisStyle = { fontSize: assessmentAxis ? 9 : 11, fill: "hsl(var(--muted-foreground))" };
  const commonAxis = (
    <>
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
      <XAxis dataKey={chart.x_key} tick={axisStyle} tickLine={false} axisLine={false} minTickGap={assessmentAxis ? 0 : 18} interval={assessmentAxis ? 0 : "preserveEnd"} angle={assessmentAxis ? -35 : 0} textAnchor={assessmentAxis ? "end" : "middle"} height={assessmentAxis ? 88 : 30} />
      <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={34} domain={[chart.y_min ?? "auto", chart.y_max ?? "auto"]} />
      <Tooltip
        contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }}
        labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
      />
    </>
  );

  return (
    <section className="min-w-0 rounded-2xl border bg-card p-3 shadow-sm sm:p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-foreground">{chart.title}</h3>
        {chart.subtitle ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{chart.subtitle}</p> : null}
      </div>
      <div className={assessmentAxis ? "h-[290px] w-full min-w-0" : "h-[230px] w-full min-w-0"}>
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === "line" ? (
            <LineChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: assessmentAxis ? 76 : 4 }}>
              {commonAxis}
              {chart.series.length > 1 ? <Legend wrapperStyle={{ fontSize: 11 }} /> : null}
              {chart.series.map((series, index) => (
                <Line
                  key={series.data_key}
                  type="monotone"
                  dataKey={series.data_key}
                  name={series.label}
                  stroke={seriesColors[index % seriesColors.length]}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              {commonAxis}
              <Bar dataKey={chart.series[0]?.data_key || "value"} name={chart.series[0]?.label || "Waarde"} fill="#2563eb" radius={[6, 6, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {chart.x_label ? <p className="mt-1 text-center text-[10px] text-muted-foreground">{chart.x_label}</p> : null}
    </section>
  );
}

function MessageActions({ content, onRegenerate, onRate }: { content: string; onRegenerate: () => void; onRate: (rating: "up" | "down") => Promise<void> }) {
  const [vote, setVote] = useState<"up" | "down" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success("Antwoord gekopieerd");
    } catch {
      toast.error("Kopiëren is niet gelukt.");
    }
  };

  const share = () => {
    window.dispatchEvent(new CustomEvent("grutto-ai-share-content", { detail: { content } }));
  };

  const actionClass = "inline-flex h-8 w-8 items-center justify-center rounded-full text-[#777777] transition hover:bg-[#f1f1f1] hover:text-[#222222]";
  return (
    <div className="mt-1 flex items-center gap-1" aria-label="Antwoordacties">
      <button type="button" onClick={() => void copy()} className={actionClass} aria-label="Kopieer antwoord" title="Kopieer"><Copy className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={() => { const next = vote === "up" ? null : "up"; setVote(next); if (next) void onRate("up"); }} className={actionClass + (vote === "up" ? " bg-[#eeeeee] text-[#222222]" : "")} aria-label="Goed antwoord" aria-pressed={vote === "up"} title="Goed antwoord"><ThumbsUp className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={() => { const next = vote === "down" ? null : "down"; setVote(next); if (next) void onRate("down"); }} className={actionClass + (vote === "down" ? " bg-[#eeeeee] text-[#222222]" : "")} aria-label="Slecht antwoord" aria-pressed={vote === "down"} title="Slecht antwoord"><ThumbsDown className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={() => void share()} className={actionClass} aria-label="Deel antwoord" title="Delen"><Share2 className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={onRegenerate} className={actionClass} aria-label="Genereer opnieuw" title="Opnieuw genereren"><RefreshCw className="h-[17px] w-[17px]" /></button>
    </div>
  );
}

function ResearchResultCard({
  result,
  index,
  isStarred,
  onToggleStar,
}: {
  result: ResultItem;
  index: number;
  isStarred: boolean;
  onToggleStar: (result: ResultItem) => void;
}) {
  const link = ensureProtocol(result.link || "");
  const host = hostOf(link);
  const citation = result.citation || `${(result.authors || []).join(", ")} (${result.year ?? "z.d."}). ${result.title}. ${result.venue || ""} ${link}`;
  const dateLabel = formatDateNl(result.published_date) || (result.year ? String(result.year) : null);
  const kindLabel = result.kind === "press_release" ? "Persbericht" : result.kind === "blog" ? "Blog" : null;

  const copyCitation = async () => {
    try {
      await navigator.clipboard.writeText(citation);
      toast.success("Citatie gekopieerd");
    } catch {
      toast.error("Citatie kopiëren is mislukt.");
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 4) * 0.06 }} className="flex items-stretch gap-2">
      <div className="min-w-0 flex-1 rounded-2xl border bg-card p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {result.favicon || host ? <img src={result.favicon || `https://www.google.com/s2/favicons?domain=${host}&sz=64`} alt="" className="h-5 w-5 rounded-full border bg-white object-contain" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : null}
          <span className="text-xs font-semibold">{result.venue || host || "Bron"}</span>
          {dateLabel && <span className="text-[11px] text-muted-foreground">· {dateLabel}</span>}
          <span className={"rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase " + (result.source === "news" ? "bg-amber-100 text-amber-900" : "bg-indigo-100 text-indigo-900")}>{result.source === "news" ? "Nieuws" : "Studie"}</span>
          {result.access === "open" || result.open_access ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-semibold uppercase text-emerald-800">Open access</span> : result.access === "paywall" ? <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[9px] font-semibold uppercase text-orange-800">Paywall</span> : null}
          {kindLabel && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[9px] font-semibold uppercase text-blue-800">{kindLabel}</span>}
        </div>
        <h3 className="text-sm font-semibold leading-5">{stripUiMarkup(result.title)}</h3>
        {result.authors?.length ? <p className="mt-1 text-xs text-muted-foreground">{result.authors.slice(0, 4).join(", ")}{result.authors.length > 4 ? " e.a." : ""}</p> : null}
        {result.source !== "news" && result.cited_by_count > 0 ? <p className="mt-1 text-xs text-muted-foreground">{result.cited_by_count.toLocaleString("nl-NL")} citaties</p> : null}
        {result.reason && <p className="mt-2 whitespace-pre-wrap text-xs leading-5">{stripUiMarkup(result.reason)}</p>}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        <a href={link} target="_blank" rel="noopener noreferrer" aria-label="Open bron" className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-muted transition hover:bg-muted/70"><ArrowRight className="h-3.5 w-3.5" /></a>
        <button type="button" onClick={() => void copyCitation()} aria-label="Kopieer citatie" className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-muted transition hover:bg-muted/70"><Copy className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={() => onToggleStar({ ...result, link })} aria-label={isStarred ? "Verwijder bewaarde bron" : "Bewaar bron"} className={"inline-flex h-8 w-8 items-center justify-center rounded-lg transition " + (isStarred ? "bg-amber-100 text-amber-700" : "bg-muted hover:bg-muted/70")}><Star className={"h-3.5 w-3.5 " + (isStarred ? "fill-amber-400" : "")} /></button>
      </div>
    </motion.div>
  );
}
