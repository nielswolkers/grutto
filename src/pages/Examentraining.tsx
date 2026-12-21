import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2,
  Clock3, ExternalLink, GraduationCap, Loader2, Play, RotateCcw,
  Sparkles, Target, Trophy,
} from "lucide-react";
import {
  examDomainSeeds, EXAM_DOMAINS_SOURCES, EXAM_SUBJECT_OPTIONS, BIOLOGY_THEME_SEEDS,
  type ExamLevel, normalizeExamSubject,
} from "@/data/examDomains";
import { inferExamLevelFromMagisterYears } from "@/lib/magister";
import { ExamSourcePreview } from "@/components/ExamSourcePreview";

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
  norming_url?: string | null;
  duration_minutes?: number | null;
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
type SessionAnswer = { answer?: string; question?: string; review?: ExamReview; currentIndex?: number };
type SessionAnswers = Record<string, SessionAnswer> & {
  __meta?: {
    currentIndex?: number;
    durationMinutes?: number;
    normingUrl?: string | null;
    examResult?: {
      earned_points: number;
      total_points: number;
      grade: number | null;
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
function sourceTitle(paper: ExamPaper) {
  return [paper.subject, paper.exam_year || "", paper.period].filter(Boolean).join(" · ");
}
function makeSessionTitle(subject: string, topic: string, mode: string) {
  if (topic) return subject + " · " + topic + " · " + (mode === "mixed" ? "Oefenmix" : "Gericht oefenen");
  return subject + " · " + (mode === "full" ? "Examen oefenen" : "Oefenmix");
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

  const domainCatalogue = domainRows.length ? domainRows.map((row: any) => ({ level: row.level, subject: row.subject, code: row.code, title: row.title, parentCode: row.parent_code, ce: row.ce, syllabusYear: row.syllabus_year, sourceName: row.source_name, sourceUrl: row.source_url, keywords: row.keywords || [] })) : examDomainSeeds;
  const domains = useMemo(() => domainCatalogue.filter((item: any) =>
    item.level === level && item.subject === subject && item.ce && !["M", "O", "P", "B", "C", "D"].includes(item.code)
  ), [domainCatalogue, level, subject]);
  const biologyTopics = useMemo(() => BIOLOGY_THEME_SEEDS.filter((item) => item.level === level), [level]);
  const sourceTopics = useMemo(() => {
    const dynamic = [
      ...(catalog?.topic_questions || []).map((item) => ({
        topic: item.title || item.topic,
        section: item.topic || item.title,
        sourceUrl: item.source_url,
        sourceName: item.source_name,
      })),
      ...(catalog?.theme_resources || []).map((item) => ({ topic: item.title, section: item.topic, sourceUrl: item.source_url, sourceName: item.source_name })),
    ];
    const unique = new Map<string, { topic: string; section: string; sourceUrl: string; sourceName: string }>();
    [...biologyTopics.map((item) => ({ topic: item.topic, section: item.section, sourceUrl: item.sourceUrl, sourceName: item.sourceName })), ...storedTopics, ...dynamic].forEach((item) => {
      if (item.topic?.trim()) unique.set(normalized(item.section) + "|" + normalized(item.topic), item as any);
    });
    return [...unique.values()];
  }, [biologyTopics, catalog, storedTopics]);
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
    ? activeProgress.find((row) => normalized(row.domain_title || "") === normalized(selectedTopic))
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
        ? domains.find((candidate: any) => {
            const topicText = normalized(selectedTopic);
            const titleText = normalized(candidate.title);
            return titleText.includes(topicText) || topicText.includes(titleText) ||
              candidate.keywords?.some((keyword: string) => topicText.includes(normalized(keyword)) || normalized(keyword).includes(topicText));
          })
        : null;
      const domain = targetPaper ? null : selectedDomain || (selectedTopic ? null : chosenDomain || weakestDomain);
      const topic = targetPaper ? "" : selectedTopic || domain?.title || weakestObservedTopic?.domain_title || "";
      const domainCode = domain?.code || selectedObservedTopic?.domain_code || (selectedTopic
        ? normalized(selectedTopic).replace(/\s+/g, "-")
        : weakestObservedTopic?.domain_code || "MIX");
      const keywords = domain?.keywords || [];
      let items: ExamItem[] = [];
      let examDurationMinutes: number | null = targetPaper?.duration_minutes ?? null;

      if (targetPaper && !targetPaper.marking_url) {
        throw new Error("Dit examen heeft geen gevonden officieel correctievoorschrift en kan daarom niet betrouwbaar worden afgenomen.");
      }

      if (subject === "Natuurkunde" && catalog.topic_questions?.length && !targetPaper) {
        const matching = catalog.topic_questions.filter((item) =>
          !topic || matchesTopic(item, topic, keywords)
        );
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
            items.push({
              id: sourceItem.id + "-" + question.number,
              title: question.title,
              number: question.number,
              domain: questionDomain,
              domainCode: domainCode === "MIX" ? normalized(questionDomain).replace(/\s+/g, "-") : domainCode,
              maxPoints: question.max_points,
              page: question.page,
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
            normalized(resource.title).includes(normalized(selectedTopic)) ||
            normalized(selectedTopic).includes(normalized(resource.title)) ||
            normalized(resource.topic).includes(normalized(selectedTopic))
          ).slice(0, 3);
          for (const resource of themedResources) {
            const { data, error } = await supabase.functions.invoke("exam-coach", {
              body: { mode: "find", topic: selectedTopic, question_url: resource.source_url },
            });
            if (error || data?.error) continue;
            for (const question of (data?.questions || [])) {
              items.push({
                id: resource.id + "-" + question.number,
                title: question.title,
                number: question.number,
                domain: question.domain || selectedTopic,
                domainCode,
                maxPoints: question.max_points,
                page: question.page,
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
        const papers = targetPaper
          ? [targetPaper]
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
          if (error || data?.error) continue;
          if (targetPaper && data?.duration_minutes) examDurationMinutes = data.duration_minutes;
          for (const question of (data?.questions || [])) {
            items.push({
              id: paper.id + "-" + question.number,
              title: question.title,
              number: question.number,
              domain: question.domain || topic,
              domainCode: domainCode === "MIX" ? normalized(question.domain || topic || subject).replace(/\s+/g, "-") : domainCode,
              maxPoints: question.max_points,
              page: question.page,
              questionUrl: paper.question_url as string,
              markingUrl: paper.marking_url,
              sourceName: paper.source_name,
              paperTitle: sourceTitle(paper),
              reason: question.reason,
              scoreBasis: question.score_basis || "none",
            });
          }
          if (items.length >= (targetPaper ? 40 : 10)) break;
        }
      }

      if (!items.length) {
        throw new Error("Voor deze selectie zijn geen bestaande vraagonderdelen betrouwbaar herkend. Grutto genereert geen examenvragen.");
      }

      if (targetPaper) {
        const unknownScores = items.filter((item) => item.maxPoints === null || item.maxPoints === undefined);
        if (unknownScores.length) {
          throw new Error("Het officiële correctievoorschrift kon niet voor alle vraagonderdelen worden gekoppeld. Dit examen is nog niet geschikt voor een volledige cijferberekening.");
        }
        if (!examDurationMinutes) examDurationMinutes = 180;
      }

      const sessionMode = targetPaper ? "full" : "practice";
      const title = targetPaper ? sourceTitle(targetPaper) + " · Volledig oefenexamen" : makeSessionTitle(subject, topic, "practice");
      const initialAnswers: SessionAnswers = targetPaper ? {
        __meta: {
          durationMinutes: examDurationMinutes,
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
    const grouped = new Map<string, { title: string; earned: number; total: number; attempts: number }>();
    (result.results || []).forEach((row: any) => {
      const item = itemMap.get(row.id);
      if (!item?.domainCode || row.score == null || row.max_points == null) return;
      const previous = grouped.get(item.domainCode) || { title: item.domain || item.domainCode, earned: 0, total: 0, attempts: 0 };
      previous.earned += Number(row.score);
      previous.total += Number(row.max_points);
      previous.attempts += 1;
      grouped.set(item.domainCode, previous);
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
        void db.from("exam_sessions").update({ answers: next.answers }).eq("id", next.id);
        void db.from("exam_progress").select("*").eq("user_id", user?.id).then(({ data }) => setProgressRows(data || []));
      }}
    />;
  }

  const subjectOptions = [...new Set([...schoolSubjects, ...EXAM_SUBJECT_OPTIONS])].filter((name) => level !== "HAVO" || !["Grieks", "Latijn", "Wiskunde C"].includes(name));
  const recommendation = activeSessionCandidate
    ? "Je hebt een oefensessie openstaan. Ga verder waar je gebleven was."
    : selectedTopic
      ? "Je oefent uitsluitend met bestaande opgaven over " + selectedTopic + "."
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
          <p className="mt-1 text-muted-foreground">Oefen met originele centrale examens en geselecteerd thematisch bronmateriaal. Alleen officiële correctievoorschriften leveren officiële punten op. Grutto kiest wat je nu het beste kunt doen.</p>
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
              <Button variant="ghost" size="sm" onClick={() => void loadCatalog()}><RotateCcw className="mr-2 h-3.5 w-3.5" /> Examenbank opnieuw laden</Button>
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
            <p className="mb-4 text-sm text-muted-foreground">De domeinen zijn gebaseerd op de officiële syllabus. SE-only onderdelen zijn niet opgenomen als CE-oefenstof.</p>
            {domains.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {domains.map((domain) => {
                  const row = activeProgress.find((item) => item.domain_code === domain.code);
                  const attempts = Number(row?.attempts || 0);
                  const total = Number(row?.total_points || 0);
                  const percent = total > 0 ? Math.round((Number(row?.earned_points || 0) / total) * 100) : null;
                  return <button key={domain.code} onClick={() => {
                    setTopicCode(domain.code);
                    setSelectedTopic("");
                    setActiveTab("today");
                  }} className={"rounded-xl border p-3 text-left transition-colors hover:bg-muted/50 " + (topicCode === domain.code ? "border-primary bg-primary/5" : "")}>
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{domain.code} · {domain.title}</span>{percent !== null && <Badge variant="outline">{percent}%</Badge>}</div>
                    <p className="mt-1 text-xs text-muted-foreground">{attempts ? attempts + " nakijkmomenten" : "Nog niet geoefend"}</p>
                  </button>;
                })}
              </div>
            ) : activeProgress.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {activeProgress.map((row) => <button key={row.domain_code} type="button" onClick={() => { setSelectedTopic(row.domain_title || row.domain_code); setActiveTab("today"); }} className="rounded-xl border p-3 text-left hover:bg-muted/50">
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
                      {topics.map((topic) => <Button key={topic.section + topic.topic} type="button" size="sm" variant={selectedTopic === topic.topic ? "default" : "outline"} className="rounded-full" onClick={() => setSelectedTopic(topic.topic)}>{topic.topic}</Button>)}
                    </div>}
                  </div>
                ))}
              </div>
              {selectedTopic && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
                <p className="text-sm">Geselecteerd: <strong>{selectedTopic}</strong></p>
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
  onFinish: () => void;
  onUpdated: (session: SessionRow) => void;
}) {
  const [index, setIndex] = useState(() => {
    const savedIndex = Number(session.answers?.__meta?.currentIndex ?? 0);
    const lastIndex = Math.max(0, (session.items?.length || 1) - 1);
    return Math.max(0, Math.min(lastIndex, Number.isFinite(savedIndex) ? savedIndex : 0));
  });
  const [answer, setAnswer] = useState(session.answers?.[session.items?.[0]?.id]?.answer || "");
  const [studentQuestion, setStudentQuestion] = useState(session.answers?.[session.items?.[0]?.id]?.question || "");
  const [review, setReview] = useState<ExamReview | null>(session.answers?.[session.items?.[0]?.id]?.review || null);
  const [checking, setChecking] = useState(false);
  const items = session.items || [];
  const item = items[index];
  const saved = item ? session.answers?.[item.id] : undefined;

  useEffect(() => {
    setAnswer(saved?.answer || "");
    setStudentQuestion(saved?.question || "");
    setReview(saved?.review || null);
  }, [item?.id, saved?.answer, saved?.question, saved?.review]);

  const persistAnswer = async (
    nextAnswer: string,
    nextQuestion: string,
    nextReview: ExamReview | null,
    notify = true,
    nextIndex = index,
  ) => {
    if (!item) return;
    const answers: SessionAnswers = {
      ...(session.answers || {}),
      [item.id]: { answer: nextAnswer, question: nextQuestion || undefined, review: nextReview || undefined },
      __meta: { ...(session.answers?.__meta || {}), currentIndex: nextIndex },
    };
    const next = { ...session, answers };
    const { error } = await db.from("exam_sessions").update({ answers }).eq("id", session.id);
    if (error) toast.error("Je antwoord kon niet worden opgeslagen.");
    if (notify) onUpdated(next);
  };

  const checkAnswer = async () => {
    if (!item || checking) return;
    if (!answer.trim() && !studentQuestion.trim()) {
      toast.error("Schrijf je antwoord of stel een vraag over deze opgave.");
      return;
    }
    if (saved?.review && (saved.answer || "") === answer && (saved.question || "") === studentQuestion) {
      toast.info("Deze versie van je antwoord is al nagekeken.");
      return;
    }
    setChecking(true);
    try {
      const { data, error } = await supabase.functions.invoke("exam-coach", {
        body: {
          mode: studentQuestion.trim() && !answer.trim() ? "explain" : "review", question_url: item.questionUrl, marking_url: item.markingUrl,
          question_number: item.number, question_title: item.title, topic: item.domain,
          student_answer: answer,
          student_question: studentQuestion,
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Nakijken mislukt.");
      const nextReview = data as ExamReview;
      setReview(nextReview);
      await persistAnswer(answer, studentQuestion, nextReview, false);

      if (answer.trim() && item.domainCode) {
        const existing = await db.from("exam_progress").select("*")
          .eq("user_id", session.user_id).eq("level", session.level)
          .eq("subject", session.subject).eq("domain_code", item.domainCode).maybeSingle();
        const previous = existing.data || {};
        // exam_progress represents the latest checked result per question.
        // Rechecking an edited answer replaces that question's previous
        // contribution instead of incorrectly adding the same question twice.
        const previousQuestionScore = saved?.review?.score;
        const previousQuestionMaxPoints = saved?.review?.max_points;
        const hasPreviousOfficialScore = previousQuestionScore != null
          && previousQuestionMaxPoints != null
          && Number.isFinite(Number(previousQuestionScore))
          && Number.isFinite(Number(previousQuestionMaxPoints));
        const hasOfficialScore = nextReview.score !== null
          && nextReview.score !== undefined
          && nextReview.max_points !== null
          && nextReview.max_points !== undefined
          && Number.isFinite(Number(nextReview.score))
          && Number.isFinite(Number(nextReview.max_points));
        const earned = Math.max(0,
          Number(previous.earned_points || 0)
          - (hasPreviousOfficialScore ? Number(previousQuestionScore || 0) : 0)
          + (hasOfficialScore ? Number(nextReview.score || 0) : 0)
        );
        const total = Math.max(0,
          Number(previous.total_points || 0)
          - (hasPreviousOfficialScore ? Number(previousQuestionMaxPoints || 0) : 0)
          + (hasOfficialScore ? Number(nextReview.max_points || 0) : 0)
        );
        const scoredAttempts = Math.max(0,
          Number(previous.scored_attempts || 0)
          - (hasPreviousOfficialScore ? 1 : 0)
          + (hasOfficialScore ? 1 : 0)
        );
        const { error: progressError } = await db.from("exam_progress").upsert({
          user_id: session.user_id, level: session.level, subject: session.subject,
          domain_code: item.domainCode, domain_title: item.domain || item.domainCode,
          // Attempts counts unique question parts, not repeat submissions.
          attempts: Number(previous.attempts || 0) + (saved?.review ? 0 : 1),
          scored_attempts: scoredAttempts,
          earned_points: earned, total_points: total,
          last_practiced_at: new Date().toISOString(),
        }, { onConflict: "user_id,level,subject,domain_code" });
        if (progressError) {
          console.error("Examenvoortgang bijwerken mislukt:", progressError);
          toast.error("Je antwoord is opgeslagen, maar je voortgang kon niet worden bijgewerkt.");
        }
      }
      onUpdated({
        ...session,
        answers: {
          ...(session.answers || {}),
          [item.id]: { answer, question: studentQuestion || undefined, review: nextReview },
        },
      });
      toast.success(studentQuestion.trim() && !answer.trim() ? "Grutto heeft je vraag over de originele opgave beantwoord." : "Je antwoord is nagekeken op basis van de examenbron.");
    } catch (error: any) {
      toast.error(error?.message || "Nakijken is niet gelukt.");
    } finally {
      setChecking(false);
    }
  };

  const finishCurrentSession = async () => {
    if (item) await persistAnswer(answer, studentQuestion, review);
    onFinish();
  };

  const closeAndSave = async () => {
    if (item) await persistAnswer(answer, studentQuestion, review);
    onClose();
  };

  const changeItem = async (nextIndex: number) => {
    const boundedIndex = Math.max(0, Math.min(items.length - 1, nextIndex));
    if (item) await persistAnswer(answer, studentQuestion, review, true, boundedIndex);
    setIndex(boundedIndex);
  };

  if (!item) return <div className="p-8">Deze oefensessie bevat geen opgaven.</div>;
  const sourceUrl = item.page && item.questionUrl.toLowerCase().endsWith(".pdf")
    ? item.questionUrl + "#page=" + item.page
    : item.questionUrl;

  return (
    <div className="mx-auto flex min-h-[calc(100vh-7rem)] max-w-7xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => void closeAndSave()} className="-ml-2"><ArrowLeft className="mr-2 h-4 w-4" /> Terug naar overzicht</Button>
        <div className="text-sm text-muted-foreground">{session.subject} · {session.level} · {session.topic_title || "Oefenmix"}</div>
        <Button variant="outline" className="rounded-full" onClick={() => void finishCurrentSession()}><CheckCircle2 className="mr-2 h-4 w-4" /> Sessie afronden</Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{session.title}</h1><span className="text-sm tabular-nums text-muted-foreground">{index + 1} / {items.length}</span></div>
        <Progress value={((index + 1) / Math.max(1, items.length)) * 100} className="h-2" />
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)]">
        <Card className="min-h-[520px] overflow-hidden rounded-2xl">
          <CardContent className="flex h-full flex-col p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
              <div><Badge variant="secondary">{item.domain || session.subject}</Badge><h2 className="mt-1 font-semibold">{item.number} · {item.title}</h2><p className="text-xs text-muted-foreground">{item.paperTitle} · {item.sourceName}</p></div>
              <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">Open origineel <ExternalLink className="h-3 w-3" /></a>
            </div>
            {item.reason && <p className="border-b bg-muted/30 px-4 py-2 text-xs text-muted-foreground">{item.reason}</p>}
            <iframe title="Originele examenvraag" src={sourceUrl} className="min-h-[430px] flex-1 bg-muted/20" />
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardContent className="space-y-4 p-5">
            <div><h2 className="font-semibold">Jouw antwoord</h2><p className="mt-1 text-sm text-muted-foreground">Maak eerst zelf de opgave of stel een vraag. Grutto AI gebruikt de oorspronkelijke examenbron en de beschikbare correctie-/antwoordbron.</p></div>
            <Textarea value={answer} onChange={(event) => { setAnswer(event.target.value); setReview(null); }} placeholder="Schrijf hier je antwoord of uitwerking…" rows={7} className="resize-y rounded-xl" />
            <Textarea value={studentQuestion} onChange={(event) => { setStudentQuestion(event.target.value); setReview(null); }} placeholder="Of stel een vraag over deze opgave (optioneel)…" rows={3} className="resize-y rounded-xl" />
            <Button className="h-11 w-full rounded-xl" onClick={() => void checkAnswer()} disabled={checking || (!answer.trim() && !studentQuestion.trim())}>
              {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              {studentQuestion.trim() && !answer.trim() ? "Vraag Grutto AI om uitleg" : "Laat Grutto AI nakijken"}
            </Button>
            {review && <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Feedback</span>
                {review.score !== null && review.max_points !== null
                  ? <Badge variant="outline">AI-inschatting · {review.score} / {review.max_points} punten</Badge>
                  : <Badge variant="secondary">Geen score-indicatie beschikbaar</Badge>}
              </div>
              {review.verdict && <p className="text-sm font-medium">{review.verdict}</p>}
              {review.explanation && <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uitleg</p><p className="whitespace-pre-wrap text-sm">{review.explanation}</p></div>}
              {review.criteria?.length > 0 && <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Beoordelingspunten</p>
                {review.criteria.map((criterion, i) => <div key={i} className="border-t pt-2 text-sm">
                  <p className="font-medium">{criterion.criterion}</p>
                  {criterion.feedback && <p className="text-muted-foreground">{criterion.feedback}</p>}
                </div>)}
              </div>}
              {review.next_step && <div className="rounded-lg bg-background p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Volgende stap</p><p className="mt-1 text-sm">{review.next_step}</p></div>}
              {review.source_note && <p className="text-xs text-muted-foreground">{review.source_note}</p>}
              <p className="text-xs text-muted-foreground">Betrouwbaarheid: {review.confidence}. De AI-inschatting vervangt nooit het officiële correctievoorschrift.</p>
            </div>}
            {item.markingUrl && <a href={item.markingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary">Officieel correctievoorschrift <ExternalLink className="h-3 w-3" /></a>}
            <div className="flex items-center justify-between border-t pt-3">
              <Button variant="outline" size="sm" className="rounded-full" disabled={index === 0} onClick={() => void changeItem(index - 1)}><ArrowLeft className="mr-1 h-3.5 w-3.5" /> Vorige</Button>
              {index < items.length - 1
                ? <Button size="sm" className="rounded-full" onClick={() => void changeItem(index + 1)}>Volgende <ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>
                : <Button size="sm" className="rounded-full" onClick={() => void finishCurrentSession()}><Trophy className="mr-1 h-3.5 w-3.5" /> Afronden</Button>}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
