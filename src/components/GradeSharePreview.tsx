import { useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  GraduationCap,
  ChevronRight,
  Scale,
  TrendingUp,
  XCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { GradeShareData } from "@/lib/gradeShare";

interface Props {
  grade: GradeShareData;
  tone?: "own" | "other" | "notification";
  className?: string;
}

function formatDate(value?: string | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("nl-NL");
}

export default function GradeSharePreview({
  grade,
  tone = "notification",
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const course = grade.course?.trim() || "Onbekend vak";
  const gradeValue = grade.grade?.trim() || "Feedback";
  const title = grade.subtitle?.trim() || grade.title?.trim();
  const date = formatDate(grade.date);
  const details = [
    { label: "Vak", value: course },
    { label: "Onderdeel", value: grade.subtitle },
    { label: "Titel", value: grade.title && grade.title !== grade.subtitle ? grade.title : undefined },
    { label: "Datum", value: date },
    { label: "Periode", value: grade.period },
    { label: "Weging", value: grade.weight ? `${grade.weight}x` : undefined },
    { label: "PTA", value: grade.pta ? "Ja" : undefined },
    { label: "Resultaat", value: grade.passed === true ? "Voldoende" : grade.passed === false ? "Onvoldoende" : undefined },
    { label: "Verschil met vorig cijfer", value: typeof grade.grade_increase === "number" ? `+${grade.grade_increase.toLocaleString("nl-NL")}` : undefined },
  ].filter((item): item is { label: string; value: string } => !!item.value);

  const toneClasses = tone === "own"
    ? "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15"
    : tone === "other"
      ? "border-border bg-background text-foreground hover:bg-muted/70"
      : "border-border bg-secondary/40 text-foreground hover:bg-secondary/70";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "mb-3 flex w-full items-center gap-3 rounded-xl border bg-secondary/40 p-4 text-left transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          tone === "own" && "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15",
          className,
        )}
        aria-label={`Bekijk gedeeld cijfer ${gradeValue} voor ${course}`}
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <GraduationCap className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{course}</span>
          <span className="block text-xs text-muted-foreground">
            Gedeeld cijfer{title ? ` · ${title}` : ""}{grade.weight ? ` · ${grade.weight}x` : ""}
          </span>
        </span>
        <span className="shrink-0 text-2xl font-bold tabular-nums">{gradeValue}</span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{grade.title?.trim() || "Gedeeld cijfer"}</DialogTitle>
            <DialogDescription>{course}</DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl bg-muted/50 px-5 py-5 text-center">
            <p className="text-xs font-medium text-muted-foreground">Cijfer</p>
            <p className="mt-1 text-5xl font-bold tabular-nums">{gradeValue}</p>
            {typeof grade.grade_increase === "number" && (
              <p className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-emerald-600">
                <TrendingUp className="h-4 w-4" />
                +{grade.grade_increase.toLocaleString("nl-NL")} ten opzichte van vorig cijfer
              </p>
            )}
          </div>

          {details.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {details.map((item) => (
                <div key={item.label} className="min-w-0 rounded-xl border bg-card p-3">
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                  <p className="mt-1 break-words text-sm font-medium">{item.value}</p>
                </div>
              ))}
            </div>
          )}

          {(grade.pta || grade.passed !== null && grade.passed !== undefined) && (
            <div className="flex flex-wrap gap-2">
              {grade.pta && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  <Scale className="h-3.5 w-3.5" /> PTA
                </span>
              )}
              {grade.passed === true && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Voldoende
                </span>
              )}
              {grade.passed === false && (
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive">
                  <XCircle className="h-3.5 w-3.5" /> Onvoldoende
                </span>
              )}
            </div>
          )}

          {date && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" /> {date}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
