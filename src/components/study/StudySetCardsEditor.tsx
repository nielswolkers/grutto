import { useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseCardImport } from "@/lib/flashcards";
import type { Flashcard } from "@/types/study";

const newId = () => Math.random().toString(36).slice(2, 9);

interface Props {
  cards: Flashcard[];
  onChange: (cards: Flashcard[]) => void;
}

export default function StudySetCardsEditor({ cards, onChange }: Props) {
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const parsed = parseCardImport(importText);

  const update = (id: string, key: "term" | "definition", value: string) => {
    onChange(cards.map((card) => card.id === id ? { ...card, [key]: value } : card));
  };

  const move = (index: number, delta: number) => {
    const next = [...cards];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    onChange(next);
  };

  const addCard = () => onChange([...cards, { id: newId(), term: "", definition: "" }]);

  const doImport = () => {
    const imported = parsed.map((card) => ({ id: newId(), ...card }));
    onChange([...cards.filter((card) => card.term || card.definition), ...imported]);
    setImportText("");
    setImportOpen(false);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="rounded-full gap-2" onClick={() => setImportOpen((open) => !open)}>
          <Upload className="h-4 w-4" /> Importeren
        </Button>
        <Button
          type="button"
          variant="outline"
          className="rounded-full gap-2"
          onClick={() => onChange(cards.map((card) => ({ ...card, term: card.definition, definition: card.term })))}
        >
          <ArrowLeftRight className="h-4 w-4" /> Termen en definities wisselen
        </Button>
      </div>

      {importOpen && (
        <div className="mb-6 animate-rise rounded-2xl border bg-card p-4 shadow-sm">
          <p className="mb-2 text-sm text-muted-foreground">
            Plak één kaart per regel. Scheid term en definitie met een tab, komma, " - " of " = ".
          </p>
          <textarea
            value={importText}
            onChange={(event) => setImportText(event.target.value)}
            rows={6}
            className="w-full rounded-xl border-2 bg-background p-3 font-mono text-sm outline-none focus:border-primary"
            placeholder={"hond\tdog\nkat - cat"}
            aria-label="Kaarten importeren"
          />
          <div className="mt-2 text-sm text-muted-foreground">{parsed.length} kaarten herkend</div>
          <Button type="button" className="mt-3 rounded-full" onClick={doImport} disabled={!importText.trim()}>
            Importeer kaarten
          </Button>
        </div>
      )}

      <div className="space-y-3">
        {cards.map((card, index) => (
          <div key={card.id} className="animate-rise rounded-2xl border bg-card p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between text-sm font-semibold text-muted-foreground">
              <span>{index + 1}</span>
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  aria-label={`Kaart ${index + 1} omhoog`}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  disabled={index === cards.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label={`Kaart ${index + 1} omlaag`}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full hover:text-destructive"
                  onClick={() => onChange(cards.filter((item) => item.id !== card.id))}
                  aria-label={`Kaart ${index + 1} verwijderen`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <input
                  value={card.term}
                  onChange={(event) => update(card.id, "term", event.target.value)}
                  className="w-full border-b-2 bg-transparent py-2 outline-none focus:border-primary"
                  aria-label={`Term van kaart ${index + 1}`}
                />
                <span className="text-xs font-semibold uppercase text-muted-foreground">Term</span>
              </label>
              <label className="block">
                <input
                  value={card.definition}
                  onChange={(event) => update(card.id, "definition", event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Tab" && !event.shiftKey && index === cards.length - 1) addCard();
                  }}
                  className="w-full border-b-2 bg-transparent py-2 outline-none focus:border-primary"
                  aria-label={`Definitie van kaart ${index + 1}`}
                />
                <span className="text-xs font-semibold uppercase text-muted-foreground">Definitie</span>
              </label>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addCard}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed py-6 font-bold text-muted-foreground transition hover:border-primary hover:text-foreground"
      >
        <Plus className="h-5 w-5" /> Kaart toevoegen
      </button>
    </div>
  );
}
