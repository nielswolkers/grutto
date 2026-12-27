import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ArrowRight, Copy, Plus, Send, Trash2, Loader2, X, Star, Paperclip, Image as ImageIcon, FileText, Upload, BookOpen, Pencil, RefreshCw, Share2, ThumbsDown, ThumbsUp, Menu } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import gruttoIcon from "@/assets/grutto-icon.png";
import GruttoResourceShareDialog from "@/components/GruttoResourceShareDialog";

// ============ Attachments (#15, #16) ============
async function getScholarFunctionError(error: any): Promise<string> {
  const response = error?.context;
  if (response && typeof response.clone === "function") {
    try {
      const body = await response.clone().json();
      if (body?.error) {
        if (response.status === 402) return "Grutto AI heeft momenteel geen AI-tegoed (HTTP 402). De Edge Function werkt, maar de AI-provider weigert het verzoek. Vul AI-tegoed aan of configureer een eigen AI-provider.";
        if (response.status === 429) return "Grutto AI is tijdelijk te vaak aangeroepen (HTTP 429). Probeer het straks opnieuw.";
        return String(body.error);
      }
    } catch { /* Response body was not JSON. */ }
  }
  return error?.message || "Grutto AI kon niet antwoorden.";
}

const IMAGE_MIMES = ["image/jpeg","image/jpg","image/png","image/webp","image/gif"];
const TEXT_MIMES = ["text/plain","text/markdown","text/csv","application/csv"];
const DOC_MIMES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // docx
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", // pptx
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // xlsx
];
const TEXT_EXT = ["txt","md","csv"];
const DOC_EXT = ["pdf","docx","pptx","xlsx"];
const IMG_EXT = ["jpg","jpeg","png","webp","gif"];
const MAX_FILE_MB = 20;

interface Attachment {
  id: string;
  kind: "image" | "file";
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  text?: string;
}

function extOf(name: string) { return (name.split(".").pop() || "").toLowerCase(); }
function isAccepted(file: File) {
  const ext = extOf(file.name);
  if (IMAGE_MIMES.includes(file.type) || IMG_EXT.includes(ext)) return "image" as const;
  if (DOC_MIMES.includes(file.type) || DOC_EXT.includes(ext) || TEXT_MIMES.includes(file.type) || TEXT_EXT.includes(ext)) return "file" as const;
  return null;
}
function fileToDataUrl(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}
function fileToText(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(f);
  });
}
async function buildAttachment(file: File): Promise<Attachment | null> {
  const kind = isAccepted(file);
  if (!kind) { toast.error(`Niet ondersteund: ${file.name}`); return null; }
  if (file.size > MAX_FILE_MB * 1024 * 1024) { toast.error(`${file.name} is te groot (max ${MAX_FILE_MB}MB)`); return null; }
  const ext = extOf(file.name);
  const dataUrl = await fileToDataUrl(file);
  const att: Attachment = { id: crypto.randomUUID(), kind, name: file.name, mime: file.type || "", size: file.size, dataUrl };
  if (TEXT_MIMES.includes(file.type) || TEXT_EXT.includes(ext)) {
    try { att.text = await fileToText(file); } catch { /* noop */ }
  }
  return att;
}

interface Thread { id: string; title: string; updated_at: string; }
interface ResultItem {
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
}
interface StudySetRef { id: string; title: string; emoji?: string; action: "created" | "updated"; }
interface AppAction { type: "start_exam_practice"; level?: "HAVO" | "VWO"; subject?: string; topic?: string; section?: string; }
interface AssistantPayload {
  intro?: string;
  results?: ResultItem[];
  comparison?: string;
  followUps?: string[];
  study_sets?: StudySetRef[];
  app_action?: AppAction | null;
}
interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  payload?: AssistantPayload;
  hasAttachments?: boolean;
}
interface StarredRow {
  id: string;
  title: string;
  link: string;
  venue: string | null;
  favicon: string | null;
  source: string;
}

