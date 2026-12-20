import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { filterVisibleStudySubjects, getCurrentMagisterCourses } from "@/lib/magister";
import { createStudySet } from "@/lib/studySets";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface SubjectOption { id: string; name: string; emoji: string; }
interface Snapshot {
  title: string;
  description: string;
  emoji: string;
  color?: string;
  cards: Array<{ term: string; definition: string }>;
}

export default function StudySetCopyView() {
  const { shareId } = useParams<{ shareId: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!user || !shareId) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      try {
        const [shareResult, subjectResult, currentMagisterCourses] = await Promise.all([
          supabase
            .from("study_set_shares")
            .select("shared_with_user_id, share_mode, snapshot")
            .eq("id", shareId)
            .eq("shared_with_user_id", user.id)
            .eq("share_mode", "copy")
            .maybeSingle(),
          supabase.from("subjects").select("*").eq("user_id", user.id).order("sort_order"),
          getCurrentMagisterCourses(user.id),
        ]);
        if (shareResult.error) throw shareResult.error;
        if (!shareResult.data?.snapshot) {
          throw new Error("Deze kopie-uitnodiging is niet gevonden of is niet meer beschikbaar.");
        }
        const raw = shareResult.data.snapshot as any;
        const safeCards = Array.isArray(raw.cards)
          ? raw.cards.map((card: any) => ({
              term: String(card.term || "").trim(),
              definition: String(card.definition || "").trim(),
            })).filter((card: any) => card.term && card.definition)
          : [];
        if (!raw.title || safeCards.length < 2) {
          throw new Error("De gedeelde momentopname bevat geen geldige studieset.");
        }
        if (subjectResult.error) throw subjectResult.error;
        if (!active) return;

        setSnapshot({
          title: String(raw.title),
          description: String(raw.description || ""),
          emoji: String(raw.emoji || "📚"),
          color: String(raw.color || "indigo"),
          cards: safeCards,
        });
        const visibleSubjects = filterVisibleStudySubjects(subjectResult.data || [], currentMagisterCourses);
        setSubjects(visibleSubjects);
        setSubjectId(visibleSubjects.length === 1 ? visibleSubjects[0].id : "");
        setLoadError("");
      } catch (error: any) {
        if (active) setLoadError(error?.message || "Deze kopie kon niet worden geladen.");
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [shareId, user?.id]);

  const saveCopy = async () => {
    if (!snapshot || !subjectId) {
      toast.error("Kies eerst een vak voor deze kopie.");
      return;
    }
    setSaving(true);
    try {
      const newSetId = await createStudySet({
        title: snapshot.title,
        description: snapshot.description,
        emoji: snapshot.emoji,
        subjectId,
        cards: snapshot.cards,
      });
      toast.success("Onafhankelijke kopie toegevoegd aan jouw studiesets");
      navigate(`/studieset/${newSetId}`, { replace: true });
    } catch (error: any) {
      toast.error(error?.message || "Kopie opslaan mislukt");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || loading) {
    return <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }
  if (!user) {
    navigate("/auth");
    return null;
  }
  if (loadError || !snapshot) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-12 text-center">
        <p className="text-muted-foreground">{loadError || "Kopie niet gevonden."}</p>
        <Button variant="outline" className="rounded-full" onClick={() => navigate("/studiesets")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Terug naar flashcards
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-6">
      <Button variant="ghost" size="sm" onClick={() => navigate("/studiesets")} className="rounded-full gap-2">
        <ArrowLeft className="h-4 w-4" /> Terug
      </Button>
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="text-4xl">{snapshot.emoji}</span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Eenmalige kopie</p>
            <h1 className="truncate text-2xl font-bold">{snapshot.title}</h1>
          </div>
        </div>
        {snapshot.description && <p className="mt-3 text-sm text-muted-foreground">{snapshot.description}</p>}
        <p className="mt-3 text-sm text-muted-foreground">
          Dit is een vaste momentopname. Na toevoegen wordt het jouw eigen studieset. Aanpassingen blijven alleen in jouw kopie.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase text-muted-foreground">Vak voor jouw kopie</label>
            <Select value={subjectId} onValueChange={setSubjectId}>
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
            {subjects.length === 0 && <p className="text-xs text-muted-foreground">Maak eerst een vak aan.</p>}
          </div>
          <Button onClick={saveCopy} disabled={saving || !subjectId} className="rounded-full gap-2">
            <Copy className="h-4 w-4" /> {saving ? "Kopie toevoegen..." : "Kopie toevoegen"}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Voorbeeld van de gedeelde kaarten ({snapshot.cards.length})</h2>
        {snapshot.cards.slice(0, 8).map((card, index) => (
          <div key={index} className="grid grid-cols-2 gap-4 rounded-xl border bg-card p-4">
            <p className="text-sm font-semibold">{card.term}</p>
            <p className="text-sm text-muted-foreground">{card.definition}</p>
          </div>
        ))}
        {snapshot.cards.length > 8 && (
          <p className="text-xs text-muted-foreground">En nog {snapshot.cards.length - 8} kaarten...</p>
        )}
      </div>
    </div>
  );
}
