import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PageTitle } from "@/components/PageTitle";
import { ArrowLeft, ArrowRight, BookOpen, Search, Users, ListChecks, GraduationCap, MessageCircle, Layers, FileQuestion, Loader2, ExternalLink } from "lucide-react";
import { getLibrarySets, searchStudySetsForUser, type StudyCatalogBookMatch, type StudySetSearchMatch } from "@/lib/studySets";
import { inferExamLevelFromMagisterYears } from "@/lib/magister";
import { EXAM_SUBJECT_OPTIONS, normalizeExamSubject, type ExamLevel } from "@/data/examDomains";

type TopicRow = { id: string; level: string; subject: string; topic: string; section: string | null; source_name: string; source_url: string; kind: string };
type DomainRow = { id: string; level: string; subject: string; code: string; title: string; parent_code: string | null; source_name: string; source_url: string };
type PublicGroup = { id: string; name: string; bio: string | null; avatar_url: string | null };
type PublicQuestion = { id: string; content: string; created_at: string; authorName: string; authorAvatar: string | null; href: string; source: string };
type ExamPaper = { id: string; level: string; subject: string; exam_year: number | null; period: string; source_name: string; source_page_url: string; question_url: string | null; marking_url: string | null; bundle_url?: string | null };
type SearchData = {
  books: StudyCatalogBookMatch[];
  lists: StudySetSearchMatch[];
  quizzes: StudySetSearchMatch[];
  topics: TopicRow[];
  domains: DomainRow[];
  groups: PublicGroup[];
  questions: PublicQuestion[];
  exams: ExamPaper[];
  profiles: Record<string, { name: string; username: string; avatar_url: string | null }>;
  subjectName: string | null;
  error: string | null;
};

const emptyData: SearchData = {
  books: [], lists: [], quizzes: [], topics: [], domains: [], groups: [], questions: [], exams: [],
  profiles: {}, subjectName: null, error: null,
};

function normalize(value: unknown) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("nl").replace(/[^a-z0-9]+/g, " ").trim();
}

function safePattern(value: string) {
  const clean = value.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
  return clean.length >= 2 ? `%${clean}%` : "";
}

function looksLikeQuestion(value: string) {
  const clean = value.trim();
  return clean.includes("?") || /^(wie|wat|waar|wanneer|waarom|hoe|welke|heeft iemand|kan iemand|weet iemand)\\b/i.test(clean);
}

function SectionHeading({ title, count, icon: Icon }: { title: string; count: number; icon: typeof BookOpen }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">{count} {count === 1 ? "resultaat" : "resultaten"}</span>
    </div>
  );
}

function Section({ title, count, icon, children }: { title: string; count: number; icon: typeof BookOpen; children: ReactNode }) {
  if (!count) return null;
  return <section><SectionHeading title={title} count={count} icon={icon} /><div className="space-y-2">{children}</div></section>;
}

