import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, BookOpen, Camera, CheckCircle2,
  Clock3, GraduationCap, Loader2, Play, RotateCcw,
  Sparkles, Target, Trophy,
} from "lucide-react";
import {
  examDomainSeeds, EXAM_SUBJECT_OPTIONS, BIOLOGY_THEME_SEEDS,
  type ExamLevel, normalizeExamSubject,
} from "@/data/examDomains";
import { inferExamLevelFromMagisterYears } from "@/lib/magister";
import { ExamSourcePreview, readOfficialExamDuration } from "@/components/ExamSourcePreview";
import { FormulaText } from "@/components/FormulaText";

type ExamPaper = {
  id: string;
  level: ExamLevel;
  subject: string;
  exam_year: number | null;
  period: string;
  source_name: string;
  source_page_url: string;
  question_url: string | null;
  marking_url: string | null;
  appendix_url: string | null;
  norming_url: string | null;
  bundle_url?: string | null;

  duration_minutes?: number | null;
  total_max_points?: number | null;
};
type SourceQuestion = {
  id: string;
  subject: string;
  level: ExamLevel;
  title: string;
  topic: string;
  source_name: string;
  source_url: string;
  source_page_url: string;
  kind: string;
  section?: string;
  topics?: string[];
};
type Catalog = {
  papers: ExamPaper[];
  topic_questions: SourceQuestion[];
  theme_resources: SourceQuestion[];
  sources: Array<{ name: string; url: string; kind: string }>;
  warning?: string | null;
};
type ExamItem = {
  id: string;
  title: string;
  number: string;
  domain: string;
  domainCode: string;
  maxPoints: number | null;
  page: number | null;
  crop?: { x: number; y: number; width: number; height: number } | null;
  questionUrl: string;
  markingUrl: string | null;
  sourceName: string;
  paperTitle: string;
  reason?: string;
  scoreBasis?: "official" | "worked_solution" | "none";
};
type ExamReview = {
  score: number | null;
  max_points: number | null;
  verdict: string;
  criteria: Array<{ criterion: string; earned: number | null; available: number | null; feedback: string }>;
  explanation: string;
  next_step: string;
  confidence: string;
  source_note: string;
  score_basis?: "official" | "worked_solution" | "none";
};
type SessionAnswer = { answer?: string; question?: string; questionResponse?: string; review?: ExamReview; reviewAttempts?: number; answerImageSubmitted?: boolean; currentIndex?: number };
type SessionAnswers = Record<string, SessionAnswer> & {
  __meta?: {
    currentIndex?: number;
    durationMinutes?: number;
    normingUrl?: string | null;
    examResult?: {
      earned_points: number;
      total_points: number;
      grade: number | null;
      grade_basis?: "official_norming" | "standard_fallback";
      n_term: number | null;
      norming_note: string;
      results: Array<{ id: string; score: number | null; max_points: number | null; feedback: string; confidence: string }>;
    };
    fullscreenExits?: number;
  };
};
type SessionRow = {
  id: string;
  user_id: string;
  title: string;
  mode: "practice" | "mixed" | "full";
  level: ExamLevel;
  subject: string;
  topic_code: string | null;
  topic_title: string | null;
  items: ExamItem[];
  answers: SessionAnswers;
  status: string;
  started_at: string;
  updated_at: string;
};

const db = supabase as any;

function normalized(value: string) {
  return value.toLocaleLowerCase("nl-NL").replace(/[^a-z0-9]+/g, " ").trim();
}
function matchesTopic(item: SourceQuestion, topicTitle: string, keywords: string[]) {
  const haystack = normalized([item.topic, item.title, ...(item.topics || [])].join(" "));
  const terms = [topicTitle, ...keywords].map(normalized).filter((term) => term.length >= 3);
  return terms.some((term) => haystack.includes(term) || term.split(" ").some((word) => word.length > 4 && haystack.includes(word)));
}
function findOfficialDomain(value: string, domains: any[]) {
  const label = normalized(value || "");
  if (!label) return null;
  const available = domains || [];
  const exact = available.find((domain) =>
    normalized(String(domain.code || "")) === label || normalized(String(domain.title || "")) === label
  );
  if (exact) return exact;

  const titleMatches = available.filter((domain) => {
    const title = normalized(String(domain.title || ""));
    return title.length >= 5 && label.length >= 5 && (label.includes(title) || title.includes(label));
  });
  if (titleMatches.length === 1) return titleMatches[0];

  // General science skills have their own official syllabus domain (A) in
  // physics. Do not store these as free-text pseudo-domains such as "vaardigheden".
  const skillsDomain = available.find((domain) =>
    String(domain.code || "").toUpperCase() === "A" && normalized(String(domain.title || "")) === "vaardigheden"
  );
  if (skillsDomain && ["vaardigheden", "analyseren", "onderzoeken", "redeneren", "modelleren", "grafieken"].some((term) => label.includes(term))) {
    return skillsDomain;
  }

  const scored = available.map((domain) => {
    const hits = (Array.isArray(domain.keywords) ? domain.keywords : [])
      .map((keyword: string) => normalized(String(keyword)))
      .filter((keyword: string) => keyword.length >= 5 && (label.includes(keyword) || keyword.includes(label)));
    return { domain, score: hits.length, hits };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score);
  if (scored.length && scored[0].score >= 2 && scored[0].score > (scored[1]?.score || 0)) return scored[0].domain;
  // A single distinctive syllabus keyword is enough only when it belongs to
  // exactly one available domain (e.g. "bloedsomloop" -> Biologie O1).
  if (scored.length === 1 && scored[0].score === 1 && scored[0].hits[0].length >= 6) return scored[0].domain;
  return null;
}
function sourceTitle(paper: ExamPaper) {
  return [paper.subject, paper.exam_year || "", paper.period].filter(Boolean).join(" · ");
}
function makeSessionTitle(subject: string, topic: string, mode: string) {
  if (topic) return subject + " · " + topic + " · " + (mode === "mixed" ? "Oefenmix" : "Gericht oefenen");
  return subject + " · " + (mode === "full" ? "Examen oefenen" : "Oefenmix");
}

async function answerPhotoToDataUrl(file: File): Promise<string> {
  const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!supportedTypes.includes(file.type)) {
    throw new Error("Gebruik een JPG-, PNG- of WebP-foto.");
  }
  if (typeof createImageBitmap !== "function") {
    if (file.size > 2 * 1024 * 1024) {
      throw new Error("Deze foto is te groot. Kies een kleinere foto (maximaal 2 MB).");
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("De foto kon niet worden gelezen."));
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("De foto kon niet worden gelezen."));
      reader.readAsDataURL(file);
    });
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxSide = 1800;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("De foto kon niet worden voorbereid.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let blob: Blob | null = null;
    for (const quality of [0.84, 0.74, 0.64]) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= 2 * 1024 * 1024) break;
    }
    if (!blob) throw new Error("De foto kon niet worden verwerkt.");
    if (blob.size > 2 * 1024 * 1024) throw new Error("De foto blijft te groot. Maak een foto met minder detail of kies een kleinere afbeelding.");
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("De foto kon niet worden gelezen."));
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("De foto kon niet worden gelezen."));
      reader.readAsDataURL(blob as Blob);
    });
  } finally {
    bitmap.close();
  }
}

