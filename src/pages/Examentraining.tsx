import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { HorizontalScrollFade } from "@/components/ui/horizontal-scroll-fade";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, BookOpen, Camera, CheckCircle2, ChevronDown,
  Clock3, GraduationCap, Loader2, Play, RotateCcw,
  Sparkles, Target, Trophy,
} from "lucide-react";
import {
  examDomainSeeds, EXAM_SUBJECT_OPTIONS, BIOLOGY_THEME_SEEDS,
  type ExamLevel, normalizeExamSubject,
} from "@/data/examDomains";
import { getCurrentMagisterExamCourses, inferExamLevelFromMagisterYears } from "@/lib/magister";
import { ExamProgressChart } from "@/components/ExamProgressChart";
import { ExamSourcePreview } from "@/components/ExamSourcePreview";
import { ExamPracticeAssistant } from "@/components/ExamPracticeAssistant";
import { FormulaText } from "@/components/FormulaText";
import { getEdgeFunctionErrorMessage } from "@/lib/edgeFunctionError";
import { recognizeImageText } from "@/lib/imageTextRecognition";
import { PageTitle } from "@/components/PageTitle";

type GruttoAiPracticeAction = { type: "start_exam_practice"; level?: "HAVO" | "VWO"; subject?: string; topic?: string; section?: string; prepared?: boolean };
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
  duration_source_url?: string | null;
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
  questionText?: string;
  answerType?: "multiple_choice" | "open";
  choices?: Array<{ label: string; text: string }>;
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
type SessionAnswer = { answer?: string; reviewedAnswerText?: string; question?: string; questionResponse?: string; review?: ExamReview; reviewAttempts?: number; answerImageSubmitted?: boolean; reviewed_at?: string; currentIndex?: number };
type SessionMetadata = {
    currentIndex?: number;
    durationMinutes?: number;
    officialTotalMaxPoints?: number | null;
    officialDurationSourceUrl?: string | null;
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
type SessionAnswers = Record<string, SessionAnswer & SessionMetadata> & {
  __meta?: SessionMetadata;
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

type ExamQuestionDirection = "previous" | "next";
type ExamQuestionMotionData = { direction: ExamQuestionDirection; isFullExam: boolean };

const examQuestionVariants = {
  enter: ({ direction, isFullExam }: ExamQuestionMotionData) => isFullExam
    ? { opacity: 0, y: 16, scale: 0.992 }
    : { opacity: 0, x: direction === "previous" ? -64 : 64 },
  center: { opacity: 1, x: 0, y: 0, scale: 1 },
  exit: ({ direction, isFullExam }: ExamQuestionMotionData) => isFullExam
    ? { opacity: 0, y: -8, scale: 0.996 }
    : { opacity: 0, x: direction === "previous" ? 64 : -64 },
};

const db = supabase as any;

function normalized(value: string) {
  return value.toLocaleLowerCase("nl-NL").replace(/[^a-z0-9]+/g, " ").trim();
}

function getSubmittedExamAnswer(item: ExamItem, answer: string) {
  const value = String(answer || "").trim();
  if (!value || item.answerType !== "multiple_choice") return value;
  const choice = (item.choices || []).find((option) => option.label === value);
  return choice ? value + ". " + choice.text : value;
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
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingAiPractice, setPendingAiPractice] = useState<GruttoAiPracticeAction | null>(null);
  const [level, setLevel] = useState<ExamLevel | "">("");
  const [subject, setSubject] = useState("");
  const [profileReady, setProfileReady] = useState(false);
  const [subjectRows, setSubjectRows] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [trainingMode, setTrainingMode] = useState<"practice" | "exam">("practice");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const catalogRequestId = useRef(0);
  const [progressRows, setProgressRows] = useState<any[]>([]);
  const [domainRows, setDomainRows] = useState<any[]>([]);
  const [storedTopics, setStoredTopics] = useState<Array<{ subject: string; topic: string; section: string; sourceUrl: string; sourceName: string }>>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [activitySessions, setActivitySessions] = useState<any[]>([]);
  const [examGoals, setExamGoals] = useState<any[]>([]);
  const [topicCode, setTopicCode] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("");
  const [selectedTopicSection, setSelectedTopicSection] = useState("");
  const [expandedTopicGroup, setExpandedTopicGroup] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<SessionRow | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const action = (location.state as any)?.gruttoAiAction as GruttoAiPracticeAction | undefined;
    if (action?.type !== "start_exam_practice") return;
    setPendingAiPractice({ ...action, prepared: false });
    navigate(location.pathname, { replace: true, state: null });
  }, [location.key, location.pathname, location.state, navigate]);

  const refreshExamGoals = useCallback(async () => {
    if (!user) return;
    const { data, error } = await db.from("exam_goals").select("*").eq("user_id", user.id).order("subject").order("topic");
    if (error) {
      console.warn("Examendoelen konden niet worden geladen:", error.message);
      return;
    }
    setExamGoals(data || []);
  }, [user]);

  useEffect(() => {
    window.addEventListener("grutto-ai-goals-updated", refreshExamGoals);
    return () => window.removeEventListener("grutto-ai-goals-updated", refreshExamGoals);
  }, [refreshExamGoals]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = async () => {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const [
        profileResult, magisterExamCourses, progressResult,
        sessionResult, activityResult, domainResult, magisterYearsResult, goalsResult,
      ] = await Promise.all([
        db.from("exam_profiles").select("*").eq("user_id", user.id).maybeSingle(),
        getCurrentMagisterExamCourses(user.id),
        db.from("exam_progress").select("*").eq("user_id", user.id),
        db.from("exam_sessions").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(100),
        db.from("exam_sessions").select("id,subject,level,answers,updated_at,started_at,mode").eq("user_id", user.id).gte("updated_at", sevenDaysAgo).order("updated_at", { ascending: true }).limit(300),
        db.from("exam_domains").select("*").eq("syllabus_year", 2027),
        db.from("magister_years").select("label,begin_date,end_date").eq("user_id", user.id),
        db.from("exam_goals").select("*").eq("user_id", user.id).order("subject").order("topic"),
      ]);
      if (cancelled) return;

      const profile = profileResult.data;
      const savedLevel = profile?.level === "HAVO" || profile?.level === "VWO" ? profile.level as ExamLevel : "";
      const importedLevel = inferExamLevelFromMagisterYears(magisterYearsResult.data || []);
      // A current Magister class wins over a previously stored level.
      const initialLevel = importedLevel || savedLevel || "";
      if (initialLevel) setLevel(initialLevel);

      const availableSubjects = [...new Set((magisterExamCourses || [])
        .map((course: string) => normalizeExamSubject(String(course || "")))
        .filter((course: string) => EXAM_SUBJECT_OPTIONS.includes(course))
        .filter((course: string) => initialLevel !== "HAVO" || !["Grieks", "Latijn", "Wiskunde C"].includes(course)))];
      const examSubjectRows = availableSubjects.map((name) => ({ id: name, name }));
      setSubjectRows(examSubjectRows);

      const savedSubject = normalizeExamSubject(String(profile?.selected_subjects?.[0] || ""));
      const initialSubject = availableSubjects.includes(savedSubject) ? savedSubject : (availableSubjects[0] || "");
      setSubject(initialSubject);
      setSelectedSubjectId(null);

      if (importedLevel && importedLevel !== savedLevel) {
        const { error } = await db.from("exam_profiles").upsert({
          user_id: user.id,
          level: importedLevel,
          exam_year: profile?.exam_year ?? 2027,
          selected_subjects: initialSubject ? [initialSubject] : [],
        }, { onConflict: "user_id" });
        if (error) console.warn("Kon het uit Magister afgeleide examenniveau niet opslaan:", error);
      }

      setProgressRows(progressResult.data || []);
      setDomainRows(domainResult.data || []);
      setSessions((sessionResult.data || []) as SessionRow[]);
      setActivitySessions((activityResult.data || []).filter((row: any) => !initialLevel || row.level === initialLevel));
      setExamGoals(goalsResult.error ? [] : (goalsResult.data || []));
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
        level: row.level, subject: row.subject, code: row.code,
        title: row.title, parentCode: row.parent_code, ce: row.ce,
        syllabusYear: row.syllabus_year, sourceName: row.source_name,
        sourceUrl: row.source_url, keywords: row.keywords || [],
      };
      merged.set([domain.level, domain.subject, domain.code].join("|"), domain);
    });
    return [...merged.values()];
  }, [domainRows]);

  const visibleSubjects = useMemo(() => selectedSubjectId
    ? subjectRows.filter((row) => row.id === selectedSubjectId)
    : subjectRows, [subjectRows, selectedSubjectId]);
  const visibleSubjectNames = useMemo(
    () => visibleSubjects.map((row) => row.name),
    [visibleSubjects],
  );
  const domains = useMemo(() => domainCatalogue.filter((item: any) =>
    item.level === level && visibleSubjectNames.includes(item.subject)
      && !["M", "O", "P", "B", "C", "D"].includes(item.code)
  ), [domainCatalogue, level, visibleSubjectNames]);

  const biologyTopics = useMemo(() => BIOLOGY_THEME_SEEDS
    .filter((item) => item.level === level)
    .map((item) => ({ ...item, subject: "Biologie" })), [level]);
  const sourceTopics = useMemo(() => {
    const dynamic = [
      ...(catalog?.topic_questions || []).map((item) => ({
        subject: item.subject || subject,
        topic: item.topic || item.title,
        section: item.section || item.subject || subject,
        sourceUrl: item.source_url,
        sourceName: item.source_name,
      })),
      ...(catalog?.theme_resources || []).map((item) => ({
        subject: item.subject || subject,
        topic: item.title,
        section: item.topic || item.subject || subject,
        sourceUrl: item.source_url,
        sourceName: item.source_name,
      })),
    ];
    const unique = new Map<string, { subject: string; topic: string; section: string; sourceUrl: string; sourceName: string }>();
    [...biologyTopics, ...storedTopics, ...dynamic].forEach((item: any) => {
      if (!item.topic?.trim() || !visibleSubjectNames.includes(item.subject)) return;
      const key = [item.subject, item.section, item.topic].map((part) => normalized(String(part || ""))).join("|");
      unique.set(key, item);
    });
    return [...unique.values()];
  }, [biologyTopics, catalog, storedTopics, subject, visibleSubjectNames]);

  const topicGroups = useMemo(() => {
    const groups = new Map<string, typeof sourceTopics>();
    sourceTopics.forEach((topic) => {
      const key = topic.subject + "|||" + (topic.section || "Overige onderwerpen");
      groups.set(key, [...(groups.get(key) || []), topic]);
    });
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "nl"));
  }, [sourceTopics]);

  const chosenDomain = useMemo(
    () => domains.find((item) => item.subject === subject && item.code === topicCode) || null,
    [domains, subject, topicCode],
  );
  const activeProgress = useMemo(() => progressRows.filter((row) =>
    row.level === level && visibleSubjectNames.includes(row.subject)
  ), [progressRows, level, visibleSubjectNames]);
  const observedProgress = useMemo(() => {
    const officialCodes = new Set(domains.map((domain) => domain.subject + "|" + domain.code));
    return activeProgress.filter((row) => !officialCodes.has(row.subject + "|" + row.domain_code))
      .sort((a, b) => String(a.domain_title || "").localeCompare(String(b.domain_title || ""), "nl"));
  }, [activeProgress, domains]);

  const subjectProgress = useMemo(() => visibleSubjects.map((subjectRow) => {
    const rows = activeProgress.filter((row) => row.subject === subjectRow.name);
    const earned = rows.reduce((sum, row) => sum + Number(row.earned_points || 0), 0);
    const total = rows.reduce((sum, row) => sum + Number(row.total_points || 0), 0);
    const attempts = rows.reduce((sum, row) => sum + Number(row.attempts || 0), 0);
    return { ...subjectRow, earned, total, attempts, percent: total > 0 ? Math.max(0, Math.min(100, Math.round(earned / total * 100))) : null };
  }), [visibleSubjects, activeProgress]);

  const currentSubjectDomains = useMemo(() => domains.filter((item) => item.subject === subject), [domains, subject]);
  const weakestDomain = useMemo(() => {
    if (!currentSubjectDomains.length) return null;
    const scored = currentSubjectDomains.map((domain) => {
      const row = activeProgress.find((item) => item.subject === domain.subject && item.domain_code === domain.code);
      const ratio = row && Number(row.total_points) > 0 ? Number(row.earned_points) / Number(row.total_points) : null;
      return { domain, ratio, attempts: Number(row?.attempts || 0) };
    });
    const practiced = scored.filter((item) => item.ratio !== null);
    if (practiced.length) return [...practiced].sort((a, b) => (a.ratio as number) - (b.ratio as number))[0].domain;
    const notYetPracticed = scored.filter((item) => item.attempts === 0);
    if (notYetPracticed.length) return notYetPracticed[0].domain;
    return [...scored].sort((a, b) => a.attempts - b.attempts)[0]?.domain || null;
  }, [currentSubjectDomains, activeProgress]);

  const weakestObservedTopic = useMemo(() => {
    const currentRows = activeProgress.filter((row) => row.subject === subject);
    if (!currentRows.length) return null;
    const scored = currentRows.filter((row) => Number(row.total_points) > 0);
    if (scored.length) {
      return [...scored].sort((a, b) =>
        Number(a.earned_points) / Number(a.total_points) - Number(b.earned_points) / Number(b.total_points)
      )[0];
    }
    return [...currentRows].sort((a, b) => Number(a.attempts || 0) - Number(b.attempts || 0))[0];
  }, [activeProgress, subject]);

  const selectedObservedTopic = selectedTopic
    ? activeProgress.find((row) => row.subject === subject && (
        normalized(row.domain_title || "") === normalized([selectedTopicSection, selectedTopic].filter(Boolean).join(" "))
        || normalized(row.domain_title || "").endsWith(normalized(selectedTopic))
      ))
    : null;

  const visibleSessions = useMemo(() => sessions.filter((session) =>
    (!level || session.level === level)
      && visibleSubjectNames.includes(normalizeExamSubject(String(session.subject || "")))
  ), [sessions, level, visibleSubjectNames]);

  const activeSessionCandidate = sessions
    .filter((session) => session.status === "active"
      && session.level === level
      && normalizeExamSubject(String(session.subject || "")) === normalizeExamSubject(subject))
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("grutto-ai-context", {
      detail: {
        page: "Examentrainer",
        exam_context: {
          purpose: "examentraining",
          level,
          subjects: subjectRows.map((row) => row.name),
          selected_subject: subject,
          selected_topic: selectedTopic,
          selected_topic_section: selectedTopicSection,
          progress: activeProgress.slice(0, 60),
          exam_goals: examGoals.slice(0, 80),
        },
      },
    }));
  }, [level, subjectRows, subject, selectedTopic, selectedTopicSection, activeProgress, examGoals]);

  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("grutto-ai-context", { detail: null }));
  }, []);

  useEffect(() => {
    if (!level) { setStoredTopics([]); return; }
    let cancelled = false;
    void db.from("exam_topics").select("subject,topic,section,source_url,source_name").eq("level", level)
      .then(({ data, error }: any) => {
        if (!cancelled) {
          if (error) console.warn("Examenonderwerpen konden niet worden geladen:", error.message);
          setStoredTopics((data || []).map((row: any) => ({
            subject: row.subject,
            topic: row.topic,
            section: row.section || row.topic,
            sourceUrl: row.source_url,
            sourceName: row.source_name,
          })));
        }
      });
    return () => { cancelled = true; };
  }, [level]);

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
    if (!selectedTopic && !topicCode && weakestDomain) setTopicCode(weakestDomain.code);
    if (topicCode && !domains.some((item) => item.subject === subject && item.code === topicCode)) {
      setTopicCode(weakestDomain?.code || "");
    }
  }, [weakestDomain, domains, topicCode, selectedTopic, subject]);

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
      const selectedDomain = (topicCode
        ? domains.find((domain) => domain.subject === subject && domain.code === topicCode) || null
        : null) || (selectedTopic
          ? findOfficialDomain([selectedTopicSection, selectedTopic].filter(Boolean).join(" "), domains)
          : null);
      const domain = targetPaper ? null : selectedDomain || (selectedTopic ? null : chosenDomain || weakestDomain);
      const topic = targetPaper ? "" : selectedTopic || domain?.title || weakestObservedTopic?.domain_title || "";
      const domainCode = targetPaper ? "MIX" : domain?.code || (selectedTopic
        ? normalized([selectedTopicSection, selectedTopic].filter(Boolean).join(" ")).replace(/\s+/g, "-")
        : selectedObservedTopic?.domain_code || weakestObservedTopic?.domain_code || "MIX");
      const keywords = domain?.keywords || [];
      let items: ExamItem[] = [];
      // Exam duration comes only from Examenblad.nl's official timetable,
      // resolved by year, school type, subject and timevak in exam-catalog.
      // Neither PDF text extraction nor the AI response may set the timer.
      const examDurationMinutes: number | null = targetPaper?.duration_minutes ?? null;
      const officialDurationSourceUrl = targetPaper?.duration_source_url || null;
      let officialTotalMaxPoints: number | null = targetPaper?.total_max_points ?? null;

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
          if (data?.error) throw new Error(String(data.error));
          if (error) throw new Error(await getEdgeFunctionErrorMessage(
            error,
            "De bestaande examenopgaven konden niet worden opgehaald.",
          ));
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
              questionText: question.question_text || "",
              answerType: question.answer_type === "multiple_choice" ? "multiple_choice" : "open",
              choices: Array.isArray(question.choices) ? question.choices : [],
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
            if (data?.error) throw new Error(String(data.error));
          if (error) throw new Error(await getEdgeFunctionErrorMessage(
            error,
            "De bestaande examenopgaven konden niet worden opgehaald.",
          ));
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
                questionText: question.question_text || "",
                answerType: question.answer_type === "multiple_choice" ? "multiple_choice" : "open",
                choices: Array.isArray(question.choices) ? question.choices : [],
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
            },
          });
          if (data?.error) throw new Error(String(data.error));
          if (error) throw new Error(await getEdgeFunctionErrorMessage(
            error,
            "De bestaande examenopgaven konden niet worden opgehaald.",
          ));
          // Ignore duration_minutes from AI: the official Examenblad timetable
          // is the only permitted source for the full-exam timer.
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
              questionText: question.question_text || "",
              answerType: question.answer_type === "multiple_choice" ? "multiple_choice" : "open",
              choices: Array.isArray(question.choices) ? question.choices : [],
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
          throw new Error("De officiële examenduur kon niet worden opgehaald uit het Examenblad-rooster voor dit jaar, vak en tijdvak. Dit examen start niet met een gegokte timer.");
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
          officialDurationSourceUrl,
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

  useEffect(() => {
    if (!pendingAiPractice || !profileReady || starting) return;

    if (pendingAiPractice.level && level && pendingAiPractice.level !== level) {
      toast.error("Het gevraagde niveau wijkt af van je ingestelde examenniveau. Pas dit eerst aan in Examentrainer.");
      setPendingAiPractice(null);
      return;
    }
    if (!level && pendingAiPractice.level) {
      setLevel(pendingAiPractice.level);
      setPendingAiPractice({ ...pendingAiPractice, prepared: true });
      return;
    }

    const requestedSubject = String(pendingAiPractice.subject || "").trim();
    const matchingSubject = requestedSubject
      ? subjectRows.find((row) => normalizeExamSubject(row.name) === normalizeExamSubject(requestedSubject))
      : subjectRows.find((row) => normalizeExamSubject(row.name) === normalizeExamSubject(subject));
    if (requestedSubject && !matchingSubject) {
      toast.error("Dit vak staat niet tussen je beschikbare examenvakken in Examentrainer. Kies daar eerst een vak.");
      setPendingAiPractice(null);
      return;
    }

    const targetSubject = matchingSubject?.name || subject;
    if (!targetSubject) {
      toast.error("Kies eerst je examenvak in Examentrainer. Daarna kun je Grutto AI vragen om Oefenen te starten.");
      setPendingAiPractice(null);
      return;
    }

    if (!pendingAiPractice.prepared || targetSubject !== subject) {
      setTrainingMode("practice");
      setSelectedSubjectId(matchingSubject?.id ?? null);
      setSelectedTopic(pendingAiPractice.topic || "");
      setSelectedTopicSection(pendingAiPractice.section || "");
      setTopicCode("");
      if (targetSubject !== subject) {
        setCatalog(null);
        setCatalogLoading(true);
        setSubject(targetSubject);
      }
      setPendingAiPractice({ ...pendingAiPractice, prepared: true });
      return;
    }

    if (catalogLoading || !catalog) return;
    setPendingAiPractice(null);
    void startSession();
  }, [pendingAiPractice, profileReady, starting, level, subjectRows, subject, catalogLoading, catalog]);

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
            <h1 className="text-2xl font-semibold">Examentrainer instellen via Magister</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Grutto haalt je HAVO- of VWO-niveau automatisch uit je actieve Magister-schooljaar. Koppel of synchroniseer Magister om je examenstof te laden.
            </p>
            <Button className="mt-6 rounded-full" onClick={() => navigate("/account")}>Magister openen</Button>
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
        setActivitySessions((rows) => {
          const updated = { id: next.id, subject: next.subject, level: next.level, answers: next.answers, updated_at: new Date().toISOString(), started_at: next.started_at, mode: next.mode };
          return rows.some((row) => row.id === next.id)
            ? rows.map((row) => row.id === next.id ? updated : row)
            : [...rows, updated];
        });
        if (next.mode !== "full") {
          void db.from("exam_progress").select("*").eq("user_id", user?.id).then(({ data }) => setProgressRows(data || []));
        }
      }}
    />;
  }

  const fullExamPaper = (catalog?.papers || []).find((paper) => Boolean(paper.question_url && paper.marking_url));
  const selectedSubject = subjectRows.find((row) => row.id === selectedSubjectId);
  const canStartPractice = Boolean(selectedSubjectId && subject && level && catalog && !catalogLoading && !starting);
  const groupedDomains = [...domains.reduce((groups, domain) => {
    const parent = domain.parentCode || (String(domain.code).match(/^[A-Z]+/)?.[0] || domain.code);
    const key = domain.subject + "|||" + parent;
    groups.set(key, [...(groups.get(key) || []), domain]);
    return groups;
  }, new Map<string, typeof domains>()).entries()].sort((a, b) => a[0].localeCompare(b[0], "nl"));

  const subjectColors = ["#16a34a", "#2563eb", "#f59e0b", "#ef4444", "#8b5cf6", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#0d9488"];
  const colorForSubject = (name: string) => {
    const index = visibleSubjects.findIndex((row) => row.name === name);
    return subjectColors[(index < 0 ? 0 : index) % subjectColors.length];
  };

  const selectSubject = (row: any) => {
    setSelectedSubjectId(row.id);
    setSubject(row.name);
    setSelectedTopic("");
    setSelectedTopicSection("");
    setTopicCode("");
    if (level) void saveProfile(level, row.name);
  };

  const selectExamTopic = (nextSubject: string, topic: string, section: string, code?: string) => {
    const row = subjectRows.find((item) => item.name === nextSubject);
    if (row) {
      setSelectedSubjectId(row.id);
      setSubject(row.name);
      if (level) void saveProfile(level, row.name);
    }
    setSelectedTopic(topic);
    setSelectedTopicSection(section);
    setTopicCode(code || "");
    setTrainingMode("practice");
  };

  return (
    <div className="relative w-full pb-12">
      {/* The global Grutto AI launcher lives in DashboardLayout on every page. */}
      <div className="mb-6 grid grid-cols-1 items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <PageTitle className="whitespace-nowrap">Examentrainer</PageTitle>

        {/* Independent selector styled like Discover; it remains a separate component/page. */}
        <div className="flex justify-center lg:col-start-2">
          <div className="relative inline-flex h-fit w-[400px] max-w-full overflow-hidden rounded-full border bg-muted p-1 transition-all duration-300 ease-out">
            <div
              className="absolute bottom-1 top-1 rounded-full bg-background shadow-sm transition-all duration-300 ease-out"
              style={{
                width: "calc(50% - 4px)",
                left: trainingMode === "practice" ? "4px" : "calc(50% + 0px)",
              }}
            />
            <button
              type="button"
              onClick={() => setTrainingMode("practice")}
              aria-pressed={trainingMode === "practice"}
              className={"relative z-10 flex-1 rounded-full px-8 py-2.5 text-sm font-medium transition-colors " + (trainingMode === "practice" ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Oefenen
            </button>
            <button
              type="button"
              onClick={() => setTrainingMode("exam")}
              aria-pressed={trainingMode === "exam"}
              className={"relative z-10 flex-1 rounded-full px-8 py-2.5 text-sm font-medium transition-colors " + (trainingMode === "exam" ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Examen
            </button>
          </div>
        </div>

      </div>

      <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="mb-5 flex min-w-0 items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="inline-flex h-10 w-fit min-w-0 max-w-full items-center gap-1 rounded-full bg-muted p-1">
          <button
            type="button"
            aria-pressed={selectedSubjectId === null}
            onClick={() => {
              setSelectedSubjectId(null);
              setSelectedTopic("");
              setSelectedTopicSection("");
              setTopicCode("");
            }}
            className={"relative z-10 flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition " + (selectedSubjectId === null ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
          >
            Alle vakken
          </button>
          <HorizontalScrollFade className="flex h-8 w-fit min-w-0 max-w-full shrink gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {subjectRows.map((row) => (
              <button
                key={row.id}
                type="button"
                aria-pressed={selectedSubjectId === row.id}
                onClick={() => {
                  if (selectedSubjectId === row.id) {
                    setSelectedSubjectId(null);
                    setSelectedTopic("");
                    setSelectedTopicSection("");
                    setTopicCode("");
                  } else {
                    selectSubject(row);
                  }
                }}
                className={"flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition " + (selectedSubjectId === row.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
              >
                {row.name}
              </button>
            ))}
            {subjectRows.length === 0 && <span className="px-3 py-1.5 text-sm text-muted-foreground">Geen examenvakken in Magister gevonden.</span>}
          </HorizontalScrollFade>
          </div>
        </div>
        <Button
          variant="default"
          size="sm"
          className="h-9 shrink-0 gap-2 rounded-full px-3"
          disabled={!selectedSubjectId || starting || (!activeSessionCandidate && (catalogLoading || (trainingMode === "exam" ? !fullExamPaper : !catalog)))}
          onClick={() => {
            if (!selectedSubjectId || starting) return;
            if (activeSessionCandidate) {
              void resumeSession(activeSessionCandidate);
            } else if (trainingMode === "exam") {
              if (fullExamPaper) void startSession(fullExamPaper);
            } else {
              void startSession();
            }
          }}
        >
          {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          Doorgaan
        </Button>
      </div>

      {trainingMode === "practice" && (
      <div className="grid items-start gap-4 md:grid-cols-[1.35fr_1fr]">
        <Card className="order-1 rounded-2xl border">
          <CardContent className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-semibold"><Target className="h-4 w-4 text-primary" /> Voortgang</h2>
              <span className="text-xs text-muted-foreground">Deze week</span>
            </div>
            <ExamProgressChart sessions={activitySessions} subjects={visibleSubjectNames} />
            <div className="mt-5 border-t pt-4">
              <h3 className="mb-3 text-sm font-semibold">Resultaten per vak</h3>
              {subjectProgress.length ? (
                <div className="space-y-3">
                  {subjectProgress.map((row) => (
                    <div key={row.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorForSubject(row.name) }} />
                          <span className="truncate">{row.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">{row.percent === null ? "Nog geen score" : row.percent + "%"}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full transition-all duration-500" style={{ width: (row.percent ?? 0) + "%", backgroundColor: colorForSubject(row.name) }} />
                      </div>
                      <p className="text-[11px] text-muted-foreground">{row.total > 0 ? row.earned.toFixed(1) + " / " + row.total.toFixed(1) + " punten · " + row.attempts + " nakijkmomenten" : "Nog geen nagekeken opgaven"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">Je echte nakijkscores verschijnen hier zodra je examenopgaven hebt gemaakt.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="order-2 rounded-2xl border">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2 font-semibold"><Clock3 className="h-4 w-4 text-primary" /> Verder met je voorbereiding</div>
            {visibleSessions.length ? (
              <div className="space-y-3">
                {visibleSessions.slice(0, 5).map((session) => (
                  <button key={session.id} onClick={() => void resumeSession(session)} className="flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted/50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{session.title}</span>
                      <span className="text-xs text-muted-foreground">{new Date(session.updated_at).toLocaleDateString("nl-NL")} · {session.items?.length || 0} opgaven</span>
                    </span>
                    <Badge variant={session.status === "active" ? "default" : "secondary"}>{session.status === "active" ? "Open" : "Afgerond"}</Badge>
                  </button>
                ))}
              </div>
            ) : <p className="py-4 text-sm text-muted-foreground">{selectedSubjectId
              ? `Je hebt nog geen oefensessies voor ${subject}.`
              : "Je eerste oefensessie komt hier te staan, inclusief de vragen die je al hebt gemaakt."}</p>}
          </CardContent>
        </Card>
        </div>
      )}

      {trainingMode === "exam" && (
        <Card className="overflow-hidden rounded-2xl border">
          <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-semibold"><Clock3 className="h-4 w-4 text-primary" /> Volledig oefenexamen</div>
              <p className="max-w-2xl text-sm text-muted-foreground">Maak één compleet centraal examen onder tijdsdruk. Geen hints, feedback of nakijken tussendoor. Je antwoorden worden automatisch opgeslagen; na inleveren berekent Grutto je punten en cijfer met de beschikbare officiële normering.</p>
              {!selectedSubjectId && <p className="text-xs text-amber-600">Kies eerst één vak met de vakkenbalk hierboven.</p>}
              {selectedSubjectId && !catalogLoading && catalog && !fullExamPaper && <p className="text-xs text-amber-600">Er is voor dit vak momenteel geen examen gevonden met een gekoppeld officieel correctievoorschrift.</p>}
              {catalogLoading && <p className="text-xs text-muted-foreground">Beschikbaar examenmateriaal wordt gecontroleerd…</p>}
              {catalogError && <p className="text-xs text-amber-600">{catalogError}</p>}
            </div>
            <Button size="lg" className="h-12 shrink-0 rounded-xl px-6" disabled={!selectedSubjectId || !fullExamPaper || catalogLoading || starting} onClick={() => fullExamPaper && void startSession(fullExamPaper)}>
              {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
              Start volledig examen
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="rounded-2xl border">
        <CardContent className="p-5 md:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Examenstof 2027</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {selectedSubject ? "Examenonderwerpen voor " + selectedSubject.name + "." : "Kies een vak om de bijbehorende examenstof te filteren."}
                {selectedTopic ? " Geselecteerd: " + selectedTopic + "." : ""}
              </p>
            </div>
            {trainingMode === "practice" && (
              <Button
                className="shrink-0 rounded-full"
                disabled={!canStartPractice}
                onClick={() => activeSessionCandidate ? void resumeSession(activeSessionCandidate) : void startSession()}
              >
                {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                {activeSessionCandidate ? "Sessie hervatten" : selectedTopic ? "Oefen geselecteerd thema" : "Oefeningen starten"}
              </Button>
            )}
          </div>

          {selectedSubjectId === null && (
            <p className="mb-4 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">
              Je bekijkt alle vakken. Selecteer hierboven één vak om oefeningen voor dat vak te starten.
            </p>
          )}
          {catalogLoading && <p className="mb-3 text-xs text-muted-foreground">Bronopgaven worden geladen voor {subject}…</p>}
          {catalogError && <p className="mb-3 text-xs text-amber-600">{catalogError}</p>}

          {groupedDomains.length > 0 && (
            <div className="space-y-2">
              {groupedDomains.map(([groupKey, groupDomains]) => {
                const parts = groupKey.split("|||");
                const groupSubject = parts[0];
                const parentCode = parts[1];
                const parentDomain = domainCatalogue.find((item: any) => item.level === level && item.subject === groupSubject && item.code === parentCode);
                const open = expandedTopicGroup === groupKey;
                return (
                  <div key={groupKey} className="overflow-hidden rounded-xl border">
                    <button
                      type="button"
                      onClick={() => setExpandedTopicGroup(open ? null : groupKey)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/40"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs text-muted-foreground">{groupSubject}</span>
                        <span className="font-medium">{parentDomain ? parentCode + " · " + parentDomain.title : parentCode}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        {groupDomains.length} thema's
                        <ChevronDown className={"h-4 w-4 transition-transform " + (open ? "rotate-180" : "")} />
                      </span>
                    </button>
                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          key={groupKey}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          className="overflow-hidden border-t"
                        >
                          <div className="grid gap-2 p-3 sm:grid-cols-2">
                            {groupDomains.map((domain) => {
                              const row = activeProgress.find((item) => item.subject === domain.subject && item.domain_code === domain.code);
                              const total = Number(row?.total_points || 0);
                              const percent = total > 0 ? Math.round(Number(row?.earned_points || 0) / total * 100) : null;
                              const goal = examGoals.find((item) => item.level === level && item.subject === domain.subject && normalized(item.topic) === normalized(domain.title));
                              return (
                                <button
                                  key={domain.subject + "|" + domain.code}
                                  type="button"
                                  onClick={() => selectExamTopic(domain.subject, domain.title, "", domain.code)}
                                  className={"rounded-xl border p-3 text-left transition-colors hover:bg-muted/50 " + (selectedTopic === domain.title && subject === domain.subject ? "border-primary bg-primary/5" : "")}
                                >
                                  <span className="flex items-center justify-between gap-2">
                                    <span className="font-medium">{domain.code} · {domain.title}</span>
                                    {goal && <Badge variant="secondary">Op examen</Badge>}
                                  </span>
                                  <span className="mt-1 block text-xs text-muted-foreground">
                                    {percent === null ? (row?.attempts ? row.attempts + " keer geoefend" : "Nog niet geoefend") : percent + "% behaald"}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}

          {observedProgress.length > 0 && (
            <div className="mt-5 space-y-3 border-t pt-4">
              <h3 className="text-sm font-semibold">Eerder geoefende onderwerpen</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {observedProgress.map((row) => {
                  const total = Number(row.total_points || 0);
                  const percent = total > 0 ? Math.max(0, Math.min(100, Math.round(Number(row.earned_points || 0) / total * 100))) : null;
                  const parts = String(row.domain_title || row.domain_code).split(" · ");
                  return (
                    <button
                      key={row.subject + "|" + row.domain_code}
                      type="button"
                      onClick={() => selectExamTopic(row.subject, parts[parts.length - 1], parts.length > 1 ? parts.slice(0, -1).join(" · ") : "")}
                      className="rounded-xl border p-3 text-left transition-colors hover:bg-muted/50"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium">{row.subject} · {row.domain_title || row.domain_code}</span>
                        {percent !== null && <Badge variant="outline">{percent}%</Badge>}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">{row.attempts} nakijkmomenten · {total > 0 ? Number(row.earned_points).toFixed(1) + " / " + total.toFixed(1) + " punten" : "nog geen puntenscore"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {topicGroups.length > 0 && (
            <div className="mt-5 space-y-2">
              <h3 className="mb-2 text-sm font-semibold">Thema's en subthema's</h3>
              {topicGroups.map(([groupKey, topics]) => {
                const parts = groupKey.split("|||");
                const groupSubject = parts[0];
                const groupTitle = parts.slice(1).join("|||");
                const open = expandedTopicGroup === groupKey;
                return (
                  <div key={groupKey} className="overflow-hidden rounded-xl border">
                    <button
                      type="button"
                      onClick={() => setExpandedTopicGroup(open ? null : groupKey)}
                      className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-muted/40"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs text-muted-foreground">{groupSubject}</span>
                        <span className="font-medium">{groupTitle}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        {topics.length} subthema's
                        <ChevronDown className={"h-4 w-4 transition-transform " + (open ? "rotate-180" : "")} />
                      </span>
                    </button>
                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          key={groupKey}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          className="overflow-hidden border-t"
                        >
                          <div className="flex flex-wrap gap-2 p-3">
                            {topics.map((topic) => {
                              const goal = examGoals.find((item) => item.level === level && item.subject === topic.subject && normalized(item.topic) === normalized(topic.topic));
                              return (
                                <Button
                                  key={topic.subject + "|" + topic.section + "|" + topic.topic}
                                  type="button"
                                  size="sm"
                                  variant={selectedTopic === topic.topic && subject === topic.subject ? "default" : "outline"}
                                  className="rounded-full"
                                  onClick={() => selectExamTopic(topic.subject, topic.topic, topic.section)}
                                >
                                  {topic.topic}{goal ? " · Op examen" : ""}
                                </Button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}

          {examGoals.filter((goal) => visibleSubjectNames.includes(goal.subject) && goal.level === level).length > 0 && (
            <div className="mt-5 border-t pt-4">
              <h3 className="mb-3 text-sm font-semibold">Jouw examendoelen</h3>
              <div className="flex flex-wrap gap-2">
                {examGoals.filter((goal) => visibleSubjectNames.includes(goal.subject) && goal.level === level).map((goal) => (
                  <div key={goal.id} className="rounded-full border bg-muted/30 px-3 py-1.5 text-xs">
                    <strong>{goal.subject} · {goal.topic}</strong><span className="ml-2 text-muted-foreground">Doel {goal.target_percentage}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!groupedDomains.length && !topicGroups.length && (
            <p className="py-5 text-sm text-muted-foreground">Er zijn nog geen onderwerpen voor deze selectie geladen. Selecteer een vak of synchroniseer de examenstof opnieuw.</p>
          )}
        </CardContent>
      </Card>

      {!catalogLoading && !catalog && subject && selectedSubjectId && (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => void loadCatalog()}><RotateCcw className="mr-2 h-3.5 w-3.5" /> Materiaal opnieuw laden</Button>
        </div>
      )}

      </div>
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

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("grutto-ai-visibility", {
      detail: { source: "exam-session", hidden: true },
    }));
    return () => {
      window.dispatchEvent(new CustomEvent("grutto-ai-visibility", {
        detail: { source: "exam-session", hidden: false },
      }));
    };
  }, []);
  const items = session.items || [];
  const initialIndex = Number(session.answers?.__meta?.currentIndex ?? 0);
  const [index, setIndex] = useState(() => Math.max(0, Math.min(Math.max(0, items.length - 1), Number.isFinite(initialIndex) ? initialIndex : 0)));
  const [answer, setAnswer] = useState(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.answer || "");
  const [studentQuestion, setStudentQuestion] = useState(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.question || "");
  const [questionResponse, setQuestionResponse] = useState(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.questionResponse || "");
  const [review, setReview] = useState<ExamReview | null>(session.answers?.[items[Math.max(0, initialIndex)]?.id]?.review || null);
  const [examAiOpen, setExamAiOpen] = useState(false);
  const [changingItem, setChangingItem] = useState(false);
  const [navigationDirection, setNavigationDirection] = useState<ExamQuestionDirection>("next");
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
  const answerChoices = (item?.choices || []).filter((choice) => /^[A-F]$/.test(choice.label) && choice.text?.trim());
  const isMultipleChoice = item?.answerType === "multiple_choice" && answerChoices.length >= 2;
  const reviewLimitReached = reviewAttempts >= 2;
  const durationMinutes = Number(session.answers?.__meta?.durationMinutes || 0);

  useEffect(() => { setExamAiOpen(false); }, [item?.id]);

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
    nextReviewedAnswerText = saved?.reviewedAnswerText ?? nextAnswer,
  ) => {
    if (!item) return false;
    const answers: SessionAnswers = {
      ...(answersRef.current || {}),
      [item.id]: {
        answer: nextAnswer,
        reviewedAnswerText: nextReviewedAnswerText || undefined,
        question: nextQuestion || undefined,
        questionResponse: nextQuestionResponse || undefined,
        review: nextReview || undefined,
        reviewAttempts: nextReviewAttempts,
        answerImageSubmitted: nextAnswerImageSubmitted,
        reviewed_at: nextReview ? new Date().toISOString() : saved?.reviewed_at,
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
      toast.error(isMultipleChoice ? "Selecteer eerst een antwoord." : "Schrijf je antwoord of voeg een foto van je uitwerking toe.");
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
      const photoText = answerImageDataUrl ? await recognizeImageText(answerImageDataUrl) : undefined;
      const submittedAnswerText = getSubmittedExamAnswer(item, answer) || photoText || "";
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: "review",
          question_url: item.questionUrl,
          marking_url: item.markingUrl,
          question_number: item.number,
          question_title: item.title,
          question_max_points: item.maxPoints,
          topic: item.domain,
          student_answer: submittedAnswerText,
          student_answer_type: isMultipleChoice ? "multiple_choice" : "open",
          student_answer_image: answerImageDataUrl || undefined,
          student_answer_image_text: photoText,
        },
      });
      if (data?.error) throw new Error(String(data.error));
      if (error) throw new Error(await getEdgeFunctionErrorMessage(error, "Nakijken is mislukt."));
      const nextReview = data as ExamReview;
      const savedOk = await persistCurrent(
        answer, "", nextReview, index, false, "", nextReviewAttempts, Boolean(answerImageDataUrl),
        submittedAnswerText,
      );
      if (!savedOk) return;
      setReview(nextReview);
      setStudentQuestion("");
      setQuestionResponse("");
      setExamAiOpen(false);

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
    if (!item || isFullExam || askingQuestion || !review) {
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
          subject: session.subject,
          level: session.level,
          question_url: item.questionUrl,
          marking_url: item.markingUrl,
          question_number: item.number,
          question_title: item.title,
          question_max_points: item.maxPoints,
          topic: item.domain,
          student_answer: answer.trim() || saved?.reviewedAnswerText || saved?.answer || "",
          student_question: studentQuestion,
          previous_review: review,
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Je vraag kon niet worden beantwoord.");
      const explanation = String(data?.explanation || data?.verdict || "").trim();
      const sourceNote = String(data?.source_note || "").trim();
      const responseText = [explanation, sourceNote].filter(Boolean).join("\n\n");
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
        answer: getSubmittedExamAnswer(examItem, finalAnswers[examItem.id]?.answer || ""),
        answer_type: examItem.answerType || "open",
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
    if (changingItem || submitting) return;
    setChangingItem(true);
    try {
      setExamAiOpen(false);
      const boundedIndex = Math.max(0, Math.min(items.length - 1, nextIndex));
      const savedOk = await persistCurrent(answer, studentQuestion, review, boundedIndex, true);
      if (!savedOk) return;
      setNavigationDirection(boundedIndex < index ? "previous" : "next");
      setIndex(boundedIndex);
    } finally {
      setChangingItem(false);
    }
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
        <Button className="w-full rounded-xl" onClick={onClose}>Terug naar Examentrainer</Button>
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
          <div className="flex justify-end"><Button className="rounded-xl" onClick={() => void closeAndSave()}>Terug naar Examentrainer</Button></div>
        </div>
      </div>
    );
  }

  return (
    <div className={isFullExam ? "exam-fullscreen-runner fixed inset-0 z-[10000] flex min-h-0 flex-col overflow-hidden bg-background" : "exam-session-runner mx-auto flex h-full min-h-0 max-w-7xl flex-col gap-3 overflow-hidden"}>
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
          <div className="inline-flex min-h-[46px] shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void closeAndSave()}
              className="h-9 w-9 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
              title="Terug naar Examentrainer"
              aria-label="Terug naar Examentrainer"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </div>
          <div className="text-sm text-muted-foreground">{session.subject} · {session.level} · {session.topic_title || "Oefenmix"}</div>
          <Button variant="outline" className="rounded-full" onClick={() => void finishPractice()}><CheckCircle2 className="mr-2 h-4 w-4" /> Sessie afronden</Button>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false} custom={{ direction: navigationDirection, isFullExam }}>
        <motion.div
          key={isFullExam ? item.id : "practice-question-shell"}
          custom={{ direction: navigationDirection, isFullExam }}
          variants={examQuestionVariants}
          initial={isFullExam ? "enter" : false}
          animate="center"
          exit={isFullExam ? "exit" : undefined}
          transition={{ duration: 0.18, ease: "easeInOut" }}
          className="flex min-h-0 flex-1 flex-col gap-3"
        >
      <div className={isFullExam ? "shrink-0 space-y-2 border-b px-4 py-3 md:px-8" : "shrink-0 space-y-2"}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full bg-primary px-2 text-xs font-semibold tabular-nums text-primary-foreground shadow-sm">
              {item.number}
            </span>
            <h1 className="min-w-0 text-xl font-semibold md:text-2xl"><FormulaText text={item.title} /></h1>
          </div>
          <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{index + 1} / {items.length}</span>
        </div>
        <Progress value={((index + 1) / Math.max(1, items.length)) * 100} className="h-1.5 [&>div]:duration-300" />
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" initial={false} custom={{ direction: navigationDirection, isFullExam }}>
          <motion.div
            key={item.id}
            custom={{ direction: navigationDirection, isFullExam }}
            variants={examQuestionVariants}
            initial={isFullExam ? false : "enter"}
            animate="center"
            exit={isFullExam ? undefined : "exit"}
            transition={{ duration: 0.18, ease: "easeInOut" }}
            className={isFullExam
              ? "absolute inset-0 grid min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 overflow-hidden p-3 md:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] md:grid-rows-1 md:p-5"
              : "absolute inset-0 grid min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 overflow-hidden lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)] lg:grid-rows-1"}>
        <Card className="min-h-0 overflow-hidden rounded-2xl">
          <CardContent className="flex h-full flex-col p-0">
            <div className="min-h-0 flex-1">
              <ExamSourcePreview url={item.questionUrl} page={item.page} crop={item.crop} number={item.number} />
            </div>
          </CardContent>
        </Card>

        <Card className={"min-h-0 overflow-hidden rounded-2xl " + (!isFullExam && examAiOpen ? "border-white bg-white shadow-[0_24px_80px_rgba(15,23,42,0.12)] ring-1 ring-black/5" : "")}>
          <AnimatePresence mode="wait" initial={false}>
            {!isFullExam && examAiOpen && item ? (
              <ExamPracticeAssistant
                key={"exam-ai-" + item.id}
                sessionId={session.id}
                userId={session.user_id}
                subject={session.subject}
                level={session.level}
                item={{ id: item.id, number: item.number, title: item.title, domain: item.domain }}
                onClose={() => setExamAiOpen(false)}
              />
            ) : (
              <motion.div
                key="exam-answer-panel"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="h-full min-h-0"
              >
          <CardContent className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4 md:p-5">
            <div className="shrink-0">
              <h2 className="font-semibold">{isFullExam ? "Antwoordblad" : "Jouw antwoord"}</h2>
              {isFullExam && <p className="mt-1 text-sm text-muted-foreground">Vul je uitwerking in. Grutto geeft tijdens het examen geen hints, score of feedback.</p>}
            </div>
            {isMultipleChoice ? (
              <div className="space-y-3">
                <label htmlFor="exam-multiple-choice-answer" className="block text-sm font-medium">
                  Kies het juiste antwoord
                </label>
                <select
                  id="exam-multiple-choice-answer"
                  value={answer}
                  onChange={(event) => {
                    const nextAnswer = event.target.value;
                    setAnswer(nextAnswer);
                    if (!isFullExam) {
                      setReview(nextAnswer === (saved?.answer || "") ? saved?.review || null : null);
                      setStudentQuestion("");
                      setQuestionResponse("");
                      setExamAiOpen(false);
                    }
                  }}
                  className="h-12 w-full rounded-xl border border-input bg-background px-3 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Selecteer je antwoord"
                >
                  <option value="">Selecteer een antwoord…</option>
                  {answerChoices.map((choice) => (
                    <option key={choice.label} value={choice.label}>
                      {choice.label}. {choice.text}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Je kunt je keuze na het nakijken nog één keer aanpassen.
                </p>
              </div>
            ) : (
              <Textarea
                value={answer}
                onChange={(event) => {
                  const nextAnswer = event.target.value;
                  setAnswer(nextAnswer);
                  if (!isFullExam) {
                    setReview(nextAnswer === (saved?.answer || "") ? saved?.review || null : null);
                    setStudentQuestion("");
                    setQuestionResponse("");
                    setExamAiOpen(false);
                  }
                }}
                placeholder="Schrijf hier je antwoord of volledige uitwerking…"
                rows={isFullExam ? 14 : 7}
                className="min-h-[180px] flex-1 resize-y rounded-xl"
              />
            )}
            {!isFullExam && !isMultipleChoice && (answer.includes("\\(") || answer.includes("\\[") || answer.includes("$") || /\$[^$]+\$/.test(answer)) && (
              <div className="rounded-xl border bg-muted/20 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Formuleweergave</p>
                <div className="text-sm"><FormulaText text={answer} /></div>
              </div>
            )}
            {!isFullExam && (
              <>
                {!isMultipleChoice && (
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    className="hidden"
                    onChange={(event) => void handleAnswerPhoto(event)}
                  />
                )}
                <div className="flex items-center gap-2">
                  <Button
                    className="h-11 flex-1 rounded-xl"
                    onClick={() => void checkAnswer()}
                    disabled={checking || !answer.trim() || reviewLimitReached || hasSameReviewedAnswer}
                  >
                    {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    {reviewLimitReached
                      ? "Maximum bereikt"
                      : hasSameReviewedAnswer
                        ? "Al nagekeken"
                        : reviewAttempts > 0
                          ? "Opnieuw nakijken"
                          : "Nakijken"}
                  </Button>
                  {!isMultipleChoice && (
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
                  )}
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
                {!isFullExam && review && hasSameReviewedAnswer && !checking && (
                  <div className="relative isolate">
                    <span aria-hidden="true" className="grutto-ai-launcher-glow pointer-events-none absolute -inset-[2px] rounded-xl" />
                    <Button
                      type="button"
                      variant="outline"
                      className="relative z-10 h-11 w-full rounded-xl border border-[#e5e5e5] bg-white text-[#202020] shadow-sm hover:bg-white hover:text-[#202020]"
                      onClick={() => setExamAiOpen(true)}
                    >
                      <Sparkles className="mr-2 h-4 w-4" />
                      Vraag Grutto AI
                    </Button>
                  </div>
                )}
              </>
            )}
            <div className="mt-auto flex shrink-0 items-center justify-between gap-2 border-t pt-3">
              <Button variant="outline" size="sm" className="rounded-full" disabled={index === 0 || submitting || changingItem} onClick={() => void changeItem(index - 1)}>
                <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Vorige
              </Button>
              {index < items.length - 1
                ? <Button size="sm" className="rounded-full" disabled={submitting || changingItem} onClick={() => void changeItem(index + 1)}>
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
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
          </motion.div>
        </AnimatePresence>
      </div>
        </motion.div>
      </AnimatePresence>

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
