import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Bookmark, Check, Loader2, Maximize2, Minimize2, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormulaText } from "@/components/FormulaText";
import { getEdgeFunctionErrorMessage } from "@/lib/edgeFunctionError";
import { reportAppError } from "@/lib/appErrorReporter";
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
  onClose,
}: {
  sessionId: string;
  userId: string;
  subject: string;
  level: string;
  item: ExamPracticeItem;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [composerLines, setComposerLines] = useState(1);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID());
  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const db = supabase as any;

  const resizeComposerTextarea = useCallback((element: HTMLTextAreaElement | null) => {
    if (!element) return;
    element.style.height = "auto";
    const computed = window.getComputedStyle(element);
    const lineHeight = Number.parseFloat(computed.lineHeight) || 24;
    const verticalPadding =
      (Number.parseFloat(computed.paddingTop) || 0) +
      (Number.parseFloat(computed.paddingBottom) || 0);
    const collapsedMaxHeight = lineHeight * 5 + verticalPadding;
    const panelHeight = panelRef.current?.clientHeight || Math.max(0, window.innerHeight - 40);
    const expandedMaxHeight = Math.max(collapsedMaxHeight, panelHeight * 0.5 - 16);
    const maxHeight = composerExpanded ? expandedMaxHeight : collapsedMaxHeight;
    const measuredHeight = element.scrollHeight;
    element.style.maxHeight = `${maxHeight}px`;
    element.style.height = `${Math.max(lineHeight + verticalPadding, Math.min(measuredHeight, maxHeight))}px`;
    element.style.overflowY = measuredHeight > maxHeight + 1 ? "auto" : "hidden";
    setComposerLines(Math.max(1, Math.ceil((measuredHeight - verticalPadding) / lineHeight)));
  }, [composerExpanded]);

  useLayoutEffect(() => {
    resizeComposerTextarea(inputRef.current);
  }, [draft, composerExpanded, composerLines, resizeComposerTextarea]);

  useEffect(() => {
    if (!composerExpanded) return;
    const remeasure = () => resizeComposerTextarea(inputRef.current);
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [composerExpanded, resizeComposerTextarea]);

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
    setComposerExpanded(false);
    setSaved(false);
    setSending(true);

    try {
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: "exam-chat",
          exam_session_id: sessionId,
          exam_item_id: item.id,
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
        },
      });
      if (error || data?.error) {
        let responseMessage = String(data?.error || "");
        const responseContext = (error as any)?.context;
        if (!responseMessage && responseContext && typeof responseContext.clone === "function") {
          try {
            const responseBody = await responseContext.clone().json();
            responseMessage = String(responseBody?.error || responseBody?.message || "");
          } catch {
            // Use the Supabase client message when the response body is not JSON.
          }
        }
        throw new Error(responseMessage || error?.message || "Grutto kon je vraag niet beantwoorden.");
      }

      if (data?.error_occurred) {
        reportAppError(data.error_message || data?.answer || "De examenuitleg is mislukt.", {
          source: "exam-ai-chat",
          errorName: "ExamCoachError",
          code: data.error_code,
        });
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
    } catch (error: any) {
      const errorMessage = await getEdgeFunctionErrorMessage(
        error,
        "Grutto kon deze examenopgave niet uitleggen. Probeer het opnieuw.",
      );
      reportAppError(errorMessage, {
        source: "exam-ai-chat",
        errorName: error instanceof Error ? error.name : "ExamCoachError",
      });
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: errorMessage,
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
    setComposerExpanded(false);
    setSaved(false);
    setConversationId(crypto.randomUUID());
    window.setTimeout(() => inputRef.current?.focus(), 100);
  };

  return (
    <motion.section
      ref={panelRef as any}
      role="dialog"
      aria-modal="false"
      aria-label={"Grutto AI over examenopgave " + item.number}
      initial={{ opacity: 0, y: 28, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.99 }}
      transition={{ type: "spring", stiffness: 340, damping: 34 }}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-white/90 bg-white text-[#1f1f1f] ring-1 ring-black/5 shadow-[0_24px_80px_rgba(15,23,42,0.12)]"
    >
      <header className="flex h-[76px] shrink-0 items-center justify-between pl-6 pr-5">
        <h2 className="text-[22px] font-semibold tracking-[-0.035em]">Grutto AI</h2>

        <div className="flex shrink-0 items-center gap-2">
          <motion.div
            layout
            transition={{ layout: { type: "spring", stiffness: 520, damping: 38, mass: 0.72 } }}
            className="flex h-11 items-center gap-0.5 rounded-full border border-[#e7e7e7] bg-muted/50 p-1 shadow-sm"
          >
            <Button
              variant="ghost"
              size="icon"
              className={"h-9 w-9 rounded-full " + (saved ? "text-emerald-700" : "text-muted-foreground hover:bg-background/80 hover:text-foreground")}
              onClick={() => void saveConversation()}
              disabled={!messages.length || saving}
              aria-label={saved ? "Gesprek bewaard" : "Gesprek bewaren"}
              title={saved ? "Gesprek bewaard" : "Gesprek bewaren"}
            >
              {saving ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : saved ? <Check className="h-[18px] w-[18px]" /> : <Bookmark className="h-[18px] w-[18px]" />}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full bg-[#dedede] text-[#333333] shadow-sm hover:bg-[#d2d2d2] hover:text-[#222222]"
              onClick={newConversation}
              disabled={sending}
              aria-label="Nieuw gesprek"
              title="Nieuw gesprek"
            >
              <Plus className="h-[18px] w-[18px]" />
            </Button>
          </motion.div>

          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e7e7e7] bg-muted/50 p-1 shadow-sm">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/80 hover:text-foreground"
              onClick={onClose}
              aria-label="Sluiten"
              title="Sluiten"
            >
              <X className="h-[22px] w-[22px]" />
            </Button>
          </div>
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-white px-5 py-7 text-[#1f1f1f]">
        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center py-10 text-center">
            <h3 className="text-xl font-semibold tracking-tight">Waar kan ik je mee helpen?</h3>
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#e7e7e7] bg-white px-3 py-1.5 shadow-sm" aria-label="AI-model: Cloudflare GLM">
              <svg viewBox="0 0 24 24" className="h-[17px] w-[17px] shrink-0" role="img" aria-label="Cloudflare">
                <path fill="#F38020" d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.161.0-.238.0112-.056 0-.105.0415-.127.0976l-.3378 1.1744c-.1475.5068-.091.9707.1543 1.3164.225.3164.605.4989 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.028.043.035.107.0214.1562-.028.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.158.8867-2.5527 1.914l-.1406.3585c-.028.071.0215.1416.0986.1416h6.5977c.077 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727"/>
              </svg>
              <span className="text-xs font-medium text-[#555555]">Cloudflare GLM</span>
            </div>
            <p className="mt-4 max-w-[320px] text-sm leading-6 text-[#777777]">
              Alleen vragen over opgave {item.number} en de bijbehorende uitwerking.
            </p>
            <div className="mt-5 grid w-full gap-2 text-left">
              {[
                "Kun je de eerste stap van de uitwerking uitleggen?",
                "Waarom wordt deze formule hier gebruikt?",
                "Hoe hangt deze tussenstap samen met het antwoordmodel?",
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void sendMessage(suggestion)}
                  disabled={sending}
                  className="rounded-2xl border border-border/70 bg-background px-4 py-3 text-sm transition hover:bg-muted/60 disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[780px] space-y-8">
            {messages.map((message) => message.role === "user" ? (
              <div key={message.id} className="flex justify-end">
                <div className="max-w-[86%] whitespace-pre-wrap rounded-[24px] bg-[#f2f2f2] px-5 py-3 text-[15px] leading-7 text-[#1f1f1f] sm:max-w-[78%]">
                  {message.content}
                </div>
              </div>
            ) : (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-2 text-[15px] leading-7 text-[#1f1f1f]"
              >
                <div className="whitespace-pre-wrap">
                  <FormulaText text={message.content} />
                </div>
                {message.sourceNote && (
                  <p className="whitespace-pre-wrap text-[12px] leading-5 text-[#777777]">
                    {message.sourceNote}
                  </p>
                )}
              </motion.div>
            ))}
          </div>
        )}

        {sending && (
          <div className="mx-auto mt-12 min-h-7 w-full max-w-[780px]" role="status" aria-live="polite" aria-atomic="true">
            <span className="grutto-ai-progress-shimmer text-[15px] leading-6 font-medium">
              De examenopgave en uitwerking analyseren
            </span>
          </div>
        )}
      </div>

      <footer className="shrink-0 bg-white px-4 pb-4 pt-2">
        <div className="mx-auto w-full max-w-[860px]">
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
            <div className="relative flex min-w-0 items-end gap-2">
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
                placeholder="Vraag Grutto AI iets over deze opgave…"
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

              <Button
                size="icon"
                className="mb-0 h-9 w-9 min-h-9 min-w-9 shrink-0 self-end rounded-full bg-[#111111] p-0 text-white hover:bg-[#303030]"
                disabled={!draft.trim() || sending}
                onClick={() => void sendMessage(draft)}
                aria-label="Versturen"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
              </Button>
            </div>
          </motion.div>
          <p className="mt-2 text-center text-[11px] text-[#777777]">
            Grutto AI kan fouten maken. Controleer belangrijke informatie.
          </p>
        </div>
      </footer>
    </motion.section>
  );
}