export default function Examentraining() {
  const { user } = useAuth();
  const [level, setLevel] = useState<ExamLevel | "">("");
  const [levelFromMagister, setLevelFromMagister] = useState(false);
  const [subject, setSubject] = useState("");
  const [profileReady, setProfileReady] = useState(false);
  const [schoolSubjects, setSchoolSubjects] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const catalogRequestId = useRef(0);
  const [progressRows, setProgressRows] = useState<any[]>([]);
  const [domainRows, setDomainRows] = useState<any[]>([]);
  const [storedTopics, setStoredTopics] = useState<Array<{ topic: string; section: string; sourceUrl: string; sourceName: string }>>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [topicCode, setTopicCode] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("");
  const [selectedTopicSection, setSelectedTopicSection] = useState("");
  const [expandedTopicGroup, setExpandedTopicGroup] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<SessionRow | null>(null);
  const [starting, setStarting] = useState(false);
  const [activeTab, setActiveTab] = useState<"today" | "topics">("today");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = async () => {
      const [profileResult, subjectResult, progressResult, sessionResult, domainResult, magisterYearsResult] = await Promise.all([
        db.from("exam_profiles").select("*").eq("user_id", user.id).maybeSingle(),
        db.from("subjects").select("name,sort_order").eq("user_id", user.id).order("sort_order"),
        db.from("exam_progress").select("*").eq("user_id", user.id),
        db.from("exam_sessions").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(12),
        db.from("exam_domains").select("*").eq("syllabus_year", 2027),
        db.from("magister_years").select("label,begin_date,end_date").eq("user_id", user.id),
      ]);
      if (cancelled) return;
      const profile = profileResult.data;
      const savedLevel = profile?.level === "HAVO" || profile?.level === "VWO" ? profile.level as ExamLevel : "";
      const importedLevel = inferExamLevelFromMagisterYears(magisterYearsResult.data || []);
      // A clear current Magister class is authoritative over an older saved choice.
      const initialLevel = importedLevel || savedLevel || "";
      if (initialLevel) setLevel(initialLevel);
      setLevelFromMagister(Boolean(importedLevel));

      const names: string[] = (subjectResult.data || []).map((row: any) => normalizeExamSubject(String(row.name || "")));
      const matching = names.filter((name: string) => EXAM_SUBJECT_OPTIONS.includes(name));
      const availableSubjects = [...new Set(matching)];
      setSchoolSubjects(availableSubjects);
      const havoExcludedSubjects = ["Grieks", "Latijn", "Wiskunde C"];
      const eligibleSubjects = availableSubjects.filter((name) => initialLevel !== "HAVO" || !havoExcludedSubjects.includes(name));
      const firstSubject = eligibleSubjects[0] || "Biologie";
      const savedSubject = profile?.selected_subjects?.[0];
      const initialSubject = savedSubject && (initialLevel !== "HAVO" || !havoExcludedSubjects.includes(savedSubject))
        ? savedSubject
        : firstSubject;
      setSubject(initialSubject);

      // Recover missing levels from existing imports and correct outdated
      // saved levels whenever the current Magister class identifies another track.
      if (importedLevel && importedLevel !== savedLevel) {
        const { error } = await db.from("exam_profiles").upsert({
          user_id: user.id,
          level: importedLevel,
          exam_year: profile?.exam_year ?? 2027,
          selected_subjects: [initialSubject],
        }, { onConflict: "user_id" });
        if (error) console.warn("Kon het uit Magister afgeleide examenniveau niet opslaan:", error);
      }

      setProgressRows(progressResult.data || []);
      setDomainRows(domainResult.data || []);
      setSessions((sessionResult.data || []) as SessionRow[]);
      setProfileReady(true);
    };
    void load();
    return () => { cancelled = true; };
  }, [user]);

  const domainCatalogue = useMemo(() => {
    const merged = new Map<string, any>();
    examDomainSeeds.forEach((domain) => {
      merged.set([domain.level, domain.subject, domain.code].join("|"), domain);
    });
    domainRows.forEach((row: any) => {
      const domain = {
        level: row.level,
        subject: row.subject,
        code: row.code,
        title: row.title,
        parentCode: row.parent_code,
        ce: row.ce,
        syllabusYear: row.syllabus_year,
        sourceName: row.source_name,
        sourceUrl: row.source_url,
        keywords: row.keywords || [],
      };
      merged.set([domain.level, domain.subject, domain.code].join("|"), domain);
    });
    return [...merged.values()];
  }, [domainRows]);
  const domains = useMemo(() => domainCatalogue.filter((item: any) =>
    item.level === level && item.subject === subject && !["M", "O", "P", "B", "C", "D"].includes(item.code)
  ), [domainCatalogue, level, subject]);
  const biologyTopics = useMemo(() => BIOLOGY_THEME_SEEDS.filter((item) => item.level === level), [level]);
  const sourceTopics = useMemo(() => {
    const dynamic = [
      ...(subject === "Natuurkunde" ? (catalog?.topic_questions || []).map((item) => ({
        topic: item.topic || item.title,
        section: item.section || "Natuurkunde",
        sourceUrl: item.source_url,
        sourceName: item.source_name,
      })) : []),
      ...(subject === "Biologie" ? (catalog?.theme_resources || []).map((item) => ({
        topic: item.title,
        section: item.topic || "Biologie",
        sourceUrl: item.source_url,
        sourceName: item.source_name,
      })) : []),
    ];
    const unique = new Map<string, { topic: string; section: string; sourceUrl: string; sourceName: string }>();
    [...biologyTopics.map((item) => ({ topic: item.topic, section: item.section, sourceUrl: item.sourceUrl, sourceName: item.sourceName })), ...(subject === "Natuurkunde" ? [] : storedTopics), ...dynamic].forEach((item) => {
      if (item.topic?.trim()) unique.set(normalized(item.section) + "|" + normalized(item.topic), item as any);
    });
    return [...unique.values()];
  }, [biologyTopics, catalog, storedTopics, subject]);
  const topicGroups = useMemo(() => {
    const groups = new Map<string, typeof sourceTopics>();
    sourceTopics.forEach((topic) => {
      const key = topic.section || "Overige onderwerpen";
      groups.set(key, [...(groups.get(key) || []), topic]);
    });
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "nl"));
  }, [sourceTopics]);
  const chosenDomain = useMemo(() => domains.find((item) => item.code === topicCode) || null, [domains, topicCode]);
  const activeProgress = useMemo(() => progressRows.filter((row) =>
    row.level === level && row.subject === subject
  ), [progressRows, level, subject]);
  const observedProgress = useMemo(() => {
    const officialCodes = new Set(domains.map((domain) => domain.code));
    return activeProgress.filter((row) => !officialCodes.has(row.domain_code))
      .sort((a, b) => String(a.domain_title || "").localeCompare(String(b.domain_title || ""), "nl"));
  }, [activeProgress, domains]);
  const weakestDomain = useMemo(() => {
    if (!domains.length) return null;
    const scored = domains.map((domain) => {
      const row = activeProgress.find((item) => item.domain_code === domain.code);
      const ratio = row && Number(row.total_points) > 0 ? Number(row.earned_points) / Number(row.total_points) : null;
      return { domain, ratio, attempts: Number(row?.attempts || 0) };
    });
    const practiced = scored.filter((item) => item.ratio !== null);
    if (practiced.length) return [...practiced].sort((a, b) => (a.ratio as number) - (b.ratio as number))[0].domain;
    const notYetPracticed = scored.filter((item) => item.attempts === 0);
    if (notYetPracticed.length) return notYetPracticed[0].domain;
    return [...scored].sort((a, b) => a.attempts - b.attempts)[0]?.domain || null;
  }, [domains, activeProgress]);

  // For subjects without a hand-curated syllabus map yet, keep domain labels
  // discovered from real exam questions and use their actual results to suggest a next topic.
  const weakestObservedTopic = useMemo(() => {
    if (!activeProgress.length) return null;
    const scored = activeProgress.filter((row) => Number(row.total_points) > 0);
    if (scored.length) {
      return [...scored].sort((a, b) =>
        Number(a.earned_points) / Number(a.total_points) - Number(b.earned_points) / Number(b.total_points)
      )[0];
    }
    return [...activeProgress].sort((a, b) => Number(a.attempts || 0) - Number(b.attempts || 0))[0];
  }, [activeProgress]);
  const selectedObservedTopic = selectedTopic
    ? activeProgress.find((row) => {
        const title = normalized(row.domain_title || "");
        const selected = normalized([selectedTopicSection, selectedTopic].filter(Boolean).join(" "));
        return title === selected || title.endsWith(normalized(selectedTopic));
      })
    : null;

  const activeSessionCandidate = sessions.find((session) => session.status === "active"
    && session.level === level && session.subject === subject);

  useEffect(() => {
    if (!level || !subject) { setStoredTopics([]); return; }
    let cancelled = false;
    void db.from("exam_topics").select("topic,section,source_url,source_name").eq("level", level).eq("subject", subject)
      .then(({ data }: any) => {
        if (!cancelled) setStoredTopics((data || []).map((row: any) => ({ topic: row.topic, section: row.section || row.topic, sourceUrl: row.source_url, sourceName: row.source_name })));
      });
    return () => { cancelled = true; };
  }, [level, subject]);

  const loadCatalog = useCallback(async () => {
    if (!level || !subject) return;
    const requestId = ++catalogRequestId.current;
    setCatalogLoading(true);
    setCatalogError("");
    setCatalog(null);
    const { data, error } = await supabase.functions.invoke("exam-catalog", {
      body: { level, subject },
    });
    if (requestId !== catalogRequestId.current) return;
    if (error || data?.error) {
      const message = data?.error || error?.message || "De examenbank kon niet worden geladen.";
      setCatalogError(message);
      setCatalogLoading(false);
      return;
    }
    setCatalog(data as Catalog);
    setCatalogLoading(false);
    if (data?.warning) setCatalogError(data.warning);
  }, [level, subject]);

  useEffect(() => {
    if (profileReady && level && subject) void loadCatalog();
    return () => { catalogRequestId.current += 1; };
  }, [profileReady, level, subject, loadCatalog]);

  useEffect(() => {
    if (!topicCode && weakestDomain) setTopicCode(weakestDomain.code);
    if (topicCode && !domains.some((item) => item.code === topicCode)) setTopicCode(weakestDomain?.code || "");
  }, [weakestDomain, domains, topicCode]);

  const saveProfile = async (nextLevel: ExamLevel, nextSubject: string): Promise<boolean> => {
    if (!user) return false;
    const { error } = await db.from("exam_profiles").upsert({
      user_id: user.id, level: nextLevel, exam_year: 2027, selected_subjects: [nextSubject],
    }, { onConflict: "user_id" });
    if (error) {
      toast.error("Je examengegevens konden niet worden opgeslagen.");
      return false;
    }
    return true;
  };

  const chooseInitialLevel = async (nextLevel: ExamLevel) => {
    const havoExcludedSubjects = ["Grieks", "Latijn", "Wiskunde C"];
    const allowedSubjects = schoolSubjects.filter((name) => nextLevel !== "HAVO" || !havoExcludedSubjects.includes(name));
    const fallbackSubject = allowedSubjects[0] || "Biologie";
    const nextSubject = subject && (nextLevel !== "HAVO" || !havoExcludedSubjects.includes(subject))
      ? subject
      : fallbackSubject;
    if (!await saveProfile(nextLevel, nextSubject)) return;
    setLevel(nextLevel);
    setSubject(nextSubject);
  };

  const startSession = async (targetPaper?: ExamPaper) => {
    if (!user || !level || !subject || !catalog || starting) return;
    // Fullscreen must be requested synchronously from the user's start-button click.
    let fullscreenRequest: Promise<void> | null = null;
    if (targetPaper) {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        fullscreenRequest = document.documentElement.requestFullscreen();
      } else if (!document.fullscreenElement) {
        toast.error("Je browser ondersteunt geen volledige-schermmodus voor het examen.");
        return;
      }
    }
    setStarting(true);
    try {
      if (fullscreenRequest) await fullscreenRequest;
      const selectedDomain = selectedTopic
        ? findOfficialDomain([selectedTopicSection, selectedTopic].filter(Boolean).join(" "), domains)
        : null;
      const domain = targetPaper ? null : selectedDomain || (selectedTopic ? null : chosenDomain || weakestDomain);
      const topic = targetPaper ? "" : selectedTopic || domain?.title || weakestObservedTopic?.domain_title || "";
      const domainCode = targetPaper ? "MIX" : domain?.code || (selectedTopic
        ? normalized([selectedTopicSection, selectedTopic].filter(Boolean).join(" ")).replace(/\s+/g, "-")
        : selectedObservedTopic?.domain_code || weakestObservedTopic?.domain_code || "MIX");
      const keywords = domain?.keywords || [];
      let items: ExamItem[] = [];
      let examDurationMinutes: number | null = targetPaper?.duration_minutes ?? null;
      let coverDurationVerified = false;
      let officialTotalMaxPoints: number | null = targetPaper?.total_max_points ?? null;

      // Prefer the actual official cover page. AlleExamens also publishes an
      // "alles in één" bundle; the separate questions PDF can omit its cover.
      if (targetPaper) {
        // Try the matching combined official document first, then the
        // standalone question PDF. Some archive bundles are unavailable or
        // too large, while the separate paper may still contain the cover.
        const durationSources = [...new Set(
          [targetPaper.bundle_url, targetPaper.question_url].filter((value): value is string => Boolean(value))
        )];
        for (const coverUrl of durationSources) {
          const coverDuration = await readOfficialExamDuration(coverUrl);
          if (coverDuration) {
            examDurationMinutes = coverDuration;
            coverDurationVerified = true;
            break;
          }
        }
      }

      if (targetPaper && !targetPaper.marking_url) {
        throw new Error("Dit examen heeft geen gevonden officieel correctievoorschrift en kan daarom niet betrouwbaar worden afgenomen.");
      }

      if (subject === "Natuurkunde" && catalog.topic_questions?.length && !targetPaper) {
        const matching = catalog.topic_questions.filter((item) => {
          if (!topic) return true;
          if (selectedTopicSection && selectedTopic) {
            return normalized(item.section || "") === normalized(selectedTopicSection)
              && normalized(item.topic || "") === normalized(selectedTopic);
          }
          return matchesTopic(item, topic, keywords);
        });
        if (topic && !matching.length) {
          throw new Error("Voor dit subthema zijn geen bestaande examenopgaven gevonden. Kies een ander subthema; Grutto vult geen vragen aan.");
        }
        const selected = (topic ? matching : catalog.topic_questions).slice(0, 4);
        for (const sourceItem of selected) {
          const { data, error } = await supabase.functions.invoke("exam-coach", {
            body: { mode: "find", topic: topic || sourceItem.topic, question_url: sourceItem.source_url },
          });
          if (error || data?.error) continue;
          for (const question of (data?.questions || [])) {
            const questionDomain = question.domain || sourceItem.topic || topic || "Natuurkunde";
            const officialDomain = findOfficialDomain(questionDomain, domains);
            items.push({
              id: sourceItem.id + "-" + question.number,
              title: question.title,
              number: question.number,
              domain: officialDomain?.title || (selectedTopicSection && selectedTopic
                ? selectedTopicSection + " · " + selectedTopic
                : questionDomain),
              domainCode: officialDomain?.code || (domainCode === "MIX" ? normalized(questionDomain).replace(/\s+/g, "-") : domainCode),
              maxPoints: question.max_points,
              page: question.page,
              crop: question.crop || null,
              questionUrl: sourceItem.source_url,
              markingUrl: data?.marking_url || null,
              sourceName: sourceItem.source_name,
              paperTitle: sourceItem.title,
              reason: sourceItem.topic,
              scoreBasis: question.score_basis || "none",
            });
          }
          if (items.length >= 8) break;
        }
      } else {
        if (subject === "Biologie" && selectedTopic && !targetPaper) {
          const themedResources = (catalog.theme_resources || []).filter((resource) =>
            normalized(resource.title) === normalized(selectedTopic)
            && (!selectedTopicSection || normalized(resource.topic || "") === normalized(selectedTopicSection))
          ).slice(0, 3);
          for (const resource of themedResources) {
            const { data, error } = await supabase.functions.invoke("exam-coach", {
              body: { mode: "find", topic: selectedTopic, question_url: resource.source_url },
            });
            if (error || data?.error) continue;
            for (const question of (data?.questions || [])) {
              const questionDomain = question.domain || selectedTopic;
              const officialDomain = findOfficialDomain(questionDomain, domains)
                || findOfficialDomain(selectedTopic, domains);
              items.push({
                id: resource.id + "-" + question.number,
                title: question.title,
                number: question.number,
                domain: officialDomain?.title || (selectedTopicSection
                  ? selectedTopicSection + " · " + selectedTopic
                  : questionDomain),
                domainCode: officialDomain?.code || domainCode,
                maxPoints: question.max_points,
                page: question.page,
                crop: question.crop || null,
                questionUrl: resource.source_url,
                markingUrl: data?.marking_url || null,
                sourceName: resource.source_name,
                paperTitle: resource.title,
                reason: "Bestaande thematoets van Biologiepagina",
                scoreBasis: question.score_basis || "none",
              });
            }
            if (items.length >= 8) break;
          }
        }
        const hasDirectBiologyTopicSource = subject === "Biologie" && Boolean(selectedTopic)
          && (catalog.theme_resources || []).some((resource) =>
            normalized(resource.title) === normalized(selectedTopic)
            && (!selectedTopicSection || normalized(resource.topic || "") === normalized(selectedTopicSection))
          );
        const papers = targetPaper
          ? [targetPaper]
          : hasDirectBiologyTopicSource
            ? []
            : (catalog.papers || []).filter((paper) => paper.question_url);
        const selectedPapers = targetPaper ? papers : papers.slice(0, 2);
        for (const paper of selectedPapers) {
          const { data, error } = await supabase.functions.invoke("exam-coach", {
            body: {
              mode: "find",
              topic: topic,
              question_url: paper.question_url,
              marking_url: paper.marking_url,
              duration_url: targetPaper?.bundle_url || "",
            },
          });
          if (error || data?.error) continue;
          if (targetPaper && !coverDurationVerified && data?.duration_minutes) examDurationMinutes = data.duration_minutes;
          if (targetPaper && data?.total_max_points) officialTotalMaxPoints = data.total_max_points;
          for (const question of (data?.questions || [])) {
            const questionDomain = question.domain || topic || subject;
            const officialDomain = findOfficialDomain(questionDomain, domains);
            items.push({
              id: paper.id + "-" + question.number,
              title: question.title,
              number: question.number,
              domain: officialDomain?.title || questionDomain,
              domainCode: officialDomain?.code || (domainCode === "MIX" ? normalized(questionDomain).replace(/\s+/g, "-") : domainCode),
              maxPoints: question.max_points,
              page: question.page,
              crop: question.crop || null,
              questionUrl: paper.question_url as string,
              markingUrl: paper.marking_url,
              sourceName: paper.source_name,
              paperTitle: sourceTitle(paper),
              reason: question.reason,
              scoreBasis: question.score_basis || "none",
            });
          }
          if (!targetPaper && items.length >= 10) break;
        }
      }

      if (!items.length) {
        throw new Error("Voor deze selectie zijn geen bestaande vraagonderdelen betrouwbaar herkend. Grutto genereert geen examenvragen.");
      }

      if (targetPaper) {
        const unknownScores = items.filter((item) => item.maxPoints === null || item.maxPoints === undefined || !Number.isFinite(Number(item.maxPoints)) || Number(item.maxPoints) <= 0);
        if (unknownScores.length) {
          throw new Error("Het officiële correctievoorschrift kon niet voor alle vraagonderdelen worden gekoppeld. Dit examen is nog niet geschikt voor een volledige cijferberekening.");
        }
        if (!examDurationMinutes) {
          throw new Error("De officiële examenduur kon niet betrouwbaar uit het voorblad worden vastgesteld. Dit examen start niet met een gegokte timer.");
        }
        if (officialTotalMaxPoints === null || !Number.isFinite(Number(officialTotalMaxPoints)) || officialTotalMaxPoints <= 0) {
          throw new Error("Het totaal aantal officiële scorepunten kon niet betrouwbaar worden vastgesteld. Dit examen start niet als de volledigheid van de vragenlijst onzeker is.");
        }
        const calculatedMaximum = items.reduce((sum, item) => sum + Number(item.maxPoints || 0), 0);
        if (Math.abs(calculatedMaximum - officialTotalMaxPoints) > 0.01) {
          throw new Error(`De herkende vragen tellen op tot ${calculatedMaximum} punten, terwijl het officiële examen ${officialTotalMaxPoints} punten vermeldt. Het examen wordt niet gestart met een onvolledige vragenlijst.`);
        }
      }

      const sessionMode = targetPaper ? "full" : "practice";
      const title = targetPaper ? sourceTitle(targetPaper) + " · Volledig oefenexamen" : makeSessionTitle(subject, topic, "practice");
      const initialAnswers: SessionAnswers = targetPaper ? {
        __meta: {
          durationMinutes: examDurationMinutes,
          officialTotalMaxPoints,
          normingUrl: targetPaper.norming_url || null,
        },
      } : {};
      const { data: saved, error } = await db.from("exam_sessions").insert({
        user_id: user.id, level, subject, title, mode: sessionMode, topic_code: domainCode,
        topic_title: topic, source_name: items[0]?.sourceName, items, answers: initialAnswers, status: "active",
      }).select("*").single();
      if (error) throw error;
      await saveProfile(level, subject);
      setActiveSession(saved as SessionRow);
      setSessions((previous) => [saved as SessionRow, ...previous.filter((row) => row.id !== saved.id)]);
      toast.success(targetPaper
        ? "Het volledige examen is gestart. De timer loopt; feedback volgt pas na inleveren."
        : items.length + " bestaande oefenopgaven klaargezet.");
    } catch (error: any) {
      if (targetPaper && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      toast.error(error?.message || "De oefensessie kon niet worden gestart.");
    } finally {
      setStarting(false);
    }
  };

  const resumeSession = async (session: SessionRow) => {
    const { data, error } = await db.from("exam_sessions").select("*").eq("id", session.id).single();
    if (error || !data) {
      toast.error("Deze sessie kon niet worden geopend.");
      return;
    }
    setActiveSession(data as SessionRow);
  };

  const finishSession = async (payload?: { answers?: SessionAnswers; result?: any }) => {
    if (!activeSession) return;
    const result = payload?.result;
    const answers = payload?.answers || activeSession.answers || {};
    const update: any = {
      status: "completed",
      completed_at: new Date().toISOString(),
      answers,
    };
    if (result) {
      update.earned_points = result.earned_points;
      update.total_points = result.total_points;
    }
    const { error } = await db.from("exam_sessions").update(update).eq("id", activeSession.id);
    if (error) {
      toast.error("De sessie kon niet veilig worden afgerond en opgeslagen.");
      return false;
    }
    const completed = { ...activeSession, ...update } as SessionRow;
    setSessions((rows) => [completed, ...rows.filter((row) => row.id !== activeSession.id)]);
    if (!result) {
      setActiveSession(null);
      toast.success("Oefensessie opgeslagen.");
      return true;
    }

    setActiveSession(completed);
    const itemMap = new Map((activeSession.items || []).map((item) => [item.id, item]));
    const progressDomains = domainCatalogue.filter((domain: any) =>
      domain.level === activeSession.level
      && domain.subject === activeSession.subject
      && !["M", "O", "P", "B", "C", "D"].includes(domain.code)
    );
    const grouped = new Map<string, { title: string; earned: number; total: number; attempts: number }>();
    (result.results || []).forEach((row: any) => {
      const item = itemMap.get(row.id);
      if (!item || row.score == null || row.max_points == null) return;
      const officialDomain = findOfficialDomain(item.domain || "", progressDomains)
        || progressDomains.find((domain: any) => domain.code === item.domainCode);
      const domainCode = officialDomain?.code || item.domainCode;
      if (!domainCode) return;
      const title = officialDomain?.title || item.domain || domainCode;
      const previous = grouped.get(domainCode) || { title, earned: 0, total: 0, attempts: 0 };
      previous.earned += Number(row.score);
      previous.total += Number(row.max_points);
      previous.attempts += 1;
      grouped.set(domainCode, previous);
    });
    let progressFailed = false;
    for (const [domainCode, aggregate] of grouped) {
      const existing = await db.from("exam_progress").select("*")
        .eq("user_id", activeSession.user_id).eq("level", activeSession.level)
        .eq("subject", activeSession.subject).eq("domain_code", domainCode).maybeSingle();
      const previous = existing.data || {};
      const { error: progressError } = await db.from("exam_progress").upsert({
        user_id: activeSession.user_id,
        level: activeSession.level,
        subject: activeSession.subject,
        domain_code: domainCode,
        domain_title: aggregate.title,
        attempts: Number(previous.attempts || 0) + aggregate.attempts,
        scored_attempts: Number(previous.scored_attempts || 0) + aggregate.attempts,
        earned_points: Number(previous.earned_points || 0) + aggregate.earned,
        total_points: Number(previous.total_points || 0) + aggregate.total,
        last_practiced_at: new Date().toISOString(),
      }, { onConflict: "user_id,level,subject,domain_code" });
      if (progressError) progressFailed = true;
    }
    const { data: refreshedProgress } = await db.from("exam_progress").select("*").eq("user_id", activeSession.user_id);
    if (refreshedProgress) setProgressRows(refreshedProgress);
    if (progressFailed) toast.error("Het cijfer is opgeslagen, maar een deel van je onderwerpvoortgang kon niet worden bijgewerkt.");
    if (result.grade != null) {
      toast.success(`Examen nagekeken: ${Number(result.earned_points).toFixed(1)} / ${Number(result.total_points).toFixed(1)} punten · cijfer ${Number(result.grade).toFixed(1)}.`);
    } else {
      toast.warning("De puntenscore is opgeslagen. Er is geen verifieerbare officiële N-term gevonden; daarom is geen cijfer verzonnen.");
    }
    return true;
  };

  if (!profileReady) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Je examengegevens worden geladen…
      </div>
    );
  }

  if (!level) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center">
        <Card className="w-full overflow-hidden rounded-2xl">
          <CardContent className="p-7 text-center md:p-9">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <GraduationCap className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-semibold">Doe je HAVO of VWO?</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Grutto gebruikt je niveau om de juiste examens en examenstof te laden. In je Magister-import is nog geen eenduidig niveau gevonden.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button className="h-12 rounded-xl" onClick={() => void chooseInitialLevel("HAVO")}>HAVO</Button>
              <Button variant="outline" className="h-12 rounded-xl" onClick={() => void chooseInitialLevel("VWO")}>VWO</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (activeSession) {
    return <ExamSessionRunner
      session={activeSession}
      onClose={() => setActiveSession(null)}
      onFinish={finishSession}
      onUpdated={(next) => {
        setActiveSession(next);
        setSessions((rows) => rows.map((row) => row.id === next.id ? next : row));
        if (next.mode !== "full") {
          void db.from("exam_progress").select("*").eq("user_id", user?.id).then(({ data }) => setProgressRows(data || []));
        }
      }}
    />;
  }

  const subjectOptions = [...new Set([...schoolSubjects, ...EXAM_SUBJECT_OPTIONS])].filter((name) => level !== "HAVO" || !["Grieks", "Latijn", "Wiskunde C"].includes(name));
  const recommendation = activeSessionCandidate
    ? "Je hebt een oefensessie openstaan. Ga verder waar je gebleven was."
    : selectedTopic
      ? "Je oefent uitsluitend met bestaande opgaven over " + (selectedTopicSection ? selectedTopicSection + " · " : "") + selectedTopic + "."
      : weakestDomain
        ? activeProgress.some((row) => row.domain_code === weakestDomain.code && Number(row.total_points) > 0)
          ? "Je laagste score is bij " + weakestDomain.title + "."
          : "Start met " + weakestDomain.title + "."
        : weakestObservedTopic
          ? "Je zwakste onderwerp is " + weakestObservedTopic.domain_title + "."
          : "Kies een thema of start met een gerichte oefenmix.";
  const fullExamPaper = (catalog?.papers || []).find((paper) => Boolean(paper.question_url && paper.marking_url));

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <GraduationCap className="h-4 w-4" /> Ontdekken <span>/</span> Examentraining
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Examentraining</h1>
          <p className="mt-1 text-muted-foreground">Oefen met originele examenopgaven en bestaande uitwerkingenmodellen. Bij volledige examens rekent Grutto je eindcijfer uit; bij gerichte oefening krijg je direct een beoordeling en uitleg.</p>
        </div>
        <Badge variant="outline" className="gap-1.5 rounded-full px-3 py-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" /> Opgaven uit controleerbare bronnen
        </Badge>
      </div>

      <Card className="overflow-hidden rounded-2xl border">
        <CardContent className="p-5 md:p-7">
          <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-end">
            <div className="space-y-4">
              <div>
                <div className="mb-1 flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Target className="h-4 w-4" /> Jouw examen
                </div>
                <h2 className="text-xl font-semibold">Waar wil je mee oefenen?</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm">
                  <span className="text-muted-foreground">Niveau{levelFromMagister ? " · Magister" : ""}</span>
                  <select value={level} disabled={levelFromMagister} onChange={(event) => {
                    const value = event.target.value as ExamLevel | "";
                    setLevel(value);
                    setSelectedTopic("");
                    setSelectedTopicSection("");
                    const nextSubject = value === "HAVO" && ["Grieks", "Latijn", "Wiskunde C"].includes(subject) ? "Biologie" : subject || "Biologie";
                    if (nextSubject !== subject) setSubject(nextSubject);
                    if (value) void saveProfile(value, nextSubject);
                  }} className="h-11 w-full rounded-xl border border-input bg-background px-3">
                    <option value="">Kies niveau</option>
                    <option value="HAVO">Havo</option>
                    <option value="VWO">Vwo</option>
                  </select>
                </label>
                <label className="space-y-1.5 text-sm">
                  <span className="text-muted-foreground">Vak</span>
                  <select value={subject} onChange={(event) => {
                    const value = normalizeExamSubject(event.target.value);
                    setSubject(value);
                    setSelectedTopic("");
                    setSelectedTopicSection("");
                    if (level) void saveProfile(level, value);
                  }} className="h-11 w-full rounded-xl border border-input bg-background px-3">
                    {subjectOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <BookOpen className="h-4 w-4" />
              Examenjaar 2027
            </div>
          </div>
          <div className="mt-6 grid gap-4 rounded-xl bg-muted/50 p-4 md:grid-cols-[1fr_auto] md:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="h-4 w-4 text-primary" /> Aanbevolen voor jou</div>
              <p className="text-sm text-muted-foreground">{recommendation}</p>
              {catalogLoading && <p className="text-xs text-muted-foreground">Examenmateriaal wordt op de achtergrond klaargezet…</p>}
              {catalogError && <p className="text-xs text-amber-600">{catalogError}</p>}
            </div>
            <Button
              size="lg"
              className="h-12 min-w-[230px] rounded-xl px-6"
              disabled={!level || !subject || catalogLoading || !catalog || starting}
              onClick={() => activeSessionCandidate ? void resumeSession(activeSessionCandidate) : void startSession()}
            >
              {(catalogLoading || starting) ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
              {activeSessionCandidate ? "Ga verder met oefenen" : starting ? "Opgaven samenstellen…" : "Start aanbevolen oefening"}
            </Button>
          </div>
          {!catalogLoading && !catalog && level && subject && (
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => void loadCatalog()}><RotateCcw className="mr-2 h-3.5 w-3.5" /> Materiaal opnieuw laden</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        {([
          ["today", "Voor jou"],
          ["topics", "Thema's en subthema's"],
        ] as const).map(([id, label]) => (
          <Button key={id} size="sm" variant={activeTab === id ? "default" : "outline"} className="rounded-full" onClick={() => setActiveTab(id)}>{label}</Button>
        ))}
      </div>

      <Card className="overflow-hidden rounded-2xl border">
        <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold"><Clock3 className="h-4 w-4 text-primary" /> Volledig oefenexamen</div>
            <p className="max-w-2xl text-sm text-muted-foreground">Maak één compleet centraal examen onder tijdsdruk. Geen hints, feedback of nakijken tussendoor. Je antwoorden worden automatisch opgeslagen; na inleveren berekent Grutto je punten en cijfer met de beschikbare officiële normering.</p>
            {!catalogLoading && catalog && !fullExamPaper && <p className="text-xs text-amber-600">Er is voor dit vak momenteel geen examen gevonden met een gekoppeld officieel correctievoorschrift.</p>}
            {catalogLoading && <p className="text-xs text-muted-foreground">Beschikbaar examenmateriaal wordt op de achtergrond gecontroleerd…</p>}
          </div>
          <Button size="lg" className="h-12 shrink-0 rounded-xl px-6" disabled={!fullExamPaper || catalogLoading || starting} onClick={() => fullExamPaper && void startSession(fullExamPaper)}>
            {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
            Start volledig examen
          </Button>
        </CardContent>
      </Card>

      {activeTab === "today" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="rounded-2xl">
            <CardContent className="p-5">
              <div className="mb-3 flex items-center gap-2 font-semibold"><Target className="h-4 w-4 text-primary" /> Jouw voortgang</div>
              {activeProgress.length ? (
                <div className="space-y-4">
                  {[...activeProgress].sort((a, b) => new Date(b.last_practiced_at || b.updated_at).getTime() - new Date(a.last_practiced_at || a.updated_at).getTime()).slice(0, 7).map((row) => {
                    const total = Number(row.total_points || 0);
                    const earned = Number(row.earned_points || 0);
                    const percent = total > 0 ? Math.round((earned / total) * 100) : 0;
                    return <div key={row.domain_code} className="space-y-1.5">
                      <div className="flex justify-between gap-3 text-sm"><span>{row.domain_title || row.domain_code}</span><span className="text-muted-foreground">{total > 0 ? percent + "%" : Number(row.attempts || 0) + " keer geoefend"}</span></div>
                      <Progress value={percent} className="h-2" />
                    </div>;
                  })}
                </div>
              ) : (
                <div className="py-4 text-sm text-muted-foreground">
                  Je voortgang wordt zichtbaar zodra je je eerste echte examenopgaven hebt gemaakt en laten nakijken.
                </div>
              )}
            </CardContent>
          </Card>
          <Card className="rounded-2xl">
            <CardContent className="p-5">
              <div className="mb-3 flex items-center gap-2 font-semibold"><Clock3 className="h-4 w-4 text-primary" /> Verder met je voorbereiding</div>
              {sessions.length ? (
                <div className="space-y-3">
                  {sessions.slice(0, 4).map((session) => (
                    <button key={session.id} onClick={() => void resumeSession(session)} className="flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted/50">
                      <span className="min-w-0"><span className="block truncate text-sm font-medium">{session.title}</span><span className="text-xs text-muted-foreground">{new Date(session.updated_at).toLocaleDateString("nl-NL")} · {session.items?.length || 0} opgaven</span></span>
                      <Badge variant={session.status === "active" ? "default" : "secondary"}>{session.status === "active" ? "Open" : "Afgerond"}</Badge>
                    </button>
                  ))}
                </div>
              ) : <p className="py-4 text-sm text-muted-foreground">Je eerste oefensessie komt hier te staan, inclusief de vragen die je al hebt gemaakt.</p>}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "topics" && (
        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <h2 className="mb-1 font-semibold">Examenstof 2027</h2>
            <p className="mb-4 text-sm text-muted-foreground">Kies een syllabusdomein, thema of concreet subthema. Grutto zoekt alleen bestaande bronopgaven die aantoonbaar bij je selectie passen, voor SE-voorbereiding en gerichte CE-oefening.</p>
            {domains.length ? (
              <>
              <div className="grid gap-2 sm:grid-cols-2">
                {domains.map((domain) => {
                  const row = activeProgress.find((item) => item.domain_code === domain.code);
                  const attempts = Number(row?.attempts || 0);
                  const total = Number(row?.total_points || 0);
                  const percent = total > 0 ? Math.round((Number(row?.earned_points || 0) / total) * 100) : null;
                  return <button key={domain.code} onClick={() => {
                    setTopicCode(domain.code);
                    setSelectedTopic("");
                    setSelectedTopicSection("");
                    setActiveTab("today");
                  }} className={"rounded-xl border p-3 text-left transition-colors hover:bg-muted/50 " + (topicCode === domain.code ? "border-primary bg-primary/5" : "")}>
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{domain.code} · {domain.title}</span>{percent !== null && <Badge variant="outline">{percent}%</Badge>}</div>
                    <p className="mt-1 text-xs text-muted-foreground">{attempts ? attempts + " nakijkmomenten" : "Nog niet geoefend"}</p>
                  </button>;
                })}
              </div>
              {observedProgress.length > 0 && <div className="space-y-2 pt-4">
                <div><h3 className="font-semibold">Jouw geoefende thema's</h3><p className="text-xs text-muted-foreground">Voortgang uit je daadwerkelijke oefenantwoorden.</p></div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {observedProgress.map((row) => {
                    const total = Number(row.total_points || 0);
                    const percent = total > 0 ? Math.round(Number(row.earned_points || 0) / total * 100) : null;
                    return <button key={row.domain_code} type="button" onClick={() => {
                      const parts = String(row.domain_title || row.domain_code).split(" · ");
                      if (parts.length > 1) {
                        setSelectedTopic(parts.slice(1).join(" · "));
                        setSelectedTopicSection(parts[0]);
                      } else {
                        setSelectedTopic(parts[0]);
                        setSelectedTopicSection("");
                      }
                      setActiveTab("today");
                    }} className="rounded-xl border p-3 text-left transition-colors hover:bg-muted/50">
                      <div className="flex items-center justify-between gap-2"><span className="font-medium">{row.domain_title || row.domain_code}</span>{percent !== null && <Badge variant="outline">{percent}%</Badge>}</div>
                      <p className="mt-1 text-xs text-muted-foreground">{row.attempts} nakijkmomenten · {total > 0 ? Number(row.earned_points).toFixed(1) + " / " + total.toFixed(1) + " punten" : "nog geen puntenscore"}</p>
                    </button>;
                  })}
                </div>
              </div>}
              </>
            ) : activeProgress.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {activeProgress.map((row) => <button key={row.domain_code} type="button" onClick={() => { setSelectedTopic(row.domain_title || row.domain_code); setSelectedTopicSection(""); setActiveTab("today"); }} className="rounded-xl border p-3 text-left hover:bg-muted/50">
                  <div className="font-medium">{row.domain_title || row.domain_code}</div>
                  <p className="mt-1 text-xs text-muted-foreground">{row.attempts} keer geoefend · {Number(row.total_points) > 0 ? Math.round(Number(row.earned_points) / Number(row.total_points) * 100) + "% punten" : "nog geen officiële puntenscore"}</p>
                </button>)}
              </div>
            ) : <p className="text-sm text-muted-foreground">De officiële examens zijn beschikbaar. Zodra je echte examenvragen maakt, bouwt Grutto automatisch jouw onderwerpenoverzicht en voortgang op.</p>}
            {sourceTopics.length > 0 && <div className="mt-5 space-y-3">
              <div><h3 className="font-semibold">Thema's van de gratis examenbronnen</h3><p className="text-xs text-muted-foreground">Kies een concreet deelonderwerp. Grutto zoekt daarna originele examenvragen die hierbij passen.</p></div>
              <div className="space-y-2">
                {topicGroups.map(([group, topics]) => (
                  <div key={group} className="overflow-hidden rounded-xl border">
                    <button type="button" onClick={() => setExpandedTopicGroup(expandedTopicGroup === group ? null : group)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-muted/40">
                      <span className="font-medium">{group}</span>
                      <span className="text-xs text-muted-foreground">{topics.length} subthema's · {expandedTopicGroup === group ? "−" : "+"}</span>
                    </button>
                    {expandedTopicGroup === group && <div className="flex flex-wrap gap-2 border-t p-3">
                      {topics.map((topic) => <Button key={topic.section + topic.topic} type="button" size="sm" variant={selectedTopic === topic.topic && selectedTopicSection === topic.section ? "default" : "outline"} className="rounded-full" onClick={() => { setSelectedTopic(topic.topic); setSelectedTopicSection(topic.section); }}>{topic.topic}</Button>)}
                    </div>}
                  </div>
                ))}
              </div>
              {selectedTopic && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
                <p className="text-sm">Geselecteerd: <strong>{selectedTopicSection ? selectedTopicSection + " · " : ""}{selectedTopic}</strong></p>
                <Button size="sm" className="rounded-full" disabled={starting || catalogLoading} onClick={() => void startSession()}><Play className="mr-2 h-3.5 w-3.5" /> Oefen dit subthema</Button>
              </div>}
            </div>}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <select value={topicCode} onChange={(event) => setTopicCode(event.target.value)} className="h-10 min-w-56 rounded-xl border border-input bg-background px-3 text-sm">
                {domains.map((domain) => <option key={domain.code} value={domain.code}>{domain.code} · {domain.title}</option>)}
              </select>
              <span className="text-xs text-muted-foreground">De startknop gebruikt dit onderwerp als focus.</span>
            </div>
          </CardContent>
        </Card>
      )}


    </div>
  );
}


