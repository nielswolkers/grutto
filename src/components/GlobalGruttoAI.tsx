import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight, ArrowUp, BookOpen, Copy, ExternalLink, FileText, Image as ImageIcon,
  Loader2, PanelLeft, Paperclip, Plus, Search, Sparkles, Star, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import gruttoIcon from "@/assets/grutto-icon.png";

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

type Thread = { id: string; title: string; updated_at: string };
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
type AppAction = { type: "start_exam_practice"; level?: "HAVO" | "VWO"; subject?: string; topic?: string; section?: string };
type AssistantPayload = {
  intro?: string;
  results?: ResultItem[];
  comparison?: string;
  followUps?: string[];
  study_sets?: StudySetRef[];
  app_action?: AppAction | null;
};
type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  payload?: AssistantPayload;
};
type StarredRow = {
  id: string;
  title: string;
  link: string;
  venue: string | null;
  favicon: string | null;
  source: string;
};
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
  if (payload && (payload.results?.length || payload.study_sets?.length || payload.app_action || payload.intro || payload.comparison)) return payload;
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
        app_action: parsed.app_action?.type === "start_exam_practice" ? parsed.app_action : null,
      };
    } catch {
      // Render a plain-text answer instead.
    }
  }
  return payload || { intro: stripUiMarkup(content), results: [], comparison: "", followUps: [], study_sets: [], app_action: null };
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

