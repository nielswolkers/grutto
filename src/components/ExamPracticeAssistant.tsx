import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, Check, Loader2, Plus, Send, ShieldCheck, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sourceNote?: string;
};

type ExamPracticeItem = {
  id: string;
  number: string;
  title: string;
  domain?: string;
};

export function ExamPracticeAssistant({
  sessionId,
  userId,
  subject,
  level,
  item,
  answer,
  onClose,
}: {
  sessionId: string;
  userId: string;
  subject: string;
  level: string;
  item: ExamPracticeItem;
  answer: string;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID());
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const db = supabase as any;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    const timeout = window.setTimeout(() => inputRef.current?.focus(), 180);
    return () => window.clearTimeout(timeout);
  }, []);

  const sendMessage = async (value: string) => {
    const prompt = value.trim();
    if (!prompt || sending) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { id: crypto.randomUUID(), role: "user", content: prompt },
    ];
    setMessages(nextMessages);
    setDraft("");
    setSaved(false);
    setSending(true);

    try {
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: "exam-chat",
          exam_session_id: sessionId,
          exam_item_id: item.id,
          student_answer: answer.trim(),
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
        },
      });
      if (error || data?.error) {
        throw new Error(data?.error || error?.message || "Grutto kon je vraag niet beantwoorden.");
      }

      const response = String(data?.answer || "").trim();
      if (!response) throw new Error("Grutto gaf geen uitleg terug.");
      const sourceNote = String(data?.source_note || "").trim();
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: response,
          sourceNote: sourceNote || undefined,
        },
      ]);
      if (data?.difficulty_logged) {
        // The server stores only the specific learning gap, never the full chat transcript.
      }
    } catch (error: any) {
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: error?.message || "Er ging iets mis. Probeer het opnieuw.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const saveConversation = async () => {
    if (!messages.length || saving) return;
    setSaving(true);
    try {
      const { error } = await db.from("exam_ai_saved_conversations").upsert({
        id: conversationId,
        user_id: userId,
        exam_session_id: sessionId,
        exam_item_id: item.id,
        question_number: item.number,
        subject,
        level,
        title: (messages.find((message) => message.role === "user")?.content || "Vraag over opgave " + item.number).slice(0, 180),
        messages: messages.map(({ role, content, sourceNote }) => ({
          role,
          content,
          ...(sourceNote ? { source_note: sourceNote } : {}),
        })),
        saved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" });

      if (error) throw error;
      setSaved(true);
      toast.success("Dit gesprek over de examenopgave is bewaard.");
    } catch (error: any) {
      toast.error(error?.message || "Het gesprek kon niet worden bewaard.");
    } finally {
      setSaving(false);
    }
  };

  const newConversation = () => {
    if (sending) return;
    setMessages([]);
    setDraft("");
    setSaved(false);
    setConversationId(crypto.randomUUID());
    window.setTimeout(() => inputRef.current?.focus(), 100);
  };

  return (
    <motion.section
      role="region"
      aria-label={"Grutto AI over examenopgave " + item.number}
      initial={{ opacity: 0, y: 28, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.99 }}
      transition={{ type: "spring", stiffness: 340, damping: 34 }}
      className="flex h-full min-h-[480px] min-w-0 flex-col overflow-hidden rounded-2xl bg-white text-[#1f1f1f]"
    >
      <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-[#ededed] px-4">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold tracking-tight">Grutto AI</h2>
          <p className="truncate text-[11px] text-[#777]">
            Opgave {item.number} · {subject} · {level}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-11 items-center gap-0.5 rounded-full border border-[#e7e7e7] bg-[#f7f7f7] p-1 shadow-sm">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={"h-9 w-9 rounded-full " + (saved ? "text-emerald-700" : "text-[#555]")}
              onClick={() => void saveConversation()}
              disabled={!messages.length || saving}
              aria-label="Gesprek bewaren"
              title={saved ? "Gesprek bewaard" : "Gesprek bewaren"}
            >
              {saving ? <Loader2 className="h-[17px] w-[17px] animate-spin" /> : saved ? <Check className="h-[17px] w-[17px]" /> : <Bookmark className="h-[17px] w-[17px]" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full text-[#555] hover:bg-white"
              onClick={newConversation}
              disabled={sending}
              aria-label="Nieuw gesprek"
              title="Nieuw gesprek"
            >
              <Plus className="h-[18px] w-[18px]" />
            </Button>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e7e7e7] bg-[#f7f7f7] p-1 shadow-sm">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full text-[#555] hover:bg-white"
              onClick={onClose}
              aria-label="Sluiten"
              title="Sluiten"
            >
              <X className="h-[21px] w-[21px]" />
            </Button>
          </div>
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-white px-4 py-5">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center py-10 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e8eee8] bg-[#f6faf6]">
              <ShieldCheck className="h-6 w-6 text-[#32744a]" />
            </div>
            <h3 className="text-base font-semibold">Vraag over opgave {item.number}</h3>
            <p className="mt-2 text-sm leading-6 text-[#707070]">
              Stel een vraag over deze opgave of de bijbehorende uitwerking. Deze chat gebruikt geen andere Grutto-gegevens of gesprekken.
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={message.role === "user" ? "flex justify-end" : "flex justify-start"}
              >
                <div className="max-w-[94%] min-w-0">
                  <div className={message.role === "user"
                    ? "whitespace-pre-wrap rounded-3xl rounded-br-md bg-[#f0f0f0] px-4 py-3 text-sm leading-6"
                    : "whitespace-pre-wrap px-1 py-2 text-sm leading-6 text-[#242424]"}>
                    {message.content}
                  </div>
                  {message.sourceNote && (
                    <p className="mt-2 whitespace-pre-wrap px-1 text-[11px] leading-5 text-[#777]">{message.sourceNote}</p>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
        {sending && (
          <div className="flex items-center gap-2 text-xs text-[#777]">
            <Loader2 className="h-4 w-4 animate-spin" />
            De examenopgave en uitwerking analyseren…
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-[#ededed] bg-white p-3">
        <div className="rounded-3xl border border-[#e5e5e5] bg-white p-2 shadow-sm focus-within:ring-2 focus-within:ring-[#e5eee7]">
          <Textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendMessage(draft);
              }
            }}
            placeholder="Vraag over deze examenopgave…"
            rows={2}
            disabled={sending}
            className="max-h-32 min-h-[48px] resize-none border-0 bg-transparent px-3 py-2 text-sm shadow-none focus-visible:ring-0"
          />
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[10px] text-[#888]">Alleen opgave {item.number} en uitwerking</span>
            <Button
              type="button"
              size="icon"
              className="h-9 w-9 rounded-full bg-[#1f1f1f] text-white hover:bg-[#333]"
              onClick={() => void sendMessage(draft)}
              disabled={!draft.trim() || sending}
              aria-label="Versturen"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </footer>
    </motion.section>
  );
}
