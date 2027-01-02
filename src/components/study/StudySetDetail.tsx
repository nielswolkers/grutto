import { useState, useEffect } from "react";
import { StudySet, Flashcard } from "@/types/study";
import {
  getStudySet,
  deleteStudySetAsOwner,
  removeFromLibrary,
  updateStudySet,
  touchLastStudied,
  savePublicStudySetCopy,
} from "@/lib/studySets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, BookOpen, GraduationCap, Zap, Grid3X3, Pencil, Trash2, RotateCcw, Plus, Save, Share2, Loader2, Star } from "lucide-react";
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
import StudySetLiveParticipants from "./StudySetLiveParticipants";
import StudyTextbookFields from "./StudyTextbookFields";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

type ViewMode = "detail" | "flashcards" | "quiz" | "learn" | "match" | "edit" | "result";

interface Props { setId: string; onBack: () => void; onOpenSet?: (id: string) => void; defaultSubjectId?: string | null; }

const EMOJIS = ["📚", "🧬", "🌍", "🇪🇸", "🔢", "⚛️", "🎨", "💡", "🏛️", "🌱", "🎵", "💻"];
const genId = () => Math.random().toString(36).slice(2, 9);

export default function StudySetDetail({ setId, onBack, onOpenSet, defaultSubjectId }: Props) {
  const { user } = useAuth();
  const [set, setSet] = useState<StudySet | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("detail");
  const [cardIndex, setCardIndex] = useState(0);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showShare, setShowShare] = useState(false);

  const [resultScore, setResultScore] = useState(0);
  const [resultTotal, setResultTotal] = useState(0);
  const [resultWrong, setResultWrong] = useState<Array<{ card: Flashcard; userAnswer: string }>>([]);
  const [matchTime, setMatchTime] = useState(0);
  const [matchMistakes, setMatchMistakes] = useState(0);

  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editEmoji, setEditEmoji] = useState("📚");
  const [editSubjectId, setEditSubjectId] = useState("");
  const [editIsPublic, setEditIsPublic] = useState(false);
  const [editMethodId, setEditMethodId] = useState<string | null>(null);
  const [editTextbookId, setEditTextbookId] = useState<string | null>(null);
  const [availableSubjects, setAvailableSubjects] = useState<Array<{ id: string; name: string; emoji: string }>>([]);
  const [editCards, setEditCards] = useState<Flashcard[]>([]);
  const [saving, setSaving] = useState(false);
  const [savingCopy, setSavingCopy] = useState(false);

  // Resolve permissions from the authoritative owner id, with isOwner as a
  // compatibility fallback for sets produced by older data paths.
  const ownsSet = !!set && (
    set.isOwner === true || (!!user?.id && set.ownerId === user.id)
  );
  const canEditSet = ownsSet || set?.canEdit === true;
  const canRemoveSet = ownsSet || set?.isInLibrary === true;

  useEffect(() => { reload(); /* eslint-disable-next-line */ }, [setId, user?.id]);

  useEffect(() => {
    if (viewMode !== "edit" || !user?.id) return;
    let active = true;

    const loadSubjects = async () => {
      const { data, error } = await supabase
        .from("subjects")
        .select("id, name, emoji")
        .eq("user_id", user.id)
        .order("sort_order");
      if (error) {
        console.error("Could not load subjects for study-set editor:", error);
        return;
      }
      if (active) setAvailableSubjects(data || []);
    };

    void loadSubjects();
    const handleSubjectsUpdated = () => { void loadSubjects(); };
    window.addEventListener("subjects-updated", handleSubjectsUpdated);
    return () => {
      active = false;
      window.removeEventListener("subjects-updated", handleSubjectsUpdated);
    };
  }, [viewMode, user?.id]);

  useEffect(() => {
    const hidden = ["flashcards", "quiz", "learn", "match", "result"].includes(viewMode);
    window.dispatchEvent(new CustomEvent("grutto-ai-visibility", {
      detail: { source: "flashcards", hidden },
    }));
  }, [viewMode]);

  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("grutto-ai-visibility", {
      detail: { source: "flashcards", hidden: false },
    }));
  }, []);

  useEffect(() => {
    if (!user || !set) return;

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

    const refreshFromShareEvent = () => scheduleRefresh();
    window.addEventListener("study-set-shares-updated", refreshFromShareEvent);
    window.addEventListener("study-set-group-shared", refreshFromShareEvent);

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
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_set_shares",
        filter: `set_id=eq.${setId}`,
      }, scheduleRefresh)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_set_group_shares",
        filter: `set_id=eq.${setId}`,
      }, scheduleRefresh)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_set_group_share_members",
      }, scheduleRefresh)
      .subscribe();

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      window.removeEventListener("study-set-shares-updated", refreshFromShareEvent);
      window.removeEventListener("study-set-group-shared", refreshFromShareEvent);
      void supabase.removeChannel(channel);
    };
  }, [setId, user?.id, set?.isOwner]);

  async function reload() {
    setLoading(true);
    const s = await getStudySet(setId, user?.id);
    setSet(s);
    setCards(s?.cards || []);
    setLoading(false);
  }

  async function handleDelete() {
    if (!set) return;
    try {
      if (ownsSet) {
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

  async function handleSavePublicCopy() {
    if (!set || savingCopy) return;
    setSavingCopy(true);
    try {
      const copyId = set.savedCopyId || await savePublicStudySetCopy(set.id, defaultSubjectId);
      toast.success(set.savedCopyId ? "Je bewaarde kopie wordt geopend." : "Opgeslagen als eigen kopie.");
      if (onOpenSet) onOpenSet(copyId);
      else await reload();
    } catch (e: any) {
      toast.error(e?.message || "Bewaren van de studieset is mislukt.");
    } finally {
      setSavingCopy(false);
    }
  }

  async function handleSaveEdit() {
    if (!set) return;
    const validCards = editCards.filter(c => c.term.trim() && c.definition.trim());
    if (!editTitle.trim() || validCards.length < 2) return;
    setSaving(true);
    try {
      await updateStudySet(set.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        emoji: editEmoji,
        ...(editSubjectId !== (set.subjectId || "") ? { subjectId: editSubjectId } : {}),
        isPublic: editIsPublic,
        methodId: editMethodId,
        textbookId: editTextbookId,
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
    if (!ownsSet && !set.isPublic && !set.subjectId) {
      toast.error("Deze gedeelde studieset wordt nog aan een vak gekoppeld.");
      return;
    }
    touchLastStudied(setId);
    setCardIndex(0);
    setViewMode(mode);
  }
  function startFlashcards() {
    if (!ownsSet && !set.isPublic && !set.subjectId) {
      toast.error("Deze gedeelde studieset wordt nog aan een vak gekoppeld.");
      return;
    }
    // Shared Live sets are already in the recipient's library.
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
      setEditSubjectId(set.subjectId || "");
      setEditIsPublic(!!set.isPublic);
      setEditMethodId(set.methodId || null);
      setEditTextbookId(set.textbookId || null);
      setEditCards(set.cards); setViewMode("edit");
    };


    return (
      <div className="w-full space-y-8">
        <div className="flex w-full min-w-0 items-center gap-3">
          <div className="inline-flex min-h-[46px] shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={onBack}
              className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
              title="Terug"
              aria-label="Terug"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 text-2xl">{set.emoji}</span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate whitespace-nowrap text-xl font-semibold" title={set.title}>{set.title}</h1>
              {(set.methodName || set.textbookLabel) && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {set.methodName && <span>{set.methodName}</span>}
                  {set.textbookLabel && <span>· {set.textbookLabel}</span>}
                </div>
              )}
            </div>
          </div>

          {set.isPublic && !ownsSet ? (
            <div className="mr-24 inline-flex min-h-[46px] flex-shrink-0 items-center gap-1 overflow-visible rounded-full border bg-muted p-1">
              <Button
                type="button"
                variant="ghost"
                className="h-9 shrink-0 gap-2 rounded-full px-3 text-sm font-semibold text-foreground hover:bg-background/70 hover:text-primary"
                onClick={() => void handleSavePublicCopy()}
                disabled={savingCopy}
                title={set.savedCopyId ? "Open je bewaarde kopie" : "Bewaar een eigen kopie"}
                aria-label={set.savedCopyId ? "Open je bewaarde kopie" : "Bewaar studieset"}
              >
                <Star className={cn("h-4 w-4", set.savedCopyId && "fill-current text-primary")} />
                {savingCopy ? "Bewaren..." : set.savedCopyId ? "Bewaard" : "Bewaar"}
              </Button>
            </div>
          ) : (
            <div className="mr-24 inline-flex min-h-[46px] flex-shrink-0 items-center gap-1 overflow-visible rounded-full border bg-muted p-1">
              <StudySetLiveParticipants
                participants={set.liveParticipants || []}
                size="detail"
                canManage={ownsSet}
                onPermissionRevoked={async (userId) => {
                  const { error } = await supabase.rpc("revoke_study_set_live_edit", {
                    p_set_id: set.id,
                    p_user_id: userId,
                  });
                  if (error) throw error;
                  await reload();
                }}
              />
              {!!set.liveParticipants?.length && <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />}
              {ownsSet && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
                  onClick={() => setShowShare(true)}
                  title="Studieset delen"
                  aria-label="Studieset delen"
                >
                  <Share2 className="h-4 w-4" />
                </Button>
              )}
              {canEditSet && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
                  onClick={openEditor}
                  title="Studieset bewerken"
                  aria-label="Studieset bewerken"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
              {canRemoveSet && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setShowDeleteDialog(true)}
                  title={ownsSet ? "Studieset verwijderen" : "Uit bibliotheek verwijderen"}
                  aria-label={ownsSet ? "Studieset verwijderen" : "Uit bibliotheek verwijderen"}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-6xl space-y-8">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {modes.map(({ label, icon: Icon, onClick }) => (
              <button key={label} onClick={onClick} className="flex items-center gap-3 rounded-2xl border bg-card p-4 text-left font-semibold shadow-sm transition-all hover:-translate-y-0.5 hover:text-primary hover:shadow-md">
                <Icon className="w-5 h-5 shrink-0 text-primary" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {cards.length > 0 && <Kaarten key={`preview-${set.id}`} cards={cards} onBack={() => {}} compact />}

          <div className="pt-6">
            <h2 className="text-xl font-bold">Termen in deze set ({set.cards.length})</h2>
          </div>

          <div className="space-y-3">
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
                <AlertDialogTitle>{ownsSet ? `"${set.title}" definitief verwijderen?` : `"${set.title}" uit je bibliotheek verwijderen?`}</AlertDialogTitle>
                <AlertDialogDescription>
                  {ownsSet
                    ? `Dit verwijdert de studieset en alle ${set.cards.length} kaarten permanent voor iedereen.`
                    : "Dit verwijdert de studieset alleen uit jouw bibliotheek."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="rounded-full">Annuleren</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} className="rounded-full bg-destructive text-destructive-foreground">{ownsSet ? "Set verwijderen" : "Uit bibliotheek verwijderen"}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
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
          <div className="mb-4 grid grid-cols-1 items-end gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
            <div className="min-w-0">
              <label className="mb-2 block text-xs font-semibold uppercase text-muted-foreground">Emoji</label>
              <div className="flex flex-wrap gap-1">
                {EMOJIS.map(e => (
                  <button key={e} type="button" onClick={() => setEditEmoji(e)} className={cn("w-9 h-9 rounded-lg flex items-center justify-center text-lg", editEmoji === e ? "bg-primary/20 ring-2 ring-primary" : "hover:bg-muted")}>
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <label className="mb-2 block text-xs font-semibold uppercase text-muted-foreground">Vak</label>
              <Select value={editSubjectId} onValueChange={setEditSubjectId}>
                <SelectTrigger className="h-10 rounded-xl border-2"><SelectValue placeholder="Kies een vak" /></SelectTrigger>
                <SelectContent>
                  {availableSubjects.length === 0 ? (
                    <SelectItem value="__none" disabled>Geen vakken beschikbaar</SelectItem>
                  ) : availableSubjects.map(subject => (
                    <SelectItem key={subject.id} value={subject.id}>
                      <span className="mr-2">{subject.emoji || "📚"}</span>{subject.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Titel van je set" className="mb-3 border-2 px-4 py-3 text-lg font-semibold" />
          <textarea
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            placeholder="Voeg een beschrijving toe…"
            rows={2}
            className="w-full rounded-md border-2 bg-card px-4 py-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <StudyTextbookFields subjectId={editSubjectId || null} methodId={editMethodId} textbookId={editTextbookId} onChange={(nextMethodId, nextTextbookId) => {
          setEditMethodId(nextMethodId);
          setEditTextbookId(nextTextbookId);
        }} />

        {ownsSet && (
          <div className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-4">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="edit-study-set-public" className="cursor-pointer font-semibold">Openbare studieset</Label>
              <p className="text-xs text-muted-foreground">Andere Grutto-gebruikers kunnen deze set vinden en gebruiken.</p>
            </div>
            <Switch id="edit-study-set-public" checked={editIsPublic} onCheckedChange={setEditIsPublic} />
          </div>
        )}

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