function ExamSessionRunner({
  session, onClose, onFinish, onUpdated,
}: {
  session: SessionRow;
  onClose: () => void;
  onFinish: (payload?: { answers?: SessionAnswers; result?: any }) => Promise<boolean | void> | boolean | void;
  onUpdated: (session: SessionRow) => void;
}) {
  const isFullExam = session.mode === "full";
  const items = session.items || [];
  const initialIndex = Number(session.answers?.__meta?.currentIndex ?? 0);
  const [index, setIndex] = useState(() => Math.max(0, Math.min(Math.max(0, items.length - 1), Number.isFinite(initialIndex) ? initialIndex : 0)));
  const [answer, setAnswer] = useState(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.answer || "");
  const [studentQuestion, setStudentQuestion] = useState(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.question || "");
  const [questionResponse, setQuestionResponse] = useState(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.questionResponse || "");
  const [review, setReview] = useState<ExamReview | null>(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.review || null);
  const [checking, setChecking] = useState(false);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [askingQuestion, setAskingQuestion] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [examResult, setExamResult] = useState<any>(session.answers?.__meta?.examResult || null);
  const [remainingSeconds, setRemainingSeconds] = useState(() => {
    const duration = Number(session.answers?.__meta?.durationMinutes || 0);
    if (!duration) return 0;
    const started = new Date(session.started_at).getTime();
    return Math.max(0, Math.ceil((started + duration * 60_000 - Date.now()) / 1000));
  });
  const [fullscreenLost, setFullscreenLost] = useState(() => isFullExam && !document.fullscreenElement);
  const answersRef = useRef<SessionAnswers>(session.answers || {});
  const photoInputRef = useRef<HTMLInputElement>(null);
  const autoSubmitRef = useRef(false);
  const expiryTriggeredRef = useRef(false);
  const item = items[index];
  const saved = item ? answersRef.current?.[item.id] || session.answers?.[item.id] : undefined;
  const reviewAttempts = Math.max(0, Number(saved?.reviewAttempts ?? (saved?.review ? 1 : 0)));
  const hasSameReviewedAnswer = Boolean(saved?.review) && (saved?.answer || "") === answer;
  const reviewLimitReached = reviewAttempts >= 2;
  const durationMinutes = Number(session.answers?.__meta?.durationMinutes || 0);

  useEffect(() => {
    answersRef.current = session.answers || {};
  }, [session.id, session.answers]);

  useEffect(() => {
    setAnswer(saved?.answer || "");
    setStudentQuestion(saved?.question || "");
    setQuestionResponse(saved?.questionResponse || "");
    setReview(saved?.review || null);
  }, [item?.id, saved?.answer, saved?.question, saved?.questionResponse, saved?.review]);

  const persistCurrent = async (
    nextAnswer: string,
    nextQuestion: string,
    nextReview: ExamReview | null,
    nextIndex = index,
    notify = true,
    nextQuestionResponse = questionResponse,
    nextReviewAttempts = Number(saved?.reviewAttempts ?? (saved?.review ? 1 : 0)),
    nextAnswerImageSubmitted = saved?.answerImageSubmitted ?? false,
  ) => {
    if (!item) return false;
    const answers: SessionAnswers = {
      ...(answersRef.current || {}),
      [item.id]: {
        answer: nextAnswer,
        question: nextQuestion || undefined,
        questionResponse: nextQuestionResponse || undefined,
        review: nextReview || undefined,
        reviewAttempts: nextReviewAttempts,
        answerImageSubmitted: nextAnswerImageSubmitted,
      },
      __meta: {
        ...(answersRef.current?.__meta || {}),
        currentIndex: nextIndex,
      },
    };
    answersRef.current = answers;
    const { error } = await db.from("exam_sessions").update({ answers }).eq("id", session.id);
    if (error) {
      toast.error("Je antwoord kon niet worden opgeslagen.");
      return false;
    }
    if (notify) onUpdated({ ...session, answers });
    return true;
  };
  const persistCurrentRef = useRef(persistCurrent);
  useEffect(() => { persistCurrentRef.current = persistCurrent; });

  // In an exam, saving is automatic and never triggers feedback.
  useEffect(() => {
    if (!isFullExam || !item || examResult || session.status === "completed") return;
    const timeout = window.setTimeout(() => {
      void persistCurrentRef.current(answer, "", null, index, true);
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [answer, index, isFullExam, examResult, item?.id]);

  const checkAnswer = async (answerImageDataUrl?: string) => {
    if (!item || checking || isFullExam) return;
    if (!answer.trim() && !answerImageDataUrl) {
      toast.error("Schrijf je antwoord of voeg een foto van je uitwerking toe.");
      return;
    }
    const previousAttempts = Math.max(0, Number(saved?.reviewAttempts ?? (saved?.review ? 1 : 0)));
    if (previousAttempts >= 2) {
      toast.error("Deze opgave is al twee keer nagekeken. Je kunt nog maar één keer opnieuw laten nakijken.");
      return;
    }
    if (saved?.review && (saved.answer || "") === answer && !answerImageDataUrl) {
      toast.info("Deze versie van je antwoord is al nagekeken. Pas je antwoord aan voor de enige herbeoordeling.");
      return;
    }
    const nextReviewAttempts = previousAttempts + 1;
    setChecking(true);
    try {
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: "review",
          question_url: item.questionUrl,
          marking_url: item.markingUrl,
          question_number: item.number,
          question_title: item.title,
          topic: item.domain,
          student_answer: answer,
          student_answer_image: answerImageDataUrl || undefined,
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Nakijken mislukt.");
      const nextReview = data as ExamReview;
      setReview(nextReview);
      setStudentQuestion("");
      setQuestionResponse("");
      const savedOk = await persistCurrent(
        answer, "", nextReview, index, false, "", nextReviewAttempts, Boolean(answerImageDataUrl),
      );
      if (!savedOk) return;

      const progressDomains = examDomainSeeds.filter((domain) =>
        domain.level === session.level
        && domain.subject === session.subject
        && !["M", "O", "P", "B", "C", "D"].includes(domain.code)
      );
      const officialDomain = findOfficialDomain(item.domain || "", progressDomains)
        || progressDomains.find((domain) => domain.code === item.domainCode);
      const trackedDomainCode = officialDomain?.code || item.domainCode;
      const trackedDomainTitle = officialDomain?.title || item.domain || trackedDomainCode;
      if (trackedDomainCode) {
        const existing = await db.from("exam_progress").select("*")
          .eq("user_id", session.user_id).eq("level", session.level)
          .eq("subject", session.subject).eq("domain_code", trackedDomainCode).maybeSingle();
        if (existing.error) throw existing.error;
        const previous = existing.data || {};
        const hasNewScore = nextReview.score != null && nextReview.max_points != null;
        const earned = Number(previous.earned_points || 0)
          + (hasNewScore ? Number(nextReview.score) : 0);
        const total = Number(previous.total_points || 0)
          + (hasNewScore ? Number(nextReview.max_points) : 0);
        const scoredAttempts = Number(previous.scored_attempts || 0) + (hasNewScore ? 1 : 0);
        const { error: progressError } = await db.from("exam_progress").upsert({
          user_id: session.user_id,
          level: session.level,
          subject: session.subject,
          domain_code: trackedDomainCode,
          domain_title: trackedDomainTitle,
          attempts: Number(previous.attempts || 0) + 1,
          scored_attempts: scoredAttempts,
          earned_points: earned,
          total_points: total,
          last_practiced_at: new Date().toISOString(),
        }, { onConflict: "user_id,level,subject,domain_code" });
        if (progressError) {
          console.error("Examenvoortgang bijwerken mislukt:", progressError);
          toast.error("Je antwoord is opgeslagen, maar je vaardigheidsvoortgang kon niet worden bijgewerkt.");
        }
      }
      onUpdated({
        ...session,
        answers: answersRef.current || {
          ...(session.answers || {}),
          [item.id]: {
            answer, review: nextReview, reviewAttempts: nextReviewAttempts,
            answerImageSubmitted: Boolean(answerImageDataUrl),
          },
        },
      });
      toast.success(nextReviewAttempts === 1
        ? "Je antwoord is nagekeken. Je kunt het nog één keer aanpassen en opnieuw laten nakijken."
        : "Je antwoord is opnieuw nagekeken. Het maximum van twee beoordelingen is bereikt.");
    } catch (error: any) {
      toast.error(error?.message || "Nakijken is niet gelukt.");
    } finally {
      setChecking(false);
    }
  };

  const handleAnswerPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (reviewLimitReached || checking || photoProcessing) {
      toast.error("Voor deze opgave zijn de twee beoordelingsmomenten al gebruikt.");
      return;
    }
    setPhotoProcessing(true);
    try {
      const dataUrl = await answerPhotoToDataUrl(file);
      await checkAnswer(dataUrl);
    } catch (error: any) {
      toast.error(error?.message || "De foto kon niet worden verwerkt.");
    } finally {
      setPhotoProcessing(false);
    }
  };

  const askAboutQuestion = async () => {
    if (!item || isFullExam || askingQuestion || !review || !answer.trim()) {
      toast.error("Dien eerst je antwoord in en laat het nakijken.");
      return;
    }
    if (!studentQuestion.trim()) {
      toast.error("Typ eerst je vraag over de opgave.");
      return;
    }
    setAskingQuestion(true);
    try {
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: "explain",
          question_url: item.questionUrl,
          marking_url: item.markingUrl,
          question_number: item.number,
          question_title: item.title,
          topic: item.domain,
          student_answer: answer,
          student_question: studentQuestion,
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Je vraag kon niet worden beantwoord.");
      const responseText = String(data?.explanation || data?.verdict || "").trim();
      if (!responseText) throw new Error("Grutto kon geen uitleg uit de beschikbare bron samenstellen.");
      const savedOk = await persistCurrent(answer, studentQuestion, review, index, false, responseText);
      if (!savedOk) return;
      setQuestionResponse(responseText);
      onUpdated({ ...session, answers: answersRef.current || session.answers });
      toast.success("Grutto heeft je vraag over de opgave beantwoord.");
    } catch (error: any) {
      toast.error(error?.message || "Je vraag kon niet worden beantwoord.");
    } finally {
      setAskingQuestion(false);
    }
  };

  const finishFullExam = async (timeExpired = false) => {
    if (!isFullExam || submitting || examResult || autoSubmitRef.current) return;
    autoSubmitRef.current = true;
    setSubmitting(true);
    try {
      let finalAnswers: SessionAnswers = { ...(answersRef.current || {}) };
      if (item) {
        finalAnswers[item.id] = { answer, question: undefined, review: undefined };
      }
      finalAnswers.__meta = {
        ...(finalAnswers.__meta || {}),
        currentIndex: index,
        durationMinutes,
      };
      answersRef.current = finalAnswers;
      const { error: saveError } = await db.from("exam_sessions").update({ answers: finalAnswers }).eq("id", session.id);
      if (saveError) throw new Error("De laatste antwoorden konden niet worden opgeslagen. Probeer opnieuw in te leveren.");

      const firstItem = items[0];
      if (!firstItem?.markingUrl) throw new Error("Het officiële correctievoorschrift ontbreekt; het examen kan niet betrouwbaar worden nagekeken.");
      const payloadItems = items.map((examItem) => ({
        id: examItem.id,
        number: examItem.number,
        title: examItem.title,
        domain: examItem.domain,
        max_points: examItem.maxPoints,
        answer: finalAnswers[examItem.id]?.answer || "",
      }));
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: "grade-exam",
          question_url: firstItem.questionUrl,
          marking_url: firstItem.markingUrl,
          norming_url: finalAnswers.__meta?.normingUrl || null,
          use_standard_n_term: true,
          items: payloadItems,
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Het examen kon niet worden nagekeken.");
      const result = data as any;
      const savedAnswers: SessionAnswers = {
        ...finalAnswers,
        __meta: { ...(finalAnswers.__meta || {}), examResult: result },
      };
      answersRef.current = savedAnswers;
      const finished = await onFinish({ answers: savedAnswers, result });
      if (finished === false) throw new Error("Het resultaat kon niet worden opgeslagen.");
      setExamResult(result);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      if (timeExpired) toast.info("De examentijd is verstreken. Je antwoorden zijn ingeleverd.");
    } catch (error: any) {
      autoSubmitRef.current = false;
      toast.error(error?.message || "Inleveren is niet gelukt. Je antwoorden blijven opgeslagen; probeer opnieuw.");
    } finally {
      setSubmitting(false);
    }
  };
  const finishFullExamRef = useRef(finishFullExam);
  useEffect(() => { finishFullExamRef.current = finishFullExam; });

  useEffect(() => {
    if (!isFullExam || examResult || session.status === "completed") return;
    const startedAt = new Date(session.started_at).getTime();
    const deadline = startedAt + durationMinutes * 60_000;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(seconds);
      if (seconds === 0 && !expiryTriggeredRef.current && !autoSubmitRef.current) {
        expiryTriggeredRef.current = true;
        void finishFullExamRef.current(true);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isFullExam, session.id, session.started_at, durationMinutes, examResult]);

  useEffect(() => {
    if (!isFullExam || examResult) return;
    const handleFullscreen = () => {
      const lost = !document.fullscreenElement;
      setFullscreenLost(lost);
      if (lost) {
        const nextAnswers: SessionAnswers = {
          ...(answersRef.current || {}),
          __meta: {
            ...(answersRef.current?.__meta || {}),
            fullscreenExits: Number(answersRef.current?.__meta?.fullscreenExits || 0) + 1,
          },
        };
        answersRef.current = nextAnswers;
        void db.from("exam_sessions").update({ answers: nextAnswers }).eq("id", session.id);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => document.removeEventListener("fullscreenchange", handleFullscreen);
  }, [isFullExam, examResult, session.id]);

  const reenterFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen();
      setFullscreenLost(!document.fullscreenElement);
    } catch {
      toast.error("Volledig scherm kon niet worden hervat. De examentimer loopt door.");
    }
  };

  const changeItem = async (nextIndex: number) => {
    const boundedIndex = Math.max(0, Math.min(items.length - 1, nextIndex));
    const savedOk = await persistCurrent(answer, studentQuestion, review, boundedIndex, true);
    if (!savedOk) return;
    setIndex(boundedIndex);
  };

  const finishPractice = async () => {
    if (item) {
      const savedOk = await persistCurrent(answer, studentQuestion, review, index, true);
      if (!savedOk) return;
    }
    await onFinish({ answers: answersRef.current });
  };

  const closeAndSave = async () => {
    if (isFullExam && !examResult) return;
    if (!isFullExam && item) await persistCurrent(answer, studentQuestion, review, index, false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    onClose();
  };

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return h > 0
      ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  if (!item) return <div className="p-8">Deze sessie bevat geen opgaven.</div>;

  if (isFullExam && !durationMinutes && !examResult) {
    return <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-background p-6 text-center">
      <div className="max-w-md space-y-4 rounded-3xl border bg-card p-8">
        <h1 className="text-xl font-semibold">Examentijd ontbreekt</h1>
        <p className="text-sm text-muted-foreground">Deze oudere sessie heeft geen geverifieerde examenduur. Om geen verkeerd getimede toets af te nemen, moet je een nieuw volledig oefenexamen starten.</p>
        <Button className="w-full rounded-xl" onClick={onClose}>Terug naar Examentraining</Button>
      </div>
    </div>;
  }

  if (isFullExam && examResult) {
    return (
      <div className="fixed inset-0 z-[10000] overflow-y-auto bg-background p-4 md:p-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="text-sm font-medium text-muted-foreground">Grutto · Resultaat centraal examen</div>
          <div className="rounded-3xl border bg-card p-6 text-center shadow-sm md:p-10">
            <Trophy className="mx-auto h-10 w-10 text-primary" />
            <h1 className="mt-4 text-3xl font-semibold">Examen afgerond</h1>
            {examResult.grade != null ? (
              <>
                <p className="mt-7 text-7xl font-semibold tabular-nums tracking-tight">{Number(examResult.grade).toFixed(1)}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {examResult.grade_basis === "standard_fallback"
                    ? "Indicatief eindcijfer · standaard N=1,0 (officiële N-term niet gevonden)"
                    : "Eindcijfer · officiële N-term " + examResult.n_term}
                </p>
              </>
            ) : (
              <div className="mt-7">
                <p className="text-4xl font-semibold tabular-nums">{Number(examResult.earned_points || 0).toFixed(1)} / {Number(examResult.total_points || 0).toFixed(1)}</p>
                <p className="mt-2 text-sm text-muted-foreground">Scorepunten behaald</p>
              </div>
            )}
            <p className="mt-5 text-sm text-muted-foreground">{examResult.norming_note || "Het resultaat is opgeslagen."}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">Behaalde punten</p><p className="mt-1 text-2xl font-semibold tabular-nums">{Number(examResult.earned_points || 0).toFixed(1)}</p></div>
              <div className="rounded-2xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">Maximumscore</p><p className="mt-1 text-2xl font-semibold tabular-nums">{Number(examResult.total_points || 0).toFixed(1)}</p></div>
            </div>
          </div>
          <Card className="rounded-2xl">
            <CardContent className="p-5">
              <h2 className="mb-3 font-semibold">Nakijkresultaat per vraag</h2>
              <div className="space-y-3">
                {(examResult.results || []).map((row: any) => {
                  const examItem = items.find((entry) => entry.id === row.id);
                  return <div key={row.id} className="border-t pt-3">
                    <div className="flex items-center justify-between gap-3 text-sm"><span className="font-medium">{examItem?.number || row.id} · <FormulaText text={examItem?.title || "Vraagonderdeel"} /></span><strong className="tabular-nums">{row.score == null ? "—" : row.score + " / " + row.max_points}</strong></div>
                    {row.feedback && <div className="mt-1 text-sm text-muted-foreground"><FormulaText text={row.feedback} /></div>}
                  </div>;
                })}
              </div>
            </CardContent>
          </Card>
          <div className="flex justify-end"><Button className="rounded-xl" onClick={() => void closeAndSave()}>Terug naar Examentraining</Button></div>
        </div>
      </div>
    );
  }

  return (
    <div className={isFullExam ? "fixed inset-0 z-[10000] flex min-h-0 flex-col overflow-hidden bg-background" : "mx-auto flex min-h-[calc(100vh-7rem)] max-w-7xl flex-col gap-4"}>
      {isFullExam ? (
        <div className="flex shrink-0 items-center justify-between gap-4 border-b px-4 py-3 md:px-8">
          <div className="min-w-0"><p className="truncate text-sm font-semibold">{session.title}</p><p className="text-xs text-muted-foreground">{session.subject} · {session.level} · Volledig examen</p></div>
          <div className="flex shrink-0 items-center gap-2">
            <div className={"rounded-xl px-4 py-2 text-lg font-semibold tabular-nums " + (remainingSeconds <= 300 ? "bg-destructive/10 text-destructive" : "bg-muted")}>
              {formatTime(remainingSeconds)}
            </div>
            <Button size="sm" variant="destructive" className="rounded-xl" disabled={submitting} onClick={() => {
              if (window.confirm("Weet je zeker dat je het examen nu wilt inleveren? Je krijgt daarna direct je beoordeling.")) void finishFullExam(false);
            }}>
              Inleveren
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => void closeAndSave()} className="-ml-2"><ArrowLeft className="mr-2 h-4 w-4" /> Terug naar overzicht</Button>
          <div className="text-sm text-muted-foreground">{session.subject} · {session.level} · {session.topic_title || "Oefenmix"}</div>
          <Button variant="outline" className="rounded-full" onClick={() => void finishPractice()}><CheckCircle2 className="mr-2 h-4 w-4" /> Sessie afronden</Button>
        </div>
      )}

      <div className={isFullExam ? "shrink-0 space-y-2 border-b px-4 py-3 md:px-8" : "space-y-2"}>
        <div className="flex items-center justify-between gap-3"><h1 className="text-xl font-semibold md:text-2xl">{item.number} · <FormulaText text={item.title} /></h1><span className="shrink-0 text-sm tabular-nums text-muted-foreground">{index + 1} / {items.length}</span></div>
        <Progress value={((index + 1) / Math.max(1, items.length)) * 100} className="h-1.5" />
      </div>

      <div className={isFullExam ? "grid min-h-0 flex-1 gap-3 overflow-hidden p-3 md:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] md:p-5" : "grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)]"}>
        <Card className="min-h-0 overflow-hidden rounded-2xl">
          <CardContent className="flex h-full flex-col p-0">
            <div className="min-h-0 flex-1">
              <ExamSourcePreview url={item.questionUrl} page={item.page} crop={item.crop} number={item.number} />
            </div>
          </CardContent>
        </Card>

        <Card className="min-h-0 overflow-hidden rounded-2xl">
          <CardContent className="flex h-full flex-col gap-4 p-4 md:p-5">
            <div className="shrink-0">
              <h2 className="font-semibold">{isFullExam ? "Antwoordblad" : "Jouw antwoord"}</h2>
              {isFullExam && <p className="mt-1 text-sm text-muted-foreground">Vul je uitwerking in. Grutto geeft tijdens het examen geen hints, score of feedback.</p>}
            </div>
            <Textarea
              value={answer}
              onChange={(event) => {
                setAnswer(event.target.value);
                if (!isFullExam) {
                  setReview(null);
                  setStudentQuestion("");
                  setQuestionResponse("");
                }
              }}
              placeholder="Schrijf hier je antwoord of volledige uitwerking…"
              rows={isFullExam ? 14 : 7}
              className="min-h-[180px] flex-1 resize-y rounded-xl"
            />
            {!isFullExam && (answer.includes("\\(") || answer.includes("\\[") || answer.includes("$") || /\$[^$]+\$/.test(answer)) && (
              <div className="rounded-xl border bg-muted/20 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Formuleweergave</p>
                <div className="text-sm"><FormulaText text={answer} /></div>
              </div>
            )}
            {!isFullExam && (
              <>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="hidden"
                  onChange={(event) => void handleAnswerPhoto(event)}
                />
                <div className="flex items-center gap-2">
                  <Button
                    className="h-11 flex-1 rounded-xl"
                    onClick={() => void checkAnswer()}
                    disabled={checking || !answer.trim() || reviewLimitReached || hasSameReviewedAnswer}
                  >
                    {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                    {reviewLimitReached
                      ? "Maximum bereikt"
                      : hasSameReviewedAnswer
                        ? "Al nagekeken"
                        : reviewAttempts > 0
                          ? "Opnieuw nakijken"
                          : "Nakijken"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 shrink-0 rounded-xl"
                    aria-label="Foto van antwoord nakijken"
                    title="Foto van antwoord nakijken"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={checking || photoProcessing || reviewLimitReached}
                  >
                    {photoProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </Button>
                </div>
                {review && (
                  <div className="max-h-[42vh] space-y-3 overflow-y-auto rounded-xl border bg-muted/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">Beoordeling</span>
                      {review.score !== null && review.max_points !== null
                        ? <Badge variant="outline">{review.score_basis === "official" ? "Correctievoorschrift" : "Uitwerkingenmodel"} · {review.score} / {review.max_points} punten</Badge>
                        : <Badge variant="secondary">Geen betrouwbare puntenscore</Badge>}
                    </div>
                    {review.verdict && <div className="text-sm font-medium"><FormulaText text={review.verdict} /></div>}
                    {review.explanation && (
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uitleg</p>
                        <div className="text-sm"><FormulaText text={review.explanation} /></div>
                      </div>
                    )}
                    {review.criteria?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Beoordelingspunten</p>
                        <ul className="list-disc space-y-3 pl-5">
                          {review.criteria.map((criterion, i) => {
                            const available = criterion.available !== null && criterion.available !== undefined && Number.isFinite(Number(criterion.available))
                              ? Number(criterion.available)
                              : null;
                            const earned = criterion.earned !== null && criterion.earned !== undefined && Number.isFinite(Number(criterion.earned))
                              ? Number(criterion.earned)
                              : null;
                            return (
                              <li key={i} className="pl-1 text-sm">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    {available !== null && <span className="mr-1.5 whitespace-nowrap font-medium text-muted-foreground">({available} pt)</span>}
                                    <span className="font-medium"><FormulaText text={criterion.criterion} /></span>
                                  </div>
                                  {available !== null && (
                                    <Badge variant="outline" className="shrink-0 rounded-full tabular-nums">
                                      ({earned === null ? "—" : earned}/{available})
                                    </Badge>
                                  )}
                                </div>
                                {criterion.feedback && <div className="mt-1 text-sm text-muted-foreground"><FormulaText text={criterion.feedback} /></div>}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
                {review && answer.trim() && (
                  <div className="space-y-3 border-t pt-4">
                    <h3 className="text-sm font-semibold">Stel een vraag over deze opgave</h3>
                    <Textarea
                      value={studentQuestion}
                      onChange={(event) => {
                        setStudentQuestion(event.target.value);
                        setQuestionResponse("");
                      }}
                      placeholder="Waar wil je meer uitleg over?"
                      rows={3}
                      className="resize-y rounded-xl"
                    />
                    <Button
                      className="w-full rounded-xl"
                      variant="outline"
                      onClick={() => void askAboutQuestion()}
                      disabled={askingQuestion || !studentQuestion.trim()}
                    >
                      {askingQuestion ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                      Vraag stellen
                    </Button>
                    {questionResponse && (
                      <div className="rounded-xl border bg-muted/30 p-4">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uitleg van Grutto</p>
                        <div className="text-sm"><FormulaText text={questionResponse} /></div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            <div className="mt-auto flex shrink-0 items-center justify-between gap-2 border-t pt-3">
              <Button variant="outline" size="sm" className="rounded-full" disabled={index === 0 || submitting} onClick={() => void changeItem(index - 1)}>
                <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Vorige
              </Button>
              {index < items.length - 1
                ? <Button size="sm" className="rounded-full" disabled={submitting} onClick={() => void changeItem(index + 1)}>
                    Volgende <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                : isFullExam
                  ? <Button size="sm" variant="destructive" className="rounded-full" disabled={submitting} onClick={() => void finishFullExam(false)}>
                      {submitting ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Trophy className="mr-1 h-3.5 w-3.5" />} Inleveren en nakijken
                    </Button>
                  : <Button size="sm" className="rounded-full" onClick={() => void finishPractice()}>
                      <Trophy className="mr-1 h-3.5 w-3.5" /> Afronden
                    </Button>}
            </div>
          </CardContent>
        </Card>

      </div>

      {!isFullExam && (
        <p className="pb-2 text-center text-xs text-muted-foreground">
          Grutto vergelijkt je antwoord zo nauwkeurig mogelijk met het officiële correctievoorschrift of beschikbare uitwerkingenmodel.
        </p>
      )}

      {isFullExam && fullscreenLost && !examResult && (
        <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-background/95 p-6 text-center backdrop-blur-md">
          <div className="max-w-md space-y-4 rounded-3xl border bg-card p-8 shadow-xl">
            <div className="text-3xl font-semibold tabular-nums text-destructive">{formatTime(remainingSeconds)}</div>
            <h2 className="text-xl font-semibold">Je hebt het volledige scherm verlaten</h2>
            <p className="text-sm text-muted-foreground">De examentimer loopt door. Je kunt pas verder wanneer je terugkeert naar de examenmodus.</p>
            <Button className="w-full rounded-xl" onClick={() => void reenterFullscreen()}>Terug naar fullscreen</Button>
          </div>
        </div>
      )}

      {isFullExam && submitting && !examResult && (
        <div className="fixed inset-0 z-[10030] flex items-center justify-center bg-background/90 p-6 backdrop-blur-md">
          <div className="space-y-3 text-center"><Loader2 className="mx-auto h-8 w-8 animate-spin" /><h2 className="text-xl font-semibold">Je examen wordt nagekeken</h2><p className="text-sm text-muted-foreground">Je krijgt nu pas feedback en je eindcijfer wordt berekend.</p></div>
        </div>
      )}
    </div>
  );
}
