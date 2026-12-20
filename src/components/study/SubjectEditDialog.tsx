import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

interface Subject {
  id: string;
  name: string;
  emoji: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  userId: string;
  onChanged: (newSubjectId?: string) => void | Promise<void>;
}

export default function SubjectEditDialog({ open, onClose, subjects, userId, onChanged }: Props) {
  const [editing, setEditing] = useState<Record<string, { name: string; emoji: string }>>({});
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectEmoji, setNewSubjectEmoji] = useState("📚");
  const [addingSubject, setAddingSubject] = useState(false);

  useEffect(() => {
    const init: Record<string, { name: string; emoji: string }> = {};
    subjects.forEach((s) => (init[s.id] = { name: s.name, emoji: s.emoji }));
    setEditing(init);
  }, [subjects, open]);

  async function save(id: string) {
    const v = editing[id];
    if (!v?.name.trim()) return;
    const { error } = await supabase
      .from("subjects")
      .update({ name: v.name.trim(), emoji: v.emoji || "📚", source: "manual" })
      .eq("id", id);
    if (error) return toast.error("Kon vak niet opslaan");
    toast.success("Opgeslagen");
    window.dispatchEvent(new Event("subjects-updated"));
    onChanged();
  }

  async function remove(id: string) {
    if (!confirm("Weet je zeker dat je dit vak wilt verwijderen?")) return;
    const { error } = await supabase.from("subjects").delete().eq("id", id);
    if (error) return toast.error("Kon vak niet verwijderen");
    toast.success("Vak verwijderd");
    window.dispatchEvent(new Event("subjects-updated"));
    onChanged();
  }

  async function addSubject() {
    if (!newSubjectName.trim()) return;
    setAddingSubject(true);
    try {
      const { data, error } = await supabase
        .from("subjects")
        .insert({
          user_id: userId,
          name: newSubjectName.trim(),
          emoji: newSubjectEmoji || "📚",
          sort_order: subjects.length,
          source: "manual",
        })
        .select("id")
        .single();
      if (error) throw error;

      setNewSubjectName("");
      setNewSubjectEmoji("📚");
      toast.success("Vak toegevoegd");
      window.dispatchEvent(new Event("subjects-updated"));
      await onChanged(data.id);
    } catch (error) {
      console.error("Kon vak niet toevoegen:", error);
      toast.error("Kon vak niet toevoegen");
    } finally {
      setAddingSubject(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Vakken beheren</DialogTitle>
          <DialogDescription>Bewerk bestaande vakken of voeg een nieuw vak toe.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {subjects.length === 0 && (
            <p className="text-sm text-muted-foreground">Nog geen vakken. Voeg hieronder je eerste vak toe.</p>
          )}
          {subjects.map((s) => {
            const v = editing[s.id] ?? { name: s.name, emoji: s.emoji };
            return (
              <div key={s.id} className="flex items-end gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Emoji</Label>
                  <Input
                    value={v.emoji}
                    onChange={(e) =>
                      setEditing((p) => ({ ...p, [s.id]: { ...v, emoji: e.target.value } }))
                    }
                    maxLength={4}
                    className="w-16 text-center text-xl"
                  />
                </div>
                <div className="space-y-1 flex-1">
                  <Label className="text-xs">Naam</Label>
                  <Input
                    value={v.name}
                    onChange={(e) =>
                      setEditing((p) => ({ ...p, [s.id]: { ...v, name: e.target.value } }))
                    }
                  />
                </div>
                <Button size="sm" onClick={() => save(s.id)} className="rounded-full">
                  Opslaan
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={() => remove(s.id)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            );
          })}
          <div className="border-t pt-4 space-y-3">
            <p className="text-sm font-medium">Nieuw vak toevoegen</p>
            <div className="flex items-end gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Emoji</Label>
                <Input
                  value={newSubjectEmoji}
                  onChange={(e) => setNewSubjectEmoji(e.target.value)}
                  maxLength={4}
                  className="w-16 text-center text-xl"
                />
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <Label className="text-xs">Vaknaam</Label>
                <Input
                  placeholder="bijv. Frans, Wiskunde..."
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  maxLength={50}
                />
              </div>
              <Button
                size="sm"
                onClick={addSubject}
                disabled={!newSubjectName.trim() || addingSubject}
                className="rounded-full gap-1"
              >
                <Plus className="w-4 h-4" />
                {addingSubject ? "Toevoegen..." : "Toevoegen"}
              </Button>
            </div>
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <Button variant="outline" onClick={onClose} className="rounded-full">
            Sluiten
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