function stripStars(text: string) {
  return text
    .replace(/^\s*json\s*/i, "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$2")
    .replace(/[\*`_]+/g, "")
    .trim();
}

function safePayloadFromContent(content: string, payload?: AssistantPayload): AssistantPayload | undefined {
  if (payload?.results?.length || payload?.study_sets?.length || payload?.app_action) return payload;
  const cleaned = stripStars(content || "");
  if (!cleaned.includes('"results"') && !cleaned.includes('"study_sets"')) return payload;
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return payload;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return {
      intro: stripStars(parsed.intro || ""),
      results: Array.isArray(parsed.results) ? parsed.results : [],
      comparison: stripStars(parsed.comparison || ""),
      followUps: Array.isArray(parsed.followUps) ? parsed.followUps.map(stripStars) : [],
      study_sets: Array.isArray(parsed.study_sets) ? parsed.study_sets : [],
      app_action: parsed.app_action?.type === "start_exam_practice" ? parsed.app_action : null,
    };
  } catch {
    return payload;
  }
}

function formatDateNl(iso?: string | null) {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

export default function Scholar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState("Gesprek met Grutto AI");
  const [sharePayload, setSharePayload] = useState<Record<string, unknown>>({ messages: [] });
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [starred, setStarred] = useState<StarredRow[]>([]);
  const starredLinks = useMemo(() => new Set(starred.map((s) => s.link)), [starred]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const dragCounter = useRef(0);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files);
    const built = await Promise.all(arr.map(buildAttachment));
    const ok = built.filter(Boolean) as Attachment[];
    if (ok.length) setAttachments((p) => [...p, ...ok]);
  }, []);

  const removeAttachment = (id: string) => setAttachments((p) => p.filter((a) => a.id !== id));

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!e.clipboardData?.files?.length) return;
      addFiles(e.clipboardData.files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  useEffect(() => { if (user) { loadThreads(); loadStarred(); } }, [user]);
  useEffect(() => {
    // Do not replace the optimistic message with an empty thread load while
    // its first user-message insert is still in flight.
    if (sending) return;
    if (activeId) loadMessages(activeId);
    else setMessages([]);
  }, [activeId, sending]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, sending]);

  async function loadThreads() {
    const { data } = await supabase
      .from("scholar_threads").select("id, title, updated_at")
      .order("updated_at", { ascending: false });
    setThreads(data || []);
  }

  async function loadStarred() {
    const { data } = await supabase
      .from("starred_sources").select("id, title, link, venue, favicon, source")
      .order("created_at", { ascending: false });
    setStarred((data as StarredRow[]) || []);
  }

  const toggleStar = useCallback(async (r: ResultItem) => {
    if (!user) { toast.error("Log in om bronnen te bewaren"); return; }
    if (starredLinks.has(r.link)) {
      const row = starred.find((s) => s.link === r.link);
      if (!row) return;
      await supabase.from("starred_sources").delete().eq("id", row.id);
      setStarred((p) => p.filter((s) => s.id !== row.id));
      toast.success("Verwijderd uit Starred Sources");
    } else {
      const { data, error } = await supabase.from("starred_sources").insert({
        user_id: user.id,
        title: r.title,
        link: r.link,
        venue: r.venue,
        authors: r.authors,
        published_date: r.published_date ?? null,
        source: r.source ?? "scholar",
        citation: r.citation,
        favicon: r.favicon ?? null,
      }).select("id, title, link, venue, favicon, source").single();
      if (error) { toast.error("Kon bron niet bewaren"); return; }
      setStarred((p) => [data as StarredRow, ...p]);
      toast.success("Toegevoegd aan Starred Sources");
    }
  }, [user, starred, starredLinks]);

  async function newThread(preserveMessages = false): Promise<string | null> {
    if (!user) return null;
    const { data, error } = await supabase
      .from("scholar_threads").insert({ user_id: user.id, title: "Nieuw gesprek" }).select().single();
    if (error) { toast.error("Kon gesprek niet aanmaken"); return null; }
    setThreads((prev) => [data as Thread, ...prev]);
    setActiveId(data.id);
    if (!preserveMessages) setMessages([]);
    return data.id;
  }

  async function deleteThread(id: string) {
    await supabase.from("scholar_threads").delete().eq("id", id);
    setThreads((p) => p.filter((t) => t.id !== id));
    if (activeId === id) { setActiveId(null); setMessages([]); }
  }

  async function loadMessages(threadId: string) {
    const { data } = await supabase
      .from("scholar_messages").select("id, role, parts")
      .eq("thread_id", threadId).order("created_at");
    setMessages((data || []).map((m: any) => ({
      id: m.id,
      role: m.role,
      content: typeof m.parts?.text === "string" ? stripStars(m.parts.text) : "",
      payload: safePayloadFromContent(typeof m.parts?.text === "string" ? m.parts.text : "", m.parts?.payload),
      hasAttachments: Array.isArray(m.parts?.attachment_names) && m.parts.attachment_names.length > 0,
    })));
  }

  function readWhiteboard() {
    try {
      const boards = JSON.parse(localStorage.getItem("workspace_boards") || "[]");
      return (Array.isArray(boards) ? boards : []).map((b: any) => ({
        name: b.name,
        cards: (b.cards || []).map((c: any) => c.type === "note" ? { type: "note", title: c.title, content: String(c.content || "").slice(0, 1500) }
          : c.type === "todo" ? { type: "todo", title: c.title, items: (c.items || []).map((i: any) => ({ text: i.text, completed: i.completed })) }
          : c.type === "link" ? { type: "link", url: c.url, title: c.title } : { type: c.type }),
      }));
    } catch { return null; }
  }

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  async function resubmitEdit(msgId: string) {
    const idx = messages.findIndex((m) => m.id === msgId);
    const text = editText.trim();
    if (idx < 0 || !text || sending) return;
    const removed = messages.slice(idx).map((m) => m.id);
    const base = messages.slice(0, idx);
    setEditingId(null);
    setMessages(base);
    const { error } = await supabase.from("scholar_messages").delete().in("id", removed);
    if (error) { toast.error("Kon oude berichten niet verwijderen"); }
    await send(text, base);
  }

  function openShare(title: string, content: string) {
    if (!content.trim()) return;
    setShareTitle(title);
    setSharePayload({ messages: [{ role: "assistant", content }] });
    setShareOpen(true);
  }

  async function shareConversation() {
    if (!messages.length) return;
    const title = threads.find((thread) => thread.id === activeId)?.title || "Gesprek met Grutto AI";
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
    setShareTitle(title);
    setSharePayload({ messages: [{ role: "assistant", content: transcript }] });
    setShareOpen(true);
  }

  async function regenerateAssistant(messageId: string) {
    const assistantIndex = messages.findIndex((message) => message.id === messageId);
    if (assistantIndex < 0 || sending || !activeId) return;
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
    const { error } = await supabase
      .from("scholar_messages")
      .delete()
      .eq("thread_id", activeId)
      .in("id", discardedIds);
    if (error) {
      toast.error("Het antwoord kon niet opnieuw worden gegenereerd.");
      return;
    }
    setMessages(previous);
    await send(prompt, previous);
  }

  async function send(text: string, baseMessages?: Message[]) {
    const trimmed = text.trim();
    const prior = baseMessages ?? messages;
    if ((!trimmed && attachments.length === 0) || sending) return;

    // Render the user's message synchronously, before creating a thread or
    // waiting for any database/network request.
    setSending(true);
    setInput("");
    const sentAttachments = attachments;
    setAttachments([]);
    const attachmentSummary = sentAttachments.length
      ? `\n\n[Bijlagen: ${sentAttachments.map((a) => a.name).join(", ")}]`
      : "";
    const visibleContent = trimmed || (sentAttachments.length ? `(${sentAttachments.length} bijlage${sentAttachments.length > 1 ? "n" : ""})` : "");
    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: visibleContent, hasAttachments: sentAttachments.length > 0 };
    setMessages([...prior, userMsg]);

    let threadId = activeId;
    if (!threadId) threadId = await newThread(true);
    if (!threadId) {
      setSending(false);
      return;
    }

    const { data: savedUser, error: saveUserError } = await supabase
      .from("scholar_messages")
      .insert({
        thread_id: threadId,
        role: "user",
        parts: { text: visibleContent, attachment_names: sentAttachments.map((attachment) => attachment.name) },
      })
      .select("id")
      .single();
    if (saveUserError) {
      toast.error("Je bericht kon niet worden opgeslagen. Het staat nog in beeld.");
      setSending(false);
      return;
    }
    if (savedUser?.id) {
      const tempId = userMsg.id;
      userMsg.id = savedUser.id;
      setMessages((current) => current.map((message) => message.id === tempId ? { ...message, id: savedUser.id } : message));
    }

    if (prior.length === 0) {
      const title = (trimmed || sentAttachments[0]?.name || "Nieuw gesprek").slice(0, 60);
      await supabase.from("scholar_threads").update({ title }).eq("id", threadId);
      setThreads((current) => current.map((thread) => thread.id === threadId ? { ...thread, title } : thread));
    }

    try {
      const history = [...prior, { ...userMsg, content: (trimmed || "Analyseer de bijlagen.") + attachmentSummary }].map((m) => ({ role: m.role, content: m.content }));
      // Strip dataUrl from text-only attachments to reduce payload (keep dataUrl for image/pdf)
      const payloadAttachments = sentAttachments.map((a) => ({
        kind: a.kind, name: a.name, mime: a.mime,
        dataUrl: a.text ? undefined : a.dataUrl,
        text: a.text,
      }));
      const { data, error } = await supabase.functions.invoke("scholar-chat", {
        body: {
          messages: history,
          thread_id: threadId,
          attachments: payloadAttachments,
          whiteboard: readWhiteboard(),
          app_context: { pathname: "/grutto-ai", page: "Grutto AI" },
        },
      });
      if (error) throw new Error(await getScholarFunctionError(error));
      if (data?.error) throw new Error(data.error);
      const payload: AssistantPayload = {
        intro: stripStars(data?.intro || ""),
        results: data?.results || [],
        comparison: stripStars(data?.comparison || ""),
        followUps: (data?.followUps || []).map(stripStars),
        study_sets: Array.isArray(data?.study_sets) ? data.study_sets : [],
        app_action: data?.app_action?.type === "start_exam_practice" ? data.app_action : null,
      };
      const assistant: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: stripStars(payload.intro || ""),
        payload,
      };
      const { data: savedAsst } = await supabase.from("scholar_messages").insert({
        thread_id: threadId,
        role: "assistant",
        parts: { text: payload.intro || "", payload, search: data?.search } as any,
      }).select("id").single();
      if (savedAsst?.id) assistant.id = savedAsst.id;
      setMessages((p) => [...p, assistant]);
      if (payload.app_action?.type === "start_exam_practice") {
        navigate("/examentraining", { state: { gruttoAiAction: payload.app_action } });
      }
      await supabase.from("scholar_threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
    } catch (e: any) {
      const message = e?.message || "Verzoek mislukt";
      toast.error(message);
      setMessages((p) => [...p, { id: crypto.randomUUID(), role: "assistant", content: message }]);
    } finally {
      setSending(false);
    }
  }

  const suggestions = useMemo(() => [
    "Recente studies over transformer-interpretatie sinds 2022",
    "Nieuwsartikelen over EU AI Act van de afgelopen maand",
    "Bronnen over CRISPR off-target effecten (studies + nieuws)",
  ], []);

  return (
    <div
      className="relative flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] min-h-0 overflow-hidden bg-white text-[#1f1f1f] md:h-[calc(100vh-64px)]"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes("Files")) return;
        e.preventDefault();
        dragCounter.current += 1;
        setDragOver(true);
      }}
      onDragLeave={() => {
        dragCounter.current -= 1;
        if (dragCounter.current <= 0) { dragCounter.current = 0; setDragOver(false); }
      }}
      onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => {
        if (!e.dataTransfer?.files?.length) return;
        e.preventDefault();
        dragCounter.current = 0;
        setDragOver(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      <AnimatePresence>
        {dragOver && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute inset-0 z-40 bg-primary/10 backdrop-blur-sm border-4 border-dashed border-primary rounded-xl flex items-center justify-center pointer-events-none"
          >
            <div className="bg-background/90 rounded-2xl px-8 py-6 shadow-xl flex flex-col items-center gap-3">
              <Upload className="w-10 h-10 text-primary" />
              <p className="text-xl font-semibold">Laat los om te uploaden</p>
              <p className="text-sm text-muted-foreground">Afbeeldingen of bestanden — meerdere tegelijk toegestaan</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mobileSidebarOpen && (
          <motion.button
            type="button"
            aria-label="Sluit gespreksgeschiedenis"
            className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px] md:hidden"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setMobileSidebarOpen(false)}
          />
        )}
      </AnimatePresence>
      <aside className={cn(
        "flex h-full shrink-0 flex-col border-r border-[#e5e5e5] bg-[#f9f9f9] text-[#1f1f1f]",
        mobileSidebarOpen
          ? "fixed inset-y-0 left-0 z-50 w-[min(86vw,320px)] pt-[env(safe-area-inset-top)] shadow-2xl md:relative md:z-auto md:w-[272px] md:pt-0 md:shadow-none"
          : "hidden w-[272px] md:flex",
      )}>
        <div className="flex h-[68px] shrink-0 items-center gap-3 border-b border-border px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white ring-1 ring-border">
            <img src={gruttoIcon} alt="" className="h-7 w-7 object-contain" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold">Grutto AI</h1>
            <p className="truncate text-[11px] text-muted-foreground">Persoonlijke studieassistent</p>
          </div>
          <button type="button" onClick={() => setMobileSidebarOpen(false)} className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted md:hidden" aria-label="Sluiten">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1 p-3">
          <Button onClick={() => void newThread()} className="w-full justify-start gap-3 rounded-xl" variant="outline">
            <Plus className="h-4 w-4" /> Nieuw gesprek
          </Button>
          <Button onClick={() => void shareConversation()} className="w-full justify-start gap-3 rounded-xl" variant="ghost" disabled={messages.length === 0}>
            <Share2 className="h-4 w-4" /> Deel gesprek
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <p className="px-3 pb-2 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recente gesprekken</p>
          <div className="space-y-1">
            {threads.map((thread) => (
              <div
                key={thread.id}
                className={cn(
                  "group flex items-center gap-1 rounded-xl px-3 py-2 text-sm transition",
                  activeId === thread.id ? "bg-[#e9e9e9]" : "hover:bg-[#efefef]",
                )}
              >
                <button type="button" onClick={() => { setActiveId(thread.id); setMobileSidebarOpen(false); }} className="min-w-0 flex-1 truncate text-left">
                  {thread.title}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteThread(thread.id)}
                  className="shrink-0 rounded-md p-1 text-muted-foreground opacity-0 transition hover:bg-background hover:text-destructive group-hover:opacity-100"
                  aria-label="Gesprek verwijderen"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {threads.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Nog geen gesprekken.</p>}
          </div>
        </div>

        <div className="max-h-[34%] shrink-0 overflow-y-auto border-t border-border px-2 pb-3">
          <p className="mb-2 flex items-center gap-2 px-3 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" /> Opgeslagen bronnen
          </p>
          {starred.map((source) => (
            <a key={source.id} href={source.link} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-muted/70">
              {source.favicon ? <img src={source.favicon} alt="" className="h-5 w-5 shrink-0 rounded-full border bg-white object-contain" /> : <div className="h-5 w-5 shrink-0 rounded-full bg-muted" />}
              <span className="min-w-0 flex-1 truncate text-sm">{source.title}</span>
              <button
                type="button"
                onClick={async (event) => {
                  event.preventDefault();
                  await supabase.from("starred_sources").delete().eq("id", source.id);
                  setStarred((current) => current.filter((row) => row.id !== source.id));
                }}
                className="shrink-0 rounded p-1 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"
                aria-label="Verwijder opgeslagen bron"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </a>
          ))}
          {starred.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Bewaar bronnen met de ster bij een resultaat.</p>}
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col bg-white">
        <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[#eeeeee] bg-white px-3 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0 rounded-full" onClick={() => setMobileSidebarOpen(true)} aria-label="Open gesprekken en opgeslagen bronnen">
              <Menu className="h-5 w-5" />
            </Button>
            <span className="truncate text-sm font-semibold">Grutto AI</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button type="button" size="icon" variant="ghost" className="h-9 w-9 rounded-full" onClick={() => void shareConversation()} disabled={messages.length === 0} aria-label="Deel gesprek">
              <Share2 className="h-4 w-4" />
            </Button>
            <Button type="button" size="icon" variant="ghost" className="h-9 w-9 rounded-full" onClick={() => void newThread()} aria-label="Nieuw gesprek">
              <Plus className="h-5 w-5" />
            </Button>
          </div>
        </div>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[780px] space-y-8 px-4 py-6 pb-8 sm:px-6 sm:py-8 md:px-6 md:py-10">
            {messages.length === 0 ? (
              <div className="flex min-h-[58vh] flex-col items-center justify-center py-12 text-center">
                <h2 className="text-2xl font-semibold tracking-tight">Waar kan ik je mee helpen?</h2>
                <p className="mt-2 mb-6 max-w-lg text-sm leading-6 text-muted-foreground">Onderzoek, bronnen, schoolwerk, planning en alles wat je in Grutto doet.</p>
                <div className="flex w-full max-w-lg flex-col gap-2">
                  {suggestions.map((s) => (
                    <button key={s} onClick={() => send(s)} className="rounded-2xl border border-border/70 bg-background px-4 py-3 text-left text-sm text-muted-foreground transition hover:bg-muted/60 hover:text-foreground">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => m.role === "user" ? (
                <div key={m.id} className="group flex justify-end items-start gap-2">
                  {editingId === m.id ? (
                    <div className="w-full max-w-[85%] rounded-2xl border border-[#dedede] bg-white p-2">
                      <Textarea
                        autoFocus
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); resubmitEdit(m.id); }
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="min-h-[60px] text-base border-0 focus-visible:ring-0 resize-none"
                      />
                      <div className="flex justify-end gap-2 mt-2">
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Annuleren</Button>
                        <Button size="sm" onClick={() => resubmitEdit(m.id)} disabled={!editText.trim() || sending}>Verzenden</Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {!sending && (
                        <button
                          onClick={() => { setEditingId(m.id); setEditText(m.content); }}
                          className="mt-2 p-1.5 rounded-full text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted hover:text-foreground transition"
                          aria-label="Bericht bewerken"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <div className="max-w-[82%] whitespace-pre-wrap rounded-[24px] bg-[#f2f2f2] px-5 py-3 text-[15px] leading-7 text-[#1f1f1f]">{m.content}</div>
                    </>
                  )}
                </div>
              ) : (
                <AssistantMessage
                  key={m.id}
                  message={m}
                  onFollowUp={send}
                  onRegenerate={() => void regenerateAssistant(m.id)}
                  starredLinks={starredLinks}
                  onToggleStar={toggleStar}
                  onShare={(content) => openShare(threads.find((thread) => thread.id === activeId)?.title || "Grutto AI-antwoord", content)}
                />
              ))
            )}
            {sending && <div className="pt-8"><div className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Onderzoeken… (synoniemen, meerdere rondes)</div></div>}
          </div>
        </div>

        <footer className="shrink-0 bg-white px-4 pb-4 pt-2">
          <div className="mx-auto w-full max-w-[860px]">
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2 rounded-2xl border bg-background/70 backdrop-blur-md p-2 shadow">
                {attachments.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 rounded-lg bg-muted px-2 py-1 text-sm max-w-[220px]">
                    {a.kind === "image" && a.dataUrl ? (
                      <img src={a.dataUrl} alt={a.name} className="w-8 h-8 rounded object-cover shrink-0" />
                    ) : a.kind === "image" ? (
                      <ImageIcon className="w-4 h-4 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate">{a.name}</span>
                    <button onClick={() => removeAttachment(a.id)} className="text-muted-foreground hover:text-destructive shrink-0">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-full border border-[#dedede] bg-white p-2 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-colors focus-within:border-[#bdbdbd]">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,image/*,application/pdf,text/*"
                className="hidden"
                onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.currentTarget.value = ""; }}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="shrink-0 rounded-full"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Bestand toevoegen"
                title="Afbeelding of bestand toevoegen"
              >
                <Plus className="w-5 h-5" />
              </Button>
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
                placeholder="Vraag Grutto AI iets…"
                rows={1}
                className="min-h-[42px] max-h-32 resize-none border-0 bg-transparent text-[15px] placeholder:text-[#8b8b8b] focus-visible:ring-0"
              />
              <Button onClick={() => send(input)} disabled={(!input.trim() && attachments.length === 0) || sending} size="icon" className="h-9 w-9 shrink-0 rounded-full bg-[#111111] text-white hover:bg-[#303030]">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </div>
            <p className="mt-2 text-center text-[11px] text-[#777777]">Grutto AI kan fouten maken. Controleer belangrijke informatie.</p>
          </div>
        </footer>

      </div>
      <GruttoResourceShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        resourceType="scholar_thread"
        title={shareTitle}
        resourceId={activeId}
        payload={sharePayload}
      />
    </div>
  );
}

function AssistantMessage({ message, onFollowUp, onRegenerate, starredLinks, onToggleStar, onShare }: {
  message: Message; onFollowUp: (s: string) => void; onRegenerate: () => void;
  starredLinks: Set<string>; onToggleStar: (r: ResultItem) => void; onShare: (content: string) => void;
}) {
  const p = safePayloadFromContent(message.content, message.payload);
  const results = p?.results || [];
  return (
    <div className="space-y-4">
      {(p?.intro || message.content) && (
        <p className="text-base leading-relaxed">{stripStars(p?.intro || message.content)}</p>
      )}

      <div className="space-y-3">
        {results.map((r, i) => (
          <ResultCard
            key={i}
            r={r}
            index={i}
            isStarred={starredLinks.has(ensureProtocol(stripStars(r.link || "").trim()))}
            onToggleStar={onToggleStar}
          />
        ))}
      </div>

      {p?.study_sets && p.study_sets.length > 0 && (
        <div className="space-y-2 pt-2">
          {p.study_sets.map((s, i) => (
            <motion.div
              key={s.id}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 + 0.05 }}
            >
              <Link
                to={`/studieset/${s.id}`}
                className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted/40 transition-colors shadow-sm"
              >
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-2xl shrink-0">
                  {s.emoji || "📚"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">
                    Studieset {s.action === "updated" ? "bijgewerkt" : "aangemaakt"}
                  </div>
                  <div className="font-semibold truncate">{s.title}</div>
                </div>
                <BookOpen className="w-5 h-5 text-muted-foreground shrink-0" />
                <ArrowRight className="w-5 h-5 shrink-0" />
              </Link>
            </motion.div>
          ))}
        </div>
      )}


      {p?.comparison && (
        <motion.p
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: results.length * 0.12 + 0.1 }}
          className="text-base text-muted-foreground leading-relaxed"
        >
          {stripStars(p.comparison)}
        </motion.p>
      )}

      {p?.followUps && p.followUps.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: results.length * 0.12 + 0.2 }}
          className="pt-2"
        >
          <p className="text-base font-medium mb-2">Wil je meer details over:</p>
          <div className="flex flex-wrap gap-2">
            {p.followUps.map((f, i) => (
              <button
                key={i}
                onClick={() => onFollowUp(f)}
                className="rounded-full border bg-background px-4 py-2 text-sm hover:bg-muted hover:border-foreground/30 transition-colors text-left"
              >
                {stripStars(f)}
              </button>
            ))}
          </div>
        </motion.div>
      )}
      <MessageActions content={p?.intro || message.content || p?.comparison || ""} onRegenerate={onRegenerate} onShare={() => onShare(p?.intro || message.content || p?.comparison || "")} />
    </div>
  );
}

function MessageActions({ content, onRegenerate, onShare }: { content: string; onRegenerate: () => void; onShare: () => void }) {
  const [vote, setVote] = useState<"up" | "down" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success("Antwoord gekopieerd");
    } catch {
      toast.error("Kopiëren is niet gelukt.");
    }
  };

  const share = () => onShare();

  const actionClass = "inline-flex h-8 w-8 items-center justify-center rounded-full text-[#777777] transition hover:bg-[#f1f1f1] hover:text-[#222222]";
  return (
    <div className="mt-1 flex items-center gap-1" aria-label="Antwoordacties">
      <button type="button" onClick={() => void copy()} className={actionClass} aria-label="Kopieer antwoord" title="Kopieer"><Copy className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={() => setVote(vote === "up" ? null : "up")} className={actionClass + (vote === "up" ? " bg-[#eeeeee] text-[#222222]" : "")} aria-label="Goed antwoord" aria-pressed={vote === "up"} title="Goed antwoord"><ThumbsUp className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={() => setVote(vote === "down" ? null : "down")} className={actionClass + (vote === "down" ? " bg-[#eeeeee] text-[#222222]" : "")} aria-label="Slecht antwoord" aria-pressed={vote === "down"} title="Slecht antwoord"><ThumbsDown className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={() => void share()} className={actionClass} aria-label="Deel antwoord" title="Delen"><Share2 className="h-[17px] w-[17px]" /></button>
      <button type="button" onClick={onRegenerate} className={actionClass} aria-label="Genereer opnieuw" title="Opnieuw genereren"><RefreshCw className="h-[17px] w-[17px]" /></button>
    </div>
  );
}

function ensureProtocol(u: string) {
  const s = (u || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("//")) return `https:${s}`;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(s)) return `https://${s}`;
  return s;
}

function hostOf(u: string) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return null; }
}

