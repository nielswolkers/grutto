import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface MethodOption { id: string; subject_name: string; method_name: string; sort_order: number; }
interface TextbookOption { id: string; title: string; education_level: string; grade_scope: string; edition: string; sort_order: number; }

interface Props {
  methodId: string | null;
  textbookId: string | null;
  onChange: (methodId: string | null, textbookId: string | null) => void;
}

export default function StudyTextbookFields({ methodId, textbookId, onChange }: Props) {
  const [methods, setMethods] = useState<MethodOption[]>([]);
  const [textbooks, setTextbooks] = useState<TextbookOption[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(true);
  const [loadingBooks, setLoadingBooks] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingMethods(true);
      const { data, error } = await supabase.from("study_textbook_methods")
        .select("id, subject_name, method_name, sort_order")
        .eq("is_active", true).order("subject_name").order("sort_order");
      if (error) console.error("Lesmethodes konden niet worden geladen:", error);
      if (active) { setMethods(data || []); setLoadingMethods(false); }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!methodId) {
      setTextbooks([]);
      setLoadingBooks(false);
      return () => { active = false; };
    }
    const load = async () => {
      setLoadingBooks(true);
      const { data, error } = await supabase.from("study_textbooks")
        .select("id, title, education_level, grade_scope, edition, sort_order")
        .eq("method_id", methodId).eq("is_active", true).order("sort_order").order("edition");
      if (error) console.error("Lesboeken konden niet worden geladen:", error);
      if (active) { setTextbooks(data || []); setLoadingBooks(false); }
    };
    void load();
    return () => { active = false; };
  }, [methodId]);

  const selectedMethod = methods.find((method) => method.id === methodId);
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <Label>Lesmethode (optioneel)</Label>
        <Select value={methodId || "__none"} onValueChange={(value) => onChange(value === "__none" ? null : value, null)}>
          <SelectTrigger className="h-10 rounded-xl border-2">
            <SelectValue placeholder={loadingMethods ? "Methodes laden..." : "Kies een lesmethode"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Geen lesmethode</SelectItem>
            {methods.map((method) => <SelectItem key={method.id} value={method.id}>{method.subject_name} · {method.method_name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="min-w-0 space-y-2">
        <Label>Precies lesboek / editie (optioneel)</Label>
        <Select
          value={textbookId || "__none"}
          onValueChange={(value) => onChange(methodId, value === "__none" ? null : value)}
          disabled={!methodId || loadingBooks || textbooks.length === 0}
        >
          <SelectTrigger className="h-10 rounded-xl border-2">
            <SelectValue placeholder={!methodId ? "Kies eerst een methode" : loadingBooks ? "Lesboeken laden..." : textbooks.length ? "Kies boek en editie" : "Geen editie gepubliceerd"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Geen specifiek boek</SelectItem>
            {textbooks.map((book) => (
              <SelectItem key={book.id} value={book.id}>
                {[book.title, book.edition, book.education_level, book.grade_scope].filter(Boolean).join(" · ")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {selectedMethod && textbooks.length === 0 && !loadingBooks && (
          <p className="text-xs text-muted-foreground">Voor {selectedMethod.method_name} is geen exacte editie in de openbare catalogus vermeld. Je kunt de methode wel koppelen.</p>
        )}
      </div>
    </div>
  );
}
