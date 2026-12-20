import { useState, useEffect } from "react";
import { StudySet, Flashcard } from "@/types/study";
import {
  getStudySet,
  deleteStudySetAsOwner,
  removeFromLibrary,
  updateStudySet,
  addToLibrary,
  touchLastStudied,
} from "@/lib/studySets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, BookOpen, GraduationCap, Zap, Grid3X3, Pencil, Trash2, RotateCcw, Plus, Save, Share2, Bookmark, Loader2, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { Kaarten, Leren, Oefentoets } from "./StudyModes";
import MatchMode from "./MatchMode";
import StudySetShareDialog from "./StudySetShareDialog";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import StudySetCardsEditor from "./StudySetCardsEditor";

type ViewMode = "detail" | "flashcards" | "quiz" | "learn" | "match" | "edit" | "result";

interface SubjectOption { id: string; name: string; emoji: string; }
interface Props { setId: string; onBack: () => void; subjects?: SubjectOption[]; }

const EMOJIS = ["📚", "🧬", "🌍", "🇪🇸", "🔢", "⚛️", "🎨", "💡", "🏛️", "🌱", "🎵", "💻"];
const genId = () => Math.random().toString(36).slice(2, 9);

export default function StudySetDetail({ setId, onBack, subjects = [] }: Props) {
  const { user } = useAuth();
  const [set, setSet] = useState<StudySet | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("detail");
  const [cardIndex, setCardIndex] = useState(0);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [savingToLib, setSavingToLib] = useState(false);
  const [inLibrary, setInLibrary] = useState(false);
  const [recipientSubjectId, setRecipientSubjectId] = useState("");

  const [resultScore, setResultScore] = useState(0);
  const [resultTotal, setResultTotal] = useState(0);
  const [resultWrong, setResultWrong] = useState<Array<{ card: Flashcard; userAnswer: string }>>([]);
  const [matchTime, setMatchTime] = useState(0);
  const [matchMistakes, setMatchMistakes] = useState(0);

  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editEmoji, setEditEmoji] = useState("📚");
  const [editSubjectId, setEditSubjectId] = useState<string>("");
  const [editCards, setEditCards] = useState<Flashcard[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => { reload(); /* eslint-disable-next-line */ }, [setId, user?.id]);

  useEffect(() => {
    if (!user || !set || set.isOwner) return;

    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshLatest = async () => {
      const latest = await getStudySet(setId, user.id);
      if (!active || !latest) return;
      setSet((current) => ({ ...latest, subjectId: current?.subjectId ?? latest.subjectId }));
      setCards(latest.cards);
    };
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void refreshLatest(); }, 180);
    };

    const channel = supabase
      .channel(`live-study-set-${setId}-${user.id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_sets",
        filter: `id=eq.${setId}`,
      }, scheduleRefresh)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_cards",
        filter: `set_id=eq.${setId}`,
      }, scheduleRefresh)
      .subscribe();

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [setId, user?.id, set?.isOwner]);

  async function reload() {
    setLoading(true);
    const s = await getStudySet(setId, user?.id);
    setSet(s);
    setCards(s?.cards || []);
    setRecipientSubjectId(s?.subjectId || "");
    setLoading(false);
    // Check library membership
    if (s && user) {
      // crude: assume owner is always in library via trigger; for others, check
      if (s.isOwner) setInLibrary(true);
      else {
        const { data } = await (await import("@/integrations/supabase/client")).supabase
          .from("study_set_library").select("id").eq("user_id", user.id).eq("set_id", setId).maybeSingle();
        setInLibrary(!!data);
      }
    }
  }

  async function autoAddToLibrary() {
    if (!set || set.isOwner || inLibrary || !set.subjectId) return;
    try { await addToLibrary(setId, set.subjectId); setInLibrary(true); } catch {}
  }

  async function handleDelete() {
    if (!set) return;
    try {
      if (set.isOwner) {
        await deleteStudySetAsOwner(set.id);
        toast.success("Studieset verwijderd");
      } else {
        await removeFromLibrary(set.id);
        toast.success("Verwijderd uit bibliotheek");
      }
      onBack();
    } catch (e: any) {
      toast.error(e?.message || "Verwijderen mislukt");
    }
  }

  async function handleSaveToLibrary() {
    if (!set) return;
    if (!recipientSubjectId) {
      toast.error("Kies eerst een vak voor deze studieset.");
      return;
    }

    const wasInLibrary = inLibrary;
    setSavingToLib(true);
    try {
      // For a received set this updates only the current user's library row;
      // the original owner's study_sets.subject_id is never changed.
      await addToLibrary(set.id, recipientSubjectId);
      setSet((current) => current ? { ...current, subjectId: recipientSubjectId } : current);
      setInLibrary(true);
      toast.success(wasInLibrary ? "Vak bijgewerkt" : "Toegevoegd aan jouw studiesets");
    } catch (e: any) {
      toast.error(e?.message || "Bewaren mislukt");
    } finally { setSavingToLib(false); }
  }

  async function handleSaveEdit() {
    if (!set) return;
    const validCards = editCards.filter(c => c.term.trim() && c.definition.trim());
    if (!editTitle.trim() || validCards.length < 2) return;
    if (!editSubjectId) {
      toast.error("Kies een vak voor deze studieset.");
      return;
    }
    setSaving(true);
    try {
      await updateStudySet(set.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        emoji: editEmoji,
        subjectId: editSubjectId,
        cards: validCards.map(({ term, definition }) => ({ term, definition })),
      });
      toast.success("Opgeslagen");
      await reload();
      setViewMode("detail");
    } catch (e: any) {
      toast.error(e?.message || "Opslaan mislukt");
    } finally { setSaving(false); }
  }

  if (loading) return <div className="py-12 flex justify-center"><Loader2 className="animate-spin" /></div>;
  if (!set) return (
    <div className="text-center py-12 text-muted-foreground">
      <p>Set niet gevonden.</p>
      <Button variant="link" onClick={onBack}>Terug</Button>
    </div>
  );

  function startMode(mode: "quiz" | "learn" | "match") {
    if (!set.isOwner && (!inLibrary || !set.subjectId)) {
      toast.error("Kies eerst een vak en bewaar de gedeelde set in jouw studiesets.");
      return;
    }
    autoAddToLibrary();
    touchLastStudied(setId);
    setCardIndex(0);
    setViewMode(mode);
  }
  function startFlashcards() {
    if (!set.isOwner && (!inLibrary || !set.subjectId)) {
      toast.error("Kies eerst een vak en bewaar de gedeelde set in jouw studiesets.");
      return;
    }
    // No auto-add per spec
    setCardIndex(0);
    setViewMode("flashcards");
  }

  function handleShuffle() {
    setCards([...cards].sort(() => Math.random() - 0.5));
    setCardIndex(0);
  }

  const modes = [
    { label: "Flashcards", icon: BookOpen, onClick: startFlashcards },
    { label: "Leren", icon: GraduationCap, onClick: () => startMode("learn") },
    { label: "Oefentoets", icon: Zap, onClick: () => startMode("quiz") },
    { label: "Combineren", icon: Grid3X3, onClick: () => startMode("match") },
  ];

  // Detail view — Flashdeck layout with Grutto styling.
  if (viewMode === "detail") {
    const openEditor = () => {
      setEditTitle(set.title); setEditDescription(set.description); setEditEmoji(set.emoji);
      setEditSubjectId(set.subjectId || ""); setEditCards(set.cards); setViewMode("edit");
    };
    const exportCards = async () => {
      try {
        await navigator.clipboard.writeText(set.cards.map((card) => `${card.term}\t${card.definition}`).join("\n"));
        toast.success("Kaarten gekopieerd");
      } catch {
        toast.error("Kopiëren mislukt");
      }
    };

    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full gap-2">
          <ArrowLeft className="w-4 h-4" /> Terug
        </Button>

        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-4xl">{set.emoji}</span>
              <h1 className="text-4xl font-bold">{set.title}</h1>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs">{set.cards.length} kaarten</span>
            </div>
            {set.description && <p className="mt-2 text-muted-foreground">{set.description}</p>}
            {set.subjectId && subjects.some((subject) => subject.id === set.subjectId) && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <span>{subjects.find((subject) => subject.id === set.subjectId)?.emoji}</span>
                <span>{subjects.find((subject) => subject.id === set.subjectId)?.name}</span>
              </span>
            )}
          </div>
          {!set.isOwner && (
            <div className="w-full max-w-[260px] shrink-0 space-y-2">
              <label className="block text-xs font-semibold uppercase text-muted-foreground">Vak in jouw bibliotheek</label>
              <Select value={recipientSubjectId} onValueChange={setRecipientSubjectId}>
                <SelectTrigger className="rounded-xl border-2">
                  <SelectValue placeholder="Kies een vak" />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((subject) => (
                    <SelectItem key={subject.id} value={subject.id}>
                      <span className="mr-2">{subject.emoji}</span>{subject.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="default"
                size="sm"
                className="w-full rounded-full gap-2"
                onClick={handleSaveToLibrary}
                disabled={savingToLib || !recipientSubjectId || (inLibrary && recipientSubjectId === set.subjectId)}
              >
                <Bookmark className="w-4 h-4" />
                {savingToLib ? "Opslaan..." : inLibrary ? "Vak opslaan" : "Bewaar in studiesets"}
              </Button>
              {subjects.length === 0 && (
                <p className="text-xs text-muted-foreground">Maak eerst een vak aan voordat je deze gedeelde set bewaart.</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {modes.map(({ label, icon: Icon, onClick }) => (
            <button key={label} onClick={onClick} className="flex items-center gap-3 rounded-2xl border bg-card p-4 text-left font-semibold shadow-sm transition-all hover:-translate-y-0.5 hover:text-primary hover:shadow-md">
              <Icon className="w-5 h-5 shrink-0 text-primary" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {cards.length > 0 && <Kaarten key={`preview-${set.id}`} cards={cards} onBack={() => {}} compact />}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <h2 className="text-xl font-bold">Termen in deze set ({set.cards.length})</h2>
          <div className="flex flex-wrap gap-2">
{set.isOwner && (
              <Button variant="outline" size="sm" className="rounded-full gap-2" onClick={() => setShowShare(true)}>
                <Share2 className="w-4 h-4" /> Delen
              </Button>
            )}
            <Button variant="outline" size="sm" className="rounded-full gap-2" onClick={exportCards}>
              <Download className="w-4 h-4" /> Exporteren
            </Button>
            {set.isOwner && (
              <Button variant="outline" size="sm" className="rounded-full gap-2" onClick={openEditor}>
                <Pencil className="w-4 h-4" /> Bewerken
              </Button>
            )}
            <Button variant="outline" size="sm" className="rounded-full gap-2 text-destructive hover:text-destructive" onClick={() => setShowDeleteDialog(true)}>
              <Trash2 className="w-4 h-4" /> Verwijderen
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          {set.cards.map((card) => (
            <div key={card.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-4 rounded-xl border bg-card p-4 shadow-sm">
              <p className="border-r pr-4 text-sm font-semibold">{card.term}</p>
              <p className="text-sm text-muted-foreground">{card.definition}</p>
            </div>
          ))}
        </div>

        <StudySetShareDialog setId={set.id} setTitle={set.title} open={showShare} onClose={() => setShowShare(false)} />

        <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>"{set.title}" verwijderen?</AlertDialogTitle>
              <AlertDialogDescription>
                {set.isOwner
                  ? `Dit verwijdert de studieset en alle ${set.cards.length} kaarten permanent voor iedereen.`
                  : "Dit verwijdert de studieset alleen uit jouw bibliotheek."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="rounded-full">Annuleren</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="rounded-full bg-destructive text-destructive-foreground">Verwijderen</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // Edit view
  if (viewMode === "edit") {
    const addCard = () => setEditCards((current) => [...current, { id: genId(), term: "", definition: "" }]);
    return (
      <div className="animate-rise space-y-6">
        <Button variant="ghost" size="sm" onClick={() => setViewMode("detail")} className="rounded-full gap-2">
          <ArrowLeft className="w-4 h-4" /> Annuleren
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-3xl font-bold">Set bewerken</h2>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={addCard} className="rounded-full gap-2">
              <Plus className="w-4 h-4" /> Kaart toevoegen
            </Button>
            <Button onClick={handleSaveEdit} disabled={saving} className="rounded-full gap-2">
              <Save className="w-4 h-4" /> {saving ? "Opslaan..." : "Opslaan"}
            </Button>
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-semibold uppercase text-muted-foreground">Emoji</label>
          <div className="mb-4 flex flex-wrap gap-1">
            {EMOJIS.map(e => (
              <button key={e} type="button" onClick={() => setEditEmoji(e)} className={cn("w-9 h-9 rounded-lg flex items-center justify-center text-lg", editEmoji === e ? "bg-primary/20 ring-2 ring-primary" : "hover:bg-muted")}>
                {e}
              </button>
            ))}
          </div>
          <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Titel van je set" className="mb-3 border-2 px-4 py-3 text-lg font-semibold" />
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[1fr_240px]">
            <textarea
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="Voeg een beschrijving toe…"
              rows={2}
              className="w-full rounded-md border-2 bg-card px-4 py-3 text-sm outline-none focus:border-primary"
            />
            {subjects.length > 0 && (
              <Select value={editSubjectId} onValueChange={setEditSubjectId}>
                <SelectTrigger className="h-full min-h-10 rounded-xl border-2"><SelectValue placeholder="Kies een vak" /></SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}><span className="mr-2">{s.emoji}</span>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <StudySetCardsEditor cards={editCards} onChange={setEditCards} />

        <div className="flex justify-end">
          <Button onClick={handleSaveEdit} disabled={saving} className="rounded-full gap-2">
            <Save className="w-4 h-4" /> {saving ? "Opslaan..." : "Opslaan"}
          </Button>
        </div>
      </div>
    );
  }

  // Result view
  if (viewMode === "result") {
    const pct = resultTotal > 0 ? Math.round((resultScore / resultTotal) * 100) : 0;
    return (
      <div className="max-w-md mx-auto text-center space-y-6 py-8">
        <Button variant="ghost" size="sm" onClick={() => setViewMode("detail")} className="rounded-full gap-2">
          <ArrowLeft className="w-4 h-4" /> Terug naar set
        </Button>
        {matchTime > 0 ? (
          <><div className="text-5xl font-bold text-primary">{matchTime}s</div><p className="text-lg text-muted-foreground">{matchMistakes} fouten</p></>
        ) : (
          <><div className="text-5xl font-bold text-primary">{pct}%</div><p className="text-lg text-muted-foreground">{resultScore}/{resultTotal} goed</p></>
        )}
        <div className="flex gap-2 justify-center">
          <Button onClick={() => setViewMode("detail")} variant="outline" className="rounded-full">Terug</Button>
          <Button onClick={() => { setCardIndex(0); setViewMode("match"); }} className="rounded-full gap-2">
            <RotateCcw className="w-4 h-4" /> Opnieuw
          </Button>
        </div>
        {resultWrong.length > 0 && (
          <div className="text-left space-y-2 mt-6">
            <h3 className="font-semibold text-sm text-muted-foreground">Fout beantwoord:</h3>
            {resultWrong.map(({ card, userAnswer }, i) => (
              <div key={i} className="p-3 bg-destructive/5 rounded-xl border border-destructive/20">
                <p className="font-medium text-sm">{card.term}</p>
                <p className="text-xs text-destructive">Jouw antwoord: {userAnswer}</p>
                <p className="text-xs text-emerald-600">Correct: {card.definition}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Study modes: white top bar with back button + title (no emoji)
  const exitMode = () => setViewMode("detail");
  return (
    <div>
      <div className="sticky top-0 z-30 -mx-8 -mt-8 mb-8 flex items-center gap-3 border-b bg-card px-8 py-3" data-study-title-bar>
        <Button variant="ghost" size="icon" onClick={exitMode} className="rounded-full" aria-label="Terug">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h2 className="truncate text-lg font-semibold">{set.title}</h2>
      </div>
      <div className="mx-auto max-w-4xl">
        {cards.length < 2 ? <p className="text-muted-foreground">Voeg minstens 2 kaarten toe om te oefenen.</p>
          : viewMode === "flashcards" ? <Kaarten key={setId} cards={cards} onBack={exitMode} />
          : viewMode === "learn" ? <Leren key={setId} cards={cards} onBack={exitMode} />
          : viewMode === "quiz" ? <Oefentoets key={setId} cards={cards} />
          : viewMode === "match" ? <MatchMode cards={cards} onFinish={(time, mis) => { setMatchTime(time); setMatchMistakes(mis); setResultScore(0); setResultTotal(0); setViewMode("result"); }} />
          : null}
      </div>
    </div>
  );
}