function ResultCard({ r, index, isStarred, onToggleStar }: {
  r: ResultItem; index: number; isStarred: boolean; onToggleStar: (r: ResultItem) => void;
}) {
  const link = ensureProtocol(stripStars(r.link || "").trim());
  const host = hostOf(link);
  const favicon = r.favicon || (host ? `https://www.google.com/s2/favicons?domain=${host}&sz=64` : null);
  const citation = stripStars(r.citation || `${(r.authors || []).join(", ")} (${r.year ?? "n.d."}). ${r.title}. ${r.venue ?? ""}`.trim());
  const dateLabel = formatDateNl(r.published_date) || (r.year ? String(r.year) : null);
  const updatedLabel = r.updated_date ? formatDateNl(r.updated_date) : null;

  const copy = async () => {
    try { await navigator.clipboard.writeText(citation); toast.success("Citatie gekopieerd"); }
    catch { toast.error("Kopiëren mislukt"); }
  };

  // Access label
  const access = r.access ?? (r.open_access ? "open" : "unknown");
  const accessChip = access === "open"
    ? <span className="text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Open Access</span>
    : access === "paywall"
      ? <span className="text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">Paywall</span>
      : null;

  // Kind label
  const kindChip = r.kind === "press_release"
    ? <span className="text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">Persbericht</span>
    : r.kind === "blog"
      ? <span className="text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">Officiële blog</span>
      : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.12, ease: "easeOut" }}
      className="flex gap-3 items-stretch"
    >
      <div className="flex-1 rounded-2xl border bg-card p-5 shadow-sm">
        {/* Top row: publisher icon + name + date */}
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          {favicon ? (
            <img
              src={favicon}
              alt={host || "bron"}
              className="w-7 h-7 rounded-full border bg-white object-contain shrink-0"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-muted shrink-0" />
          )}
          <span className="font-semibold text-sm">{stripStars(r.venue || host || "Bron")}</span>
          {dateLabel && <span className="text-xs text-muted-foreground">· {dateLabel}</span>}
          {updatedLabel && updatedLabel !== dateLabel && (
            <span className="text-xs text-muted-foreground">· bijgewerkt {updatedLabel}</span>
          )}
          <span className={cn(
            "text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded-full",
            r.source === "news" ? "bg-amber-100 text-amber-900" : "bg-indigo-100 text-indigo-900",
          )}>
            {r.source === "news" ? "Nieuws" : "Studie"}
          </span>
          {accessChip}
          {kindChip}
        </div>

        <h3 className="font-semibold text-lg leading-snug">{stripStars(r.title)}</h3>

        {r.authors && r.authors.length > 0 && (
          <p className="text-sm text-muted-foreground mt-1">
            {r.authors.slice(0, 4).join(", ")}{r.authors.length > 4 ? " e.a." : ""}
          </p>
        )}

        {r.source !== "news" && r.cited_by_count > 0 && (
          <p className="text-sm text-muted-foreground mt-1">{r.cited_by_count.toLocaleString()} citaties</p>
        )}

        {r.reason && <p className="text-base mt-3 leading-relaxed">{stripStars(r.reason)}</p>}
      </div>

      <div className="flex flex-col gap-2 shrink-0">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open link"
          className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-muted text-foreground hover:bg-muted/70 transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
        </a>
        <button
          onClick={copy}
          aria-label="Kopieer citatie"
          className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-muted text-foreground hover:bg-muted/70 transition-colors"
        >
          <Copy className="w-4 h-4" />
        </button>
        <button
          onClick={() => onToggleStar({ ...r, link })}
          aria-label={isStarred ? "Verwijder uit favorieten" : "Bewaar bron"}
          className={cn(
            "inline-flex items-center justify-center w-10 h-10 rounded-xl transition-colors",
            isStarred
              ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
              : "bg-muted text-foreground hover:bg-muted/70",
          )}
        >
          <Star className={cn("w-4 h-4", isStarred && "fill-amber-400")} />
        </button>
      </div>
    </motion.div>
  );
}
