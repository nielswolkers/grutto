import { useState } from "react";
import { Flashcard } from "@/types/study";
import { createStudySet } from "@/lib/studySets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Save, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import StudySetCardsEditor from "./StudySetCardsEditor";
import StudyTextbookFields from "./StudyTextbookFields";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

const EMOJIS = ["📚", "🧬", "🌍", "🇪🇸", "🔢", "⚛️", "🎨", "💡", "🏛️", "🌱", "🎵", "💻"];
const genId = () => Math.random().toString(36).slice(2, 9);

interface SubjectOption { id: string; name: string; emoji: string; }
interface Props {
  onBack: () => void;
  onCreated: (id: string) => void;
  subjects: SubjectOption[];
  defaultSubjectId?: string | null;
}

export default function CreateStudySet({ onBack, onCreated, subjects, defaultSubjectId }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [emoji, setEmoji] = useState("📚");
  const [subjectId, setSubjectId] = useState<string>(defaultSubjectId || "");
  const [isPublic, setIsPublic] = useState(false);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [textbookId, setTextbookId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cards, setCards] = useState<Flashcard[]>([
    { id: genId(), term: "", definition: "" },
    { id: genId(), term: "", definition: "" },
    { id: genId(), term: "", definition: "" },
  ]);

  const addCard = () => setCards((current) => [...current, { id: genId(), term: "", definition: "" }]);

  async function handleSave() {
    if (!title.trim()) { toast.error("Voeg een titel toe"); return; }
    if (!subjectId) { toast.error("Kies een vak"); return; }
    const validCards = cards.filter(c => c.term.trim() && c.definition.trim());
    if (validCards.length < 2) { toast.error("Voeg minstens 2 kaarten toe"); return; }
    setSaving(true);
    try {
      const id = await createStudySet({
        title: title.trim(), description: description.trim(), emoji, subjectId, isPublic, methodId, textbookId,
        cards: validCards.map(({ term, definition }) => ({ term, definition })),
      });
      toast.success("Studieset aangemaakt!");
      onCreated(id);
    } catch (e: any) {
      toast.error(e?.message || "Aanmaken mislukt");
    } finally { setSaving(false); }
  }

  return (
    <div className="animate-rise space-y-6">
      <Button variant="ghost" size="sm" onClick={onBack} className="rounded-full gap-2">
        <ArrowLeft className="w-4 h-4" /> Terug
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl font-bold">Nieuwe studieset</h2>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={addCard} className="rounded-full gap-2">
            <Plus className="h-4 w-4" /> Kaart toevoegen
          </Button>
          <Button onClick={handleSave} disabled={saving} className="rounded-full gap-2">
            <Save className="h-4 w-4" /> {saving ? "Aanmaken..." : "Set aanmaken"}
          </Button>
        </div>
      </div>

      <div>
        <div className="mb-4 grid grid-cols-1 items-end gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="min-w-0">
            <label className="mb-2 block text-xs font-semibold uppercase text-muted-foreground">Emoji</label>
            <div className="flex flex-wrap gap-1">
              {EMOJIS.map(e => (
                <button key={e} type="button" onClick={() => setEmoji(e)} className={cn("w-9 h-9 rounded-lg flex items-center justify-center text-lg", emoji === e ? "bg-primary/20 ring-2 ring-primary" : "hover:bg-muted")}>
                  {e}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <label className="mb-2 block text-xs font-semibold uppercase text-muted-foreground">Vak</label>
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger className="h-10 rounded-xl border-2"><SelectValue placeholder="Kies een vak" /></SelectTrigger>
              <SelectContent>
                {subjects.length === 0 ? (
                  <SelectItem value="__none" disabled>Geen vakken — maak er eerst een aan</SelectItem>
                ) : subjects.map(s => (
                  <SelectItem key={s.id} value={s.id}><span className="mr-2">{s.emoji || "📚"}</span>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder='Titel, bijvoorbeeld "Biologie – Hoofdstuk 22"' className="mb-3 border-2 px-4 py-3 text-lg font-semibold" />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Voeg een beschrijving toe…"
          rows={2}
          className="w-full rounded-md border-2 bg-card px-4 py-3 text-sm outline-none focus:border-primary"
        />
      </div>

      <StudyTextbookFields subjectId={subjectId || null} methodId={methodId} textbookId={textbookId} onChange={(nextMethodId, nextTextbookId) => {
        setMethodId(nextMethodId);
        setTextbookId(nextTextbookId);
      }} />

      <div className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-4">
        <div className="min-w-0 space-y-1">
          <Label htmlFor="study-set-public" className="cursor-pointer font-semibold">Openbare studieset</Label>
          <p className="text-xs text-muted-foreground">Andere Grutto-gebruikers kunnen deze set vinden en gebruiken. Standaard privé.</p>
        </div>
        <Switch id="study-set-public" checked={isPublic} onCheckedChange={setIsPublic} />
      </div>

      <StudySetCardsEditor cards={cards} onChange={setCards} />

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving} className="rounded-full gap-2">
          <Save className="h-4 w-4" /> {saving ? "Aanmaken..." : "Set aanmaken"}
        </Button>
      </div>
    </div>
  );
}
