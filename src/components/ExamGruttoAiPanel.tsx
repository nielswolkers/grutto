import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, BookOpen, GraduationCap, Loader2, Sparkles, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type ChatMessage = { id: string; role: "user" | "assistant"; content: string };

export function ExamGruttoAiPanel({
  open,
  onClose,
  level,
  selectedSubject,
  selectedTopic,
  selectedTopicSection,
  subjects,
  progress,
  goals,
  onGoalsChanged,
}: {
  open: boolean;
  onClose: () => void;
  level: string;
  selectedSubject: string;
  selectedTopic: string;
  selectedTopicSection: string;
  subjects: string[];
  progress: Array<{ subject: string; domain_title?: string; earned_points: number; total_points: number; attempts: number }>;
  goals: Array<{ subject: string; topic: string; target_percentage?: number; target_date?: string | null; notes?: string | null }>;
  onGoalsChanged: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 150);
  }, [open]);

  async function sendMessage(text: string) {
    const prompt = text.trim();
    if (!prompt || sending) return;
    const history = [...messages, { id: crypto.randomUUID(), role: "user" as const, content: prompt }];
    setMessages(history);
    setDraft("");
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("scholar-chat", {
        body: {
          messages: history.map(({ role, content }) => ({ role, content })),
          exam_context: {
            purpose: "examentraining",
            level,
            subjects,
            selected_subject: selectedSubject,
            selected_topic: selectedTopic,
            selected_topic_section: selectedTopicSection,
            progress: progress.slice(0, 60),
            exam_goals: goals.slice(0, 80),
          },
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Grutto AI kon niet antwoorden.");
      const answer = String(data?.intro || data?.comparison || "").trim();
      if (!answer) throw new Error("Grutto AI gaf geen antwoord terug.");
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content: answer }]);
      onGoalsChanged();
    } catch (error: any) {
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: error?.message || "Er ging iets mis. Probeer het opnieuw.",
      }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button
            type="button"
            aria-label="Sluit Grutto AI"
            className="fixed inset-0 z-[70] cursor-default bg-black/25 backdrop-blur-[1px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Grutto AI"
            className="fixed inset-y-0 right-0 z-[71] flex w-full max-w-[460px] flex-col border-l bg-background shadow-2xl"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 340, damping: 34 }}
          >
            <header className="flex h-[72px] shrink-0 items-center justify-between border-b px-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-border">
                  <Sparkles className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h2 className="font-semibold">Grutto AI</h2>
                  <p className="text-xs text-muted-foreground">Jouw persoonlijke examencoach</p>
                </div>
              </div>
              <Button variant="ghost" size="icon" className="rounded-full" onClick={onClose} aria-label="Sluiten">
                <X className="h-5 w-5" />
              </Button>
            </header>

            <div ref={scrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {messages.length === 0 ? (
                <div className="mx-auto mt-8 max-w-sm text-center">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <GraduationCap className="h-7 w-7" />
                  </div>
                  <h3 className="text-lg font-semibold">Waar gaan we aan werken?</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Oefen met bestaande examenopgaven, stel vragen over de uitleg en leg vast welke examenstof je moet beheersen. Grutto AI kan je examendoelen bewaren.
                  </p>
                  <div className="mt-6 grid gap-2 text-left">
                    {[
                      "Help me mijn zwakste thema te oefenen met bestaande examenopgaven.",
                      "Help me mijn examenstof en beheersingsdoelen vast te leggen.",
                      "Help me een oefenplanning voor de komende twee weken te maken.",
                    ].map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => void sendMessage(suggestion)} className="rounded-2xl border px-4 py-3 text-left text-sm transition hover:bg-muted/60">
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((message) => (
                  <div key={message.id} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
                    {message.role === "assistant" && (
                      <div className="mr-2 mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}
                    <div className={message.role === "user"
                      ? "max-w-[85%] rounded-3xl rounded-br-md bg-muted px-4 py-3 text-sm leading-6"
                      : "max-w-[88%] whitespace-pre-wrap px-1 py-2 text-sm leading-6"}>
                      {message.content}
                    </div>
                  </div>
                ))
              )}
              {sending && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Grutto AI denkt na…
                </div>
              )}
            </div>

            <footer className="shrink-0 border-t p-4">
              <div className="rounded-3xl border bg-background p-2 shadow-sm focus-within:ring-2 focus-within:ring-primary/15">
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
                  placeholder="Vraag Grutto AI over je examenstof…"
                  rows={2}
                  className="max-h-36 min-h-[54px] resize-none border-0 bg-transparent px-3 py-2 shadow-none focus-visible:ring-0"
                  disabled={sending}
                />
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <BookOpen className="h-3 w-3" /> {level || "Examen"}{selectedSubject ? " · " + selectedSubject : ""}
                  </span>
                  <Button size="icon" className="h-9 w-9 rounded-full" disabled={!draft.trim() || sending} onClick={() => void sendMessage(draft)} aria-label="Versturen">
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-center text-[10px] text-muted-foreground">Controleer belangrijke antwoorden altijd met de officiële examenstof.</p>
            </footer>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