export default function FlashcardSearchResults() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") || "";
  const [inputValue, setInputValue] = useState(query);
  const [data, setData] = useState<SearchData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [examLoading, setExamLoading] = useState(false);

  useEffect(() => setInputValue(query), [query]);

  useEffect(() => {
    if (!user || query.trim().length < 2) {
      setData(emptyData);
      setLoading(false);
      return;
    }
    let active = true;
    const run = async () => {
      setLoading(true);
      setExamLoading(false);
      setData(emptyData);
      const db = supabase as any;
      const pattern = safePattern(query);
      try {
        const [librarySets, subjectRowsResult, profileResult, yearsResult, topicResult, groupResult, publicationResult] = await Promise.all([
          getLibrarySets(user.id),
          db.from("subjects").select("id,name").eq("user_id", user.id),
          db.from("exam_profiles").select("level,selected_subjects").eq("user_id", user.id).maybeSingle(),
          db.from("magister_years").select("label,begin_date,end_date").eq("user_id", user.id),
          db.from("exam_topics").select("id,level,subject,topic,section,source_name,source_url,kind").ilike("topic", pattern).order("topic").limit(40),
          db.from("study_groups").select("id,name,bio,avatar_url").eq("is_public", true).or(`name.ilike.${pattern},bio.ilike.${pattern}`).order("updated_at", { ascending: false }).limit(20),
          db.from("publications").select("id,content,created_at,user_id").ilike("content", pattern).order("created_at", { ascending: false }).limit(15),
        ]);
        if (!active) return;

        const catalogResults = await searchStudySetsForUser(
          user.id,
          query,
          librarySets,
          (subjectRowsResult.data || []).map((row: any) => ({ id: row.id, name: row.name })),
        );
        if (!active) return;

        const subjectName = catalogResults.books[0]?.subjectName
          || catalogResults.methods[0]?.subjectName
          || null;
        const matchingLists = [...catalogResults.publicSets, ...catalogResults.owned]
          .filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index);
        const matchingQuizzes = matchingLists.filter((item) =>
          /quiz|toets|oefentoets|proefwerk|overhoring/.test(normalize(item.title + " " + item.description))
        );

        let topics = (topicResult.data || []) as TopicRow[];
        if (subjectName) {
          const { data: subjectTopics } = await db.from("exam_topics")
            .select("id,level,subject,topic,section,source_name,source_url,kind")
            .eq("subject", subjectName)
            .order("topic")
            .limit(60);
          if (subjectTopics?.length) topics = subjectTopics as TopicRow[];
        }

        let domains: DomainRow[] = [];
        if (subjectName) {
          const { data: domainRows } = await db.from("exam_domains")
            .select("id,level,subject,code,title,parent_code,source_name,source_url")
            .eq("subject", subjectName)
            .eq("syllabus_year", 2027)
            .order("code")
            .limit(50);
          domains = (domainRows || []).filter((row: DomainRow) =>
            normalize(row.subject + " " + row.code + " " + row.title).includes(normalize(query))
            || normalize(subjectName).includes(normalize(query))
          );
        }

        let groups = (groupResult.data || []) as PublicGroup[];
        let questionRows: PublicQuestion[] = [];
        const userIds = [...new Set([
          ...(publicationResult.data || []).map((row: any) => row.user_id),
          ...matchingLists.map((item) => item.ownerId),
        ].filter(Boolean))];
        let publicationProfiles: any[] = [];
        if (userIds.length) {
          const { data: profiles } = await db.from("profiles")
            .select("user_id,username,full_name,display_name,avatar_url")
            .in("user_id", userIds);
          publicationProfiles = profiles || [];
        }
        questionRows = (publicationResult.data || []).map((row: any) => {
          const profile = publicationProfiles.find((item) => item.user_id === row.user_id);
          return {
            id: row.id,
            content: row.content || "",
            created_at: row.created_at,
            authorName: profile?.display_name || profile?.full_name || profile?.username || "Leerling",
            authorAvatar: profile?.avatar_url || null,
            href: profile?.username ? `/profiel/${encodeURIComponent(profile.username)}` : "/ontdekken",
            source: "Vraag van een gebruiker",
          };
        }).filter((row: PublicQuestion) => row.content.trim().length > 0).slice(0, 15);

        const { data: matchingGroupMessages } = await db.from("group_messages")
          .select("id,group_id,content,created_at,sender_id")
          .ilike("content", pattern)
          .order("created_at", { ascending: false })
          .limit(30);
        const messageGroupIds = [...new Set((matchingGroupMessages || []).map((row: any) => row.group_id).filter(Boolean))];
        let publicMessageGroups: Array<{ id: string; name: string }> = [];
        if (messageGroupIds.length) {
          const { data: visibleGroups } = await db.from("study_groups")
            .select("id,name")
            .in("id", messageGroupIds)
            .eq("is_public", true);
          publicMessageGroups = visibleGroups || [];
        }
        const publicMessageGroupIds = new Set(publicMessageGroups.map((group) => group.id));
        const visibleGroupMessages = (matchingGroupMessages || []).filter((row: any) => publicMessageGroupIds.has(row.group_id));
        const senderIds = [...new Set(visibleGroupMessages.map((row: any) => row.sender_id).filter(Boolean))];
        let senders: any[] = [];
        if (senderIds.length) {
          const { data: profiles } = await db.from("profiles")
            .select("user_id,username,full_name,display_name,avatar_url")
            .in("user_id", senderIds);
          senders = profiles || [];
        }
        for (const row of visibleGroupMessages) {
          const profile = senders.find((item) => item.user_id === row.sender_id);
          const group = publicMessageGroups.find((item) => item.id === row.group_id);
          if (!row.content || !looksLikeQuestion(row.content)) continue;
          questionRows.push({
            id: "group-" + row.id,
            content: row.content,
            created_at: row.created_at,
            authorName: profile?.display_name || profile?.full_name || profile?.username || "Leerling",
            authorAvatar: profile?.avatar_url || null,
            href: "/groep/" + row.group_id,
            source: group?.name || "Openbare groep",
          });
        }
        questionRows = questionRows.filter((row) => looksLikeQuestion(row.content));

        const profiles: SearchData["profiles"] = {};
        for (const item of publicationProfiles) {
          profiles[item.user_id] = {
            name: item.display_name || item.full_name || item.username || "Leerling",
            username: item.username || "",
            avatar_url: item.avatar_url || null,
          };
        }

        setData({
          books: catalogResults.books,
          lists: matchingLists,
          quizzes: matchingQuizzes,
          topics,
          domains,
          groups,
          questions: questionRows.slice(0, 20),
          exams: [],
          profiles,
          subjectName,
          error: null,
        });

        const examSubject = subjectName ? normalizeExamSubject(subjectName) : "";
        const allowedSubject = EXAM_SUBJECT_OPTIONS.includes(examSubject);
        const savedLevel = profileResult.data?.level === "HAVO" || profileResult.data?.level === "VWO"
          ? profileResult.data.level as ExamLevel
          : "";
        const level = (savedLevel || inferExamLevelFromMagisterYears(yearsResult.data || [])) as ExamLevel | "";
        if (allowedSubject && level) {
          setExamLoading(true);
          const { data: examCatalog, error } = await supabase.functions.invoke("exam-catalog", {
            body: { level, subject: examSubject },
          });
          if (active && !error && !examCatalog?.error) {
            setData((current) => ({
              ...current,
              exams: ((examCatalog?.papers || []) as ExamPaper[])
                .filter((paper) => paper.question_url || paper.bundle_url)
                .slice(0, 12),
            }));
          }
          if (active) setExamLoading(false);
        }
      } catch (error) {
        console.error("Flashcard-zoekresultaten konden niet worden geladen:", error);
        if (active) setData((current) => ({ ...current, error: "Een deel van de zoekresultaten kon niet worden geladen. Probeer het opnieuw." }));
        if (active) setExamLoading(false);
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => { active = false; };
  }, [user?.id, query]);

  const resultCount = useMemo(() =>
    data.books.length + data.domains.length + data.lists.length + data.topics.length
    + data.quizzes.length + data.groups.length + data.questions.length + data.exams.length,
  [data]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = inputValue.trim();
    if (next.length >= 2) setSearchParams({ q: next });
  };

  const openBook = (book: StudyCatalogBookMatch) => {
    const grade = "6 vwo";
    navigate(`/flashcards/lesmethoden/${encodeURIComponent(book.methodId)}?book=${encodeURIComponent(book.id)}&grade=${encodeURIComponent(grade)}`);
  };

  if (!user) return null;

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" onClick={() => navigate("/flashcards")} aria-label="Terug naar Flashcards">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <PageTitle>Zoekresultaten</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">Resultaten in boeken, flashcards en lesmateriaal</p>
        </div>
        <form onSubmit={submit} className="flex w-full gap-2 sm:w-auto sm:min-w-[320px]">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={inputValue} onChange={(event) => setInputValue(event.target.value)} placeholder="Zoek in Flashcards..." className="h-11 rounded-full pl-9" aria-label="Zoek in Flashcards" />
          </div>
          <Button type="submit" className="h-11 rounded-full px-4" disabled={inputValue.trim().length < 2}>Zoeken</Button>
        </form>
      </div>

      <div className="rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
        {loading ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Zoeken naar “{query}”...</span> : <><span className="font-medium text-foreground">{resultCount}</span> resultaten voor <span className="font-medium text-foreground">“{query}”</span>{data.subjectName ? ` · Vak: ${data.subjectName}` : ""}</>}
      </div>

      {data.error && <p className="text-sm text-destructive">{data.error}</p>}
      {loading ? (
        <div className="flex min-h-[220px] items-center justify-center text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : resultCount === 0 && !examLoading ? (
        <Card className="rounded-2xl"><CardContent className="p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted"><Search className="h-5 w-5 text-muted-foreground" /></div>
          <p className="font-semibold">Geen resultaten gevonden</p>
          <p className="mt-1 text-sm text-muted-foreground">Probeer een andere zoekterm of zoek op vak, lesmethode, boek of onderwerp.</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-7">
          <Section title="Boeken" count={data.books.length} icon={BookOpen}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {data.books.map((book) => (
                <button key={book.id} type="button" onClick={() => openBook(book)} className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50 hover:shadow-sm">
                  {book.coverUrl
                    ? <img src={book.coverUrl} alt="" className="h-20 w-14 shrink-0 rounded-lg border object-cover" loading="lazy" />
                    : <span className="flex h-20 w-14 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><BookOpen className="h-6 w-6" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{book.title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{[book.educationLevel, book.edition].filter(Boolean).join(" · ")}</span>
                    <span className="mt-1 block text-sm font-medium text-primary">{book.subjectName} · {book.methodName}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          </Section>

          <Section title="Officiële lijsten" count={data.domains.length} icon={ListChecks}>
            {data.domains.map((domain) => (
              <div key={domain.id} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
                <span className="w-10 shrink-0 text-center text-sm font-bold text-primary">{domain.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{domain.title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{domain.source_name} · {domain.level} · 2027</span>
                </span>
                <span className="hidden text-xs text-muted-foreground sm:block">{domain.subject}</span>
              </div>
            ))}
          </Section>

          <Section title="Lijsten van gebruikers" count={data.lists.length} icon={Layers}>
            {data.lists.slice(0, 12).map((item) => (
              <button key={item.id} type="button" onClick={() => navigate("/flashcards/" + item.id)} className="flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-xl">{item.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{item.title}</span>
                  <span className="mt-1 block truncate text-sm text-muted-foreground">{data.profiles[item.ownerId]?.username ? "@" + data.profiles[item.ownerId].username + " · " : ""}{item.subjectName || item.methodName || "Flashcards"} · {item.cardsCount} kaarten</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </Section>

          <Section title="Onderwerpen" count={data.topics.length} icon={GraduationCap}>
            {data.topics.map((topic) => (
              <div key={topic.id} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><BookOpen className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{topic.topic}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{[topic.section, topic.subject, topic.level].filter(Boolean).join(" · ")}</span>
                </span>
                {topic.source_url && <a href={topic.source_url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 text-xs font-medium text-primary">Bron <ExternalLink className="h-3 w-3" /></a>}
              </div>
            ))}
          </Section>

          <Section title="Quizzen van gebruikers" count={data.quizzes.length} icon={FileQuestion}>
            {data.quizzes.map((item) => (
              <button key={item.id} type="button" onClick={() => navigate("/flashcards/" + item.id)} className="flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><FileQuestion className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{item.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{item.cardsCount} vragen/kaarten</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </Section>

          <Section title="Groepen" count={data.groups.length} icon={Users}>
            <div className="grid gap-3 sm:grid-cols-2">
              {data.groups.map((group) => (
                <button key={group.id} type="button" onClick={() => navigate("/groep/" + group.id)} className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50">
                  <Avatar className="h-11 w-11 shrink-0"><AvatarImage src={group.avatar_url || undefined} /><AvatarFallback><Users className="h-4 w-4" /></AvatarFallback></Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{group.name}</span>
                    <span className="mt-1 block line-clamp-1 text-sm text-muted-foreground">{group.bio || "Openbare studiegroep"}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          </Section>

          <Section title="Vragen van gebruikers" count={data.questions.length} icon={MessageCircle}>
            {data.questions.map((question) => (
              <button key={question.id} type="button" onClick={() => navigate(question.href)} className="flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50">
                <Avatar className="h-10 w-10 shrink-0"><AvatarImage src={question.authorAvatar || undefined} /><AvatarFallback>{question.authorName.slice(0, 1).toUpperCase()}</AvatarFallback></Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block line-clamp-2 font-medium">{question.content}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{question.authorName} · {question.source}</span>
                </span>
                <MessageCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </Section>

          <Section title="Volledige examens" count={data.exams.length} icon={GraduationCap}>
            {data.exams.map((paper) => (
              <a key={paper.id} href={paper.bundle_url || paper.question_url || paper.source_page_url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary/50">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><GraduationCap className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{paper.exam_year || "Examen"} · {paper.period} · {paper.level} {paper.subject}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{paper.source_name}</span>
                </span>
                <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
              </a>
            ))}
            {examLoading && <div className="flex items-center gap-2 rounded-2xl border bg-card p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Examenarchief laden…</div>}
          </Section>
        </div>
      )}
    </div>
  );
}