export default function GlobalGruttoAI() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [starred, setStarred] = useState<StarredRow[]>([]);
  const [pageContext, setPageContext] = useState<PageContext>({
    pathname: location.pathname,
    page: pageName(location.pathname),
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const starredLinks = useMemo(() => new Set(starred.map((row) => row.link)), [starred]);

  useEffect(() => {
    setPageContext({ pathname: location.pathname, page: pageName(location.pathname) });
  }, [location.pathname]);

  useEffect(() => {
    const handleContext = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown> | null>).detail;
      if (!detail) {
        setPageContext({ pathname: location.pathname, page: pageName(location.pathname) });
        return;
      }
      setPageContext({
        pathname: location.pathname,
        page: pageName(location.pathname),
        ...detail,
      });
    };
    window.addEventListener("grutto-ai-context", handleContext);
    return () => window.removeEventListener("grutto-ai-context", handleContext);
  }, [location.pathname]);

  const loadThreads = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("scholar_threads")
      .select("id, title, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(40);
    if (error) {
      console.warn("Grutto AI-gesprekken konden niet worden geladen:", error.message);
      return;
    }
    setThreads((data || []) as Thread[]);
  }, [user]);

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
    void loadThreads();
    void loadStarred();
  }, [user, loadThreads, loadStarred]);

  useEffect(() => {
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
        .limit(100);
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
      })));
    };
    void loadMessages();
    return () => { cancelled = true; };
  }, [activeId, user]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 160);
  }, [open]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const built = await Promise.all(Array.from(files).map(buildAttachment));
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
    setAttachments([]);
    setHistoryOpen(false);
  };

  const createThread = async () => {
    if (!user) return null;
    const { data, error } = await supabase
      .from("scholar_threads")
      .insert({ user_id: user.id, title: "Nieuw gesprek" })
      .select("id, title, updated_at")
      .single();
    if (error || !data) {
      toast.error("Kon geen nieuw Grutto AI-gesprek aanmaken.");
      return null;
    }
    setThreads((current) => [data as Thread, ...current]);
    setActiveId(data.id);
    return data.id as string;
  };

  const deleteThread = async (threadId: string) => {
    if (!user) return;
    const { error } = await supabase.from("scholar_threads").delete().eq("id", threadId).eq("user_id", user.id);
    if (error) {
      toast.error("Gesprek verwijderen is mislukt.");
      return;
    }
    setThreads((current) => current.filter((thread) => thread.id !== threadId));
    if (activeId === threadId) newConversation();
  };

  const send = async (text: string, baseMessages?: Message[]) => {
    const prompt = text.trim();
    const previous = baseMessages ?? messages;
    if ((!prompt && attachments.length === 0) || sending || !user) return;

    setSending(true);
    setDraft("");
    const sentAttachments = attachments;
    setAttachments([]);
    const names = sentAttachments.map((attachment) => attachment.name);
    const visibleContent = prompt || `(${sentAttachments.length} bijlage${sentAttachments.length === 1 ? "" : "n"})`;
    const optimisticUser: Message = { id: crypto.randomUUID(), role: "user", content: visibleContent };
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

    try {
      if (previous.length === 0) {
        const title = (prompt || names[0] || "Nieuw gesprek").slice(0, 60);
        const { error } = await supabase.from("scholar_threads").update({ title }).eq("id", threadId).eq("user_id", user.id);
        if (!error) setThreads((current) => current.map((thread) => thread.id === threadId ? { ...thread, title } : thread));
      }

      const { data, error } = await supabase.functions.invoke("scholar-chat", {
        body: {
          messages: history,
          attachments: payloadAttachments,
          whiteboard: readWhiteboard(),
          app_context: pageContext,
          exam_context: pageContext.exam_context,
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Grutto AI kon niet antwoorden.");

      const payload: AssistantPayload = {
        intro: stripUiMarkup(data?.intro || ""),
        results: Array.isArray(data?.results) ? data.results : [],
        comparison: stripUiMarkup(data?.comparison || ""),
        followUps: Array.isArray(data?.followUps) ? data.followUps.map(stripUiMarkup).filter(Boolean) : [],
        study_sets: Array.isArray(data?.study_sets) ? data.study_sets : [],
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
          parts: { text: payload.intro || "", payload, search: data?.search } as any,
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
      void loadThreads();
      void loadStarred();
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
      setSending(false);
    }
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

  const suggestions = useMemo(() => [
    "Onderzoek dit onderwerp met wetenschappelijke studies uit OpenAlex en recente nieuwsbronnen.",
    "Bekijk mijn planning, deadlines en openstaande taken en maak een haalbaar studieplan.",
    "Analyseer mijn cijfers en studievoortgang. Waar moet ik de meeste aandacht aan geven?",
    "Maak een studieset met flashcards van dit onderwerp.",
  ], []);

  return (
    <>
      <button
        type="button"
        aria-label="Open Grutto AI"
        title="Grutto AI"
        onClick={() => setOpen(true)}
        className="fixed right-5 top-5 z-[65] flex h-[63px] w-[63px] shrink-0 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-black/5 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span
          aria-hidden="true"
          className="absolute -inset-1 rounded-full opacity-40 blur-[5px] animate-[spin_5s_linear_infinite]"
          style={{ background: "conic-gradient(from 0deg, rgba(34,197,94,0.8), rgba(59,130,246,0.8), rgba(34,197,94,0.8))" }}
        />
        <span className="relative flex h-[63px] w-[63px] items-center justify-center rounded-full bg-white">
          <img src={gruttoIcon} alt="" className="h-9 w-9 object-contain" />
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <>
            <motion.button
              type="button"
              aria-label="Sluit Grutto AI"
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[70] cursor-default bg-black/25 backdrop-blur-[1px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Grutto AI"
              className="fixed inset-y-0 right-0 z-[71] flex w-full max-w-[520px] flex-col border-l bg-background shadow-2xl"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 340, damping: 34 }}
            >
              <header className="flex h-[72px] shrink-0 items-center justify-between border-b px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-border">
                    <span className="absolute -inset-0.5 rounded-full opacity-35 blur-[4px]" style={{ background: "conic-gradient(#22c55e,#3b82f6,#22c55e)" }} />
                    <img src={gruttoIcon} alt="" className="relative h-7 w-7 object-contain" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-semibold">Grutto AI</h2>
                    <p className="truncate text-xs text-muted-foreground">{pageContext.page} · OpenAlex · jouw Grutto-assistent</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="ghost" size="icon" className="rounded-full" onClick={newConversation} aria-label="Nieuw gesprek" title="Nieuw gesprek">
                    <Plus className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setHistoryOpen(true)} aria-label="Gesprekken en bronnen" title="Gesprekken en bronnen">
                    <PanelLeft className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setOpen(false)} aria-label="Sluiten">
                    <X className="h-5 w-5" />
                  </Button>
                </div>
              </header>

              <div ref={scrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
                {messages.length === 0 ? (
                  <div className="mx-auto mt-5 max-w-sm text-center">
                    <div className="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                      <span className="absolute -inset-1 rounded-2xl opacity-35 blur-[9px]" style={{ background: "conic-gradient(#22c55e,#3b82f6,#22c55e)" }} />
                      <img src={gruttoIcon} alt="" className="relative h-10 w-10 object-contain" />
                    </div>
                    <h3 className="text-lg font-semibold">Waar kan ik je mee helpen?</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      Onderzoek, bronnen, schoolwerk, planning, cijfers, bestanden, studiesets en alles wat je in Grutto doet.
                    </p>
                    <div className="mt-5 grid gap-2 text-left">
                      {suggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => void send(suggestion)}
                          className="rounded-2xl border px-4 py-3 text-sm transition hover:bg-muted/60"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((message) => message.role === "user" ? (
                    <div key={message.id} className="flex justify-end">
                      <div className="max-w-[88%] whitespace-pre-wrap rounded-3xl rounded-br-md bg-muted px-4 py-3 text-sm leading-6">
                        {message.content}
                      </div>
                    </div>
                  ) : (
                    <AssistantMessage
                      key={message.id}
                      message={message}
                      onFollowUp={(value) => void send(value)}
                      starredLinks={starredLinks}
                      onToggleStar={toggleStar}
                    />
                  ))
                )}
                {sending && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Grutto AI onderzoekt en verwerkt je Grutto-context…
                  </div>
                )}
              </div>

              <footer className="shrink-0 border-t p-4">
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
                <div className="rounded-3xl border bg-background p-2 shadow-sm focus-within:ring-2 focus-within:ring-primary/15">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,image/*,application/pdf,text/*"
                    className="hidden"
                    onChange={onFileChange}
                  />
                  <div className="flex items-end gap-2">
                    <Button type="button" size="icon" variant="ghost" className="mb-1 shrink-0 rounded-full" onClick={() => fileInputRef.current?.click()} aria-label="Bestand toevoegen" title="Bestand of afbeelding toevoegen">
                      <Paperclip className="h-4 w-4" />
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
                      placeholder="Vraag Grutto AI iets over je werkruimte…"
                      rows={2}
                      className="max-h-36 min-h-[54px] resize-none border-0 bg-transparent px-3 py-2 shadow-none focus-visible:ring-0"
                      disabled={sending}
                    />
                    <Button size="icon" className="mb-1 h-9 w-9 shrink-0 rounded-full" disabled={(!draft.trim() && attachments.length === 0) || sending} onClick={() => void send(draft)} aria-label="Versturen">
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                    </Button>
                  </div>
                  <div className="flex items-center justify-between px-3 pb-1 pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Search className="h-3 w-3" /> OpenAlex · nieuws · jouw Grutto-gegevens
                    </span>
                    <span className="text-[10px] text-muted-foreground">Enter om te versturen</span>
                  </div>
                </div>
                <p className="mt-2 text-center text-[10px] text-muted-foreground">Je eigen gegevens blijven afgeschermd van andere Grutto-accounts.</p>
              </footer>

              <AnimatePresence>
                {historyOpen && (
                  <motion.div
                    className="absolute inset-0 z-[3] flex flex-col bg-background"
                    initial={{ x: "100%" }}
                    animate={{ x: 0 }}
                    exit={{ x: "100%" }}
                    transition={{ type: "tween", duration: 0.22 }}
                  >
                    <div className="flex h-[72px] items-center justify-between border-b px-5">
                      <h3 className="font-semibold">Gesprekken en opgeslagen bronnen</h3>
                      <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setHistoryOpen(false)} aria-label="Terug">
                        <X className="h-5 w-5" />
                      </Button>
                    </div>
                    <div className="p-3">
                      <Button onClick={newConversation} className="w-full gap-2 rounded-full" size="sm">
                        <Plus className="h-4 w-4" /> Nieuw gesprek
                      </Button>
                    </div>
                    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
                      <p className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gesprekken</p>
                      {threads.map((thread) => (
                        <div key={thread.id} className={"group flex items-center gap-2 rounded-xl px-3 py-2 " + (activeId === thread.id ? "bg-muted" : "hover:bg-muted/60")}>
                          <button
                            type="button"
                            onClick={() => { setActiveId(thread.id); setHistoryOpen(false); }}
                            className="min-w-0 flex-1 truncate text-left text-sm"
                          >
                            {thread.title}
                          </button>
                          <button type="button" onClick={() => void deleteThread(thread.id)} className="shrink-0 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:text-destructive" aria-label="Gesprek verwijderen">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      {threads.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">Nog geen gesprekken.</p>}
                      <div className="mt-5 border-t pt-4">
                        <p className="mb-2 flex items-center gap-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <Star className="h-3.5 w-3.5 text-amber-500" /> Starred Sources
                        </p>
                        {starred.map((source) => (
                          <a key={source.id} href={source.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-muted/60">
                            {source.favicon ? <img src={source.favicon} alt="" className="h-5 w-5 shrink-0 rounded-full border bg-white object-contain" /> : <div className="h-5 w-5 shrink-0 rounded-full bg-muted" />}
                            <span className="min-w-0 flex-1 truncate text-sm">{source.title}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          </a>
                        ))}
                        {starred.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">Bewaar bronnen met de ster bij een resultaat.</p>}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function AssistantMessage({
  message,
  onFollowUp,
  starredLinks,
  onToggleStar,
}: {
  message: Message;
  onFollowUp: (value: string) => void;
  starredLinks: Set<string>;
  onToggleStar: (result: ResultItem) => void;
}) {
  const payload = parsePayload(message.content, message.payload);
  const results = payload.results || [];
  return (
    <div className="space-y-4">
      {(payload.intro || message.content) && (
        <p className="whitespace-pre-wrap text-sm leading-6">{stripUiMarkup(payload.intro || message.content)}</p>
      )}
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
      {payload.comparison && <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{stripUiMarkup(payload.comparison)}</p>}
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
