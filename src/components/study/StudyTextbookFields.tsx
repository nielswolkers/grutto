import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface MethodOption {
  id: string;
  subject_id: string;
  subject_name: string;
  method_name: string;
  sort_order: number;
}
interface TextbookOption {
  id: string;
  title: string;
  education_level: string;
  grade_scope: string;
  edition: string;
  sort_order: number;
  cover_url?: string | null;
}

interface Props {
  subjectId: string | null;
  methodId: string | null;
  textbookId: string | null;
  onChange: (methodId: string | null, textbookId: string | null) => void;
}

export default function StudyTextbookFields({ subjectId, methodId, textbookId, onChange }: Props) {
  const [methods, setMethods] = useState<MethodOption[]>([]);
  const [textbooks, setTextbooks] = useState<TextbookOption[]>([]);
  const [subjectName, setSubjectName] = useState<string | null>(null);
  const [hasSubjectCatalogLink, setHasSubjectCatalogLink] = useState(false);
  const [loadingMethods, setLoadingMethods] = useState(true);
  const [loadingBooks, setLoadingBooks] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingMethods(true);
      setMethods([]);
      setSubjectName(null);
      setHasSubjectCatalogLink(false);

      const db = supabase as any;
      let subjectCatalogId: string | null = null;
      if (subjectId) {
        const { data: subject, error: subjectError } = await db
          .from("subjects")
          .select("name, study_textbook_subject_id")
          .eq("id", subjectId)
          .maybeSingle();
        if (subjectError) console.error("Het StudyGo-vak kon niet worden bepaald:", subjectError);
        if (!active) return;
        setSubjectName(subject?.name ?? null);
        subjectCatalogId = subject?.study_textbook_subject_id ?? null;
        setHasSubjectCatalogLink(!!subjectCatalogId);
        if (!subjectCatalogId) {
          setLoadingMethods(false);
          return;
        }
      }

      let query = db.from("study_textbook_methods")
        .select("id, subject_id, subject_name, method_name, sort_order")
        .eq("is_active", true);
      if (subjectCatalogId) query = query.eq("subject_id", subjectCatalogId);
      const { data, error } = await query.order("sort_order").order("method_name");
      if (error) console.error("Lesmethodes konden niet worden geladen:", error);
      if (active) {
        setMethods(data || []);
        setLoadingMethods(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [subjectId]);

  useEffect(() => {
    let active = true;
    if (!methodId) {
      setTextbooks([]);
      setLoadingBooks(false);
      return () => { active = false; };
    }
    const load = async () => {
      setLoadingBooks(true);
      const db = supabase as any;
      const { data, error } = await db.from("study_textbooks")
        .select("id, title, education_level, grade_scope, edition, sort_order, cover_url")
        .eq("method_id", methodId).eq("is_active", true).order("sort_order").order("edition");
      if (error) console.error("Lesboeken konden niet worden geladen:", error);
      if (active) { setTextbooks(data || []); setLoadingBooks(false); }
    };
    void load();
    return () => { active = false; };
  }, [methodId]);

  // A method selected for another Magister subject must never remain attached
  // after the user changes the set's subject.
  useEffect(() => {
    if (!loadingMethods && methodId && !methods.some((method) => method.id === methodId)) {
      onChange(null, null);
    }
  }, [loadingMethods, methods, methodId, onChange]);

  const selectedMethod = methods.find((method) => method.id === methodId);
  return (
    <div className="space-y-3">
      {subjectId && subjectName && (
        <p className="text-xs text-muted-foreground">
          {hasSubjectCatalogLink
            ? `Lesmethoden en boeken gekoppeld aan ${subjectName} uit Magister.`
            : `Voor ${subjectName} is geen passende StudyGo-lesmethode in de catalogus gevonden.`}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label>Lesmethode / boekenreeks (optioneel)</Label>
          <Select
            value={methodId || "__none"}
            onValueChange={(value) => onChange(value === "__none" ? null : value, null)}
            disabled={!!subjectId && !hasSubjectCatalogLink}
          >
            <SelectTrigger className="h-10 rounded-xl border-2">
              <SelectValue placeholder={loadingMethods ? "Methodes laden..." : "Kies een lesmethode"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Geen lesmethode</SelectItem>
              {methods.map((method) => (
                <SelectItem key={method.id} value={method.id}>
                  {method.method_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-2">
          <Label>Lesboek / editie (optioneel)</Label>
          <Select
            value={textbookId || "__none"}
            onValueChange={(value) => onChange(methodId, value === "__none" ? null : value)}
            disabled={!methodId || loadingBooks || textbooks.length === 0}
          >
            <SelectTrigger className="h-10 rounded-xl border-2">
              <SelectValue placeholder={!methodId ? "Kies eerst een boekenreeks" : loadingBooks ? "Lesboeken laden..." : textbooks.length ? "Kies boek en editie" : "Geen editie gepubliceerd"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Geen specifiek lesboek</SelectItem>
              {textbooks.map((book) => (
                <SelectItem key={book.id} value={book.id}>
                  <span className="flex items-center gap-2">
                    {book.cover_url && (
                      <img src={book.cover_url} alt="" className="h-7 w-5 shrink-0 rounded object-cover" />
                    )}
                    <span>{[book.title, book.edition, book.education_level, book.grade_scope].filter(Boolean).join(" · ")}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedMethod && textbooks.length === 0 && !loadingBooks && (
            <p className="text-xs text-muted-foreground">
              Voor {selectedMethod.method_name} is geen exacte editie in de openbare catalogus vermeld. Je kunt de boekenreeks wel koppelen.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
