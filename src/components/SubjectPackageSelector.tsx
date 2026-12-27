import { HorizontalScrollFade } from "@/components/ui/horizontal-scroll-fade";

export interface PackageSubjectOption {
  id: string;
  name: string;
  emoji?: string | null;
}

interface SubjectPackageSelectorProps {
  subjects: PackageSubjectOption[];
  selectedSubjectId: string | null;
  onChange: (subjectId: string | null) => void;
  allLabel?: string;
  emptyLabel?: string;
  testIdPrefix?: string;
}

export function SubjectPackageSelector({
  subjects,
  selectedSubjectId,
  onChange,
  allLabel = "Alle vakken",
  emptyLabel = "Nog geen vakken. Voeg eerst een vak toe aan je pakket.",
  testIdPrefix = "subject-package",
}: SubjectPackageSelectorProps) {
  return (
    <div className="inline-flex h-10 w-fit min-w-0 max-w-full items-center gap-1 rounded-full bg-muted p-1">
      <button
        type="button"
        aria-pressed={selectedSubjectId === null}
        onClick={() => onChange(null)}
        className={`relative z-10 flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition ${
          selectedSubjectId === null ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
        }`}
        data-testid={`${testIdPrefix}-all-subjects`}
      >
        {allLabel}
      </button>

      <HorizontalScrollFade
        className="flex h-8 w-fit min-w-0 max-w-full shrink gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        data-testid={`${testIdPrefix}-subject-selector`}
      >
        {subjects.map((subject) => {
          const active = selectedSubjectId === subject.id;
          return (
            <button
              key={subject.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? null : subject.id)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition ${
                active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              <span>{subject.emoji || "📚"}</span>
              <span>{subject.name}</span>
            </button>
          );
        })}
        {subjects.length === 0 && (
          <p className="whitespace-nowrap px-3 py-1.5 text-sm text-muted-foreground">{emptyLabel}</p>
        )}
      </HorizontalScrollFade>
    </div>
  );
}
