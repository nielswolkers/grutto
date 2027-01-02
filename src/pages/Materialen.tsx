import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SubjectPackageSelector } from "@/components/SubjectPackageSelector";
import { Input } from "@/components/ui/input";
import { Plus, Clock, Users, BookOpen, Pencil, Sparkles, ChevronDown, Search, X } from "lucide-react";
import { getLibrarySets } from "@/lib/studySets";
import { filterVisibleStudySubjects, getCurrentMagisterCourses } from "@/lib/magister";
import { StudySet } from "@/types/study";
import StudySetDetail from "@/components/study/StudySetDetail";
import CreateStudySet from "@/components/study/CreateStudySet";
import SubjectEditDialog from "@/components/study/SubjectEditDialog";
import ImportStudySetDialog from "@/components/study/ImportStudySetDialog";
import { toast } from "sonner";
import { FileUpload } from "@/components/files/FileUpload";
import { FileList } from "@/components/files/FileList";
import { FolderDialog } from "@/components/files/FolderDialog";
import { FolderCard } from "@/components/files/FolderCard";
import { useAuth } from "@/hooks/useAuth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { format, formatDistanceToNow } from "date-fns";
import { nl } from "date-fns/locale";
import { PageTitle } from "@/components/PageTitle";
import { searchStudySetsForUser } from "@/lib/studySets";
import type { StudySetSearchResults } from "@/lib/studySets";
import { Loader2 } from "lucide-react";

const MAIN_TABS = [
  { key: "recent" as const, label: "Flashcards" },
  { key: "bestanden" as const, label: "Bestanden" },
  { key: "studiegroep" as const, label: "Studiegroep" },
];

const FILE_TABS = [
  { key: "recent" as const, label: "Recent" },
  { key: "shared" as const, label: "Gedeeld" },
  { key: "favorites" as const, label: "Favorieten" },
];

interface Subject {
  id: string;
  name: string;
  emoji: string;
  color: string;
  sort_order: number;
}

interface Lesson {
  id: string;
  name: string;
  subject_id: string;
  created_at: string;
  updated_at: string;
  item_count?: number;
}

interface StudyGroup {
  id: string;
  name: string;
  avatar_url: string | null;
  bio: string | null;
  owner_id: string;
  is_public: boolean;
  member_count?: number;
}

const Materialen = ({ section }: { section: "recent" | "bestanden" }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const activeTab = section as "recent" | "bestanden" | "studiegroep";
  const [searchQuery, setSearchQuery] = useState("");
  const [liveSearchResults, setLiveSearchResults] = useState<StudySetSearchResults>({ owned: [], publicSets: [], methods: [], books: [] });
  const [liveSearchLoading, setLiveSearchLoading] = useState(false);
  const [liveSearchError, setLiveSearchError] = useState<string | null>(null);
  const activeTabIndex = MAIN_TABS.findIndex(t => t.key === activeTab);

  // Recent tab state
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [sortBy, setSortBy] = useState<"name" | "date">("date");

  // Create dialogs
  const [showCreateLesson, setShowCreateLesson] = useState(false);
  const [newLessonName, setNewLessonName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // Study sets state (beam-mind-tool integration)
  const [studySets, setStudySets] = useState<StudySet[]>([]);
  const { setId: routeSetId } = useParams<{ setId: string }>();
  const selectedStudySetId = section === "recent" ? routeSetId ?? null : null;
  const [showCreateStudySet, setShowCreateStudySet] = useState(false);
  const [showEditSubjects, setShowEditSubjects] = useState(false);
  const [showImportStudySet, setShowImportStudySet] = useState(false);

  const reloadStudySets = async () => {
    if (!user) return;
    try { setStudySets(await getLibrarySets(user.id)); }
    catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (!user || searchQuery.trim().length < 2) {
      setLiveSearchResults({ owned: [], publicSets: [], methods: [], books: [] });
      setLiveSearchError(null);
      setLiveSearchLoading(false);
      return;
    }
    let active = true;
    const debounce = setTimeout(async () => {
      setLiveSearchLoading(true);
      setLiveSearchError(null);
      try {
        const results = await searchStudySetsForUser(user.id, searchQuery);
        if (active) setLiveSearchResults(results);
      } catch (error) {
        console.error("Flashcard- en cataloguszoekopdracht mislukt:", error);
        if (active) {
          setLiveSearchResults({ owned: [], publicSets: [], methods: [], books: [] });
          setLiveSearchError(error instanceof Error ? error.message : "De zoekopdracht kon niet worden uitgevoerd.");
        }
      } finally {
        if (active) setLiveSearchLoading(false);
      }
    }, 180);
    return () => { active = false; clearTimeout(debounce); };
  }, [user?.id, searchQuery]);

  useEffect(() => {
    if (!user) return;
    void reloadStudySets();

    const refreshSharedSets = () => { void reloadStudySets(); };
    window.addEventListener("study-set-shares-updated", refreshSharedSets);

    const channel = supabase
      .channel(`study-set-library-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sets" }, () => {
        void reloadStudySets();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "study_cards" }, () => {
        void reloadStudySets();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "study_set_shares" }, () => {
        void reloadStudySets();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "study_set_group_shares" }, () => {
        void reloadStudySets();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "study_set_group_share_members" }, () => {
        void reloadStudySets();
      })
      .subscribe();

    return () => {
      window.removeEventListener("study-set-shares-updated", refreshSharedSets);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Bestanden tab state
  const [fileActiveView, setFileActiveView] = useState<"recent" | "shared" | "favorites">("recent");
  const [fileSortBy, setFileSortBy] = useState<"name" | "date">("date");
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [showUpload, setShowUpload] = useState(false);
  const [showFolderDialog, setShowFolderDialog] = useState(false);
  const [folders, setFolders] = useState<any[]>([]);
  const [folderFileCounts, setFolderFileCounts] = useState<Record<string, number>>({});
  const fileTabIndex = FILE_TABS.findIndex(t => t.key === fileActiveView);

  // Studiegroep tab state
  const [studyGroups, setStudyGroups] = useState<StudyGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);

  useEffect(() => {
    if (!user) return;
    void loadSubjects();
    void loadFolders(user.id);

    // Magister imports can finish while this page remains mounted.
    const refreshSubjects = () => { void loadSubjects(); };
    window.addEventListener("magister-updated", refreshSubjects);
    window.addEventListener("subjects-updated", refreshSubjects);
    return () => {
      window.removeEventListener("magister-updated", refreshSubjects);
      window.removeEventListener("subjects-updated", refreshSubjects);
    };
  }, [user]);

  useEffect(() => {
    if (user && selectedSubjectId) {
      loadLessons(selectedSubjectId);
    }
  }, [user, selectedSubjectId]);

  useEffect(() => {
    if (user && activeTab === "studiegroep") {
      loadStudyGroups();
    }
  }, [user, activeTab]);

  const loadSubjects = async () => {
    if (!user) return;
    const [subjectsResult, currentMagisterCourses] = await Promise.all([
      supabase
        .from("subjects")
        .select("*")
        .eq("user_id", user.id)
        .order("sort_order"),
      getCurrentMagisterCourses(user.id),
    ]);
    if (subjectsResult.error) { console.error(subjectsResult.error); return; }
    setSubjects(filterVisibleStudySubjects(subjectsResult.data || [], currentMagisterCourses));
  };

  const loadLessons = async (subjectId: string) => {
    if (!user) return;
    const { data, error } = await supabase
      .from("lessons")
      .select("*")
      .eq("user_id", user.id)
      .eq("subject_id", subjectId)
      .order(sortBy === "date" ? "updated_at" : "name", { ascending: sortBy === "name" });
    if (error) { console.error(error); return; }

    // Get item counts
    const enriched: Lesson[] = [];
    for (const lesson of data || []) {
      const { count } = await supabase
        .from("lesson_items")
        .select("*", { count: "exact", head: true })
        .eq("lesson_id", lesson.id);
      enriched.push({ ...lesson, item_count: count || 0 });
    }
    setLessons(enriched);
  };

  const loadFolders = async (userId: string) => {
    try {
      const { data: foldersData, error } = await supabase
        .from("folders")
        .select("*")
        .eq("owner_id", userId)
        .is("parent_folder_id", null)
        .order("name");
      if (error) throw error;
      setFolders(foldersData || []);

      const counts: Record<string, number> = {};
      for (const folder of foldersData || []) {
        const { count } = await supabase
          .from("files")
          .select("*", { count: "exact", head: true })
          .eq("folder_id", folder.id)
          .is("deleted_at", null);
        counts[folder.id] = count || 0;
      }
      setFolderFileCounts(counts);
    } catch (error) {
      console.error("Failed to load folders:", error);
    }
  };

  const loadStudyGroups = async () => {
    if (!user) return;
    setLoadingGroups(true);
    try {
      // Get owned private groups
      const { data: owned } = await supabase
        .from("study_groups")
        .select("*")
        .eq("owner_id", user.id)
        .eq("is_public", false);

      // Get member private groups
      const { data: memberOf } = await supabase
        .from("group_members")
        .select("group_id")
        .eq("user_id", user.id)
        .eq("status", "accepted");

      const memberGroupIds = memberOf?.map(m => m.group_id) || [];
      let memberGroups: any[] = [];
      if (memberGroupIds.length > 0) {
        const { data } = await supabase
          .from("study_groups")
          .select("*")
          .in("id", memberGroupIds)
          .eq("is_public", false);
        memberGroups = data || [];
      }

      const allGroups = [...(owned || []), ...memberGroups];
      const uniqueGroups = allGroups.filter((g, i, arr) => arr.findIndex(x => x.id === g.id) === i);

      // Get member counts
      const enriched: StudyGroup[] = [];
      for (const group of uniqueGroups) {
        const { count } = await supabase
          .from("group_members")
          .select("*", { count: "exact", head: true })
          .eq("group_id", group.id)
          .eq("status", "accepted");
        enriched.push({ ...group, member_count: (count || 0) + 1 });
      }
      setStudyGroups(enriched);
    } catch (error) {
      console.error("Failed to load study groups:", error);
    } finally {
      setLoadingGroups(false);
    }
  };

  const createLesson = async () => {
    if (!user || !newLessonName.trim() || !selectedSubjectId) return;
    setIsCreating(true);
    try {
      const { error } = await supabase
        .from("lessons")
        .insert({
          user_id: user.id,
          subject_id: selectedSubjectId,
          name: newLessonName.trim(),
        });
      if (error) throw error;
      toast.success("Les aangemaakt!");
      setNewLessonName("");
      setShowCreateLesson(false);
      await loadLessons(selectedSubjectId);
    } catch (error) {
      toast.error("Kon les niet aanmaken");
    } finally {
      setIsCreating(false);
    }
  };

  const handleUploadComplete = () => {
    setShowUpload(false);
    setRefreshTrigger(prev => prev + 1);
    toast.success("Bestand geüpload!");
  };

  const handleFolderCreated = () => {
    setRefreshTrigger(prev => prev + 1);
    if (user) loadFolders(user.id);
  };

  const getTimeAgo = (dateStr: string) => {
    return formatDistanceToNow(new Date(dateStr), { addSuffix: false, locale: nl });
  };

  const selectedSubject = subjects.find(s => s.id === selectedSubjectId);

  if (!user) return null;

  return (
    <div className="w-full">
      {section === "recent" && !selectedStudySetId && !showCreateStudySet ? (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <PageTitle>Flashcards</PageTitle>
          <div className="flex w-full min-w-0 flex-wrap items-start justify-end gap-2 sm:w-auto sm:flex-nowrap">
            <div className="relative z-50 w-full min-w-0 sm:w-[min(380px,38vw)]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Zoek studiesets, boeken, lesmethoden of vakken..."
                  aria-label="Zoek studiesets, boeken en lesmethoden"
                  className="h-11 rounded-full bg-muted pl-9 pr-10"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Zoekopdracht wissen"
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {searchQuery.trim().length >= 2 && (
                <div
                  role="region"
                  aria-label="Zoekresultaten voor studiesets, boeken en lesmethoden"
                  className="absolute right-0 top-[calc(100%+0.65rem)] z-[100] max-h-[min(70vh,640px)] w-[min(760px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border bg-popover p-4 text-popover-foreground shadow-2xl ring-1 ring-border/60"
                >
                  {liveSearchLoading ? (
                    <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> Zoeken in de volledige boeken- en methodencatalogus en je studiesets...
                    </div>
                  ) : liveSearchError ? (
                    <div className="py-3 text-sm text-destructive">Zoeken mislukt: {liveSearchError}</div>
                  ) : liveSearchResults.owned.length === 0 && liveSearchResults.publicSets.length === 0 && liveSearchResults.methods.length === 0 && liveSearchResults.books.length === 0 ? (
                    <div className="py-3 text-sm text-muted-foreground">Geen overeenkomende studiesets, boeken of lesmethoden gevonden.</div>
                  ) : (
                    <div className="space-y-5">
                      {liveSearchResults.methods.length > 0 && (
                        <section className="space-y-2">
                          <h3 className="text-sm font-semibold">Lesmethoden ({liveSearchResults.methods.length})</h3>
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {liveSearchResults.methods.map((item) => (
                              <button type="button" key={item.id} onClick={() => {
                                navigate("/flashcards/lesmethoden/" + encodeURIComponent(item.id));
                                setSearchQuery("");
                              }} className="min-w-0 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5">
                                <p className="truncate text-sm font-semibold">{item.methodName}</p>
                                <p className="mt-1 truncate text-xs text-muted-foreground">{item.subjectName} · Lesmethode</p>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                      {liveSearchResults.books.length > 0 && (
                        <section className="space-y-2">
                          <h3 className="text-sm font-semibold">Boeken en edities ({liveSearchResults.books.length})</h3>
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {liveSearchResults.books.map((item) => (
                              <button type="button" key={item.id} onClick={() => {
                                navigate("/flashcards/boeken/" + encodeURIComponent(item.id));
                                setSearchQuery("");
                              }} className="flex min-w-0 items-center gap-3 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5">
                                {item.coverUrl ? <img src={item.coverUrl} alt="" className="h-14 w-10 shrink-0 rounded object-cover" loading="lazy" /> : <span className="flex h-14 w-10 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground"><BookOpen className="h-5 w-5" /></span>}
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-semibold">{item.title}</span>
                                  <span className="mt-1 block truncate text-xs text-muted-foreground">{[item.subjectName, item.methodName, item.edition].filter(Boolean).join(" · ")}</span>
                                </span>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                      {liveSearchResults.owned.length > 0 && (
                        <section className="space-y-2">
                          <h3 className="text-sm font-semibold">Jouw studiesets ({liveSearchResults.owned.length})</h3>
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {liveSearchResults.owned.map((item) => (
                              <button type="button" key={item.id} onClick={() => {
                                navigate("/flashcards/" + item.id);
                                setSearchQuery("");
                              }} className="min-w-0 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="text-xl">{item.emoji}</span>
                                  <span className="truncate text-sm font-semibold">{item.title}</span>
                                </div>
                                <p className="mt-1 truncate text-xs text-muted-foreground">{item.cardsCount} kaarten{item.subjectName ? " · " + item.subjectName : ""}{item.methodName ? " · " + item.methodName : ""}</p>
                                {item.textbookLabel && <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.textbookLabel}</p>}
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                      {liveSearchResults.publicSets.length > 0 && (
                        <section className="space-y-2">
                          <h3 className="text-sm font-semibold">Openbare studiesets ({liveSearchResults.publicSets.length})</h3>
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {liveSearchResults.publicSets.map((item) => (
                              <button type="button" key={item.id} onClick={() => {
                                navigate("/flashcards/" + item.id);
                                setSearchQuery("");
                              }} className="min-w-0 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="text-xl">{item.emoji}</span>
                                  <span className="truncate text-sm font-semibold">{item.title}</span>
                                </div>
                                <p className="mt-1 truncate text-xs text-muted-foreground">{item.cardsCount} kaarten{item.subjectName ? " · " + item.subjectName : ""}{item.methodName ? " · " + item.methodName : ""}</p>
                                {item.textbookLabel && <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.textbookLabel}</p>}
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="inline-flex min-h-[46px] flex-shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 flex-shrink-0 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
                onClick={() => setShowEditSubjects(true)}
                title="Vakken bewerken of toevoegen"
                aria-label="Vakken bewerken of toevoegen"
              >
                <Pencil className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 flex-shrink-0 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
                onClick={() => setShowImportStudySet(true)}
                title="Maak flashcards met AI"
                aria-label="Maak flashcards met AI"
                disabled={subjects.length === 0}
              >
                <Sparkles className="w-4 h-4" />
              </Button>
              <Button
                variant="default"
                size="sm"
                className="h-9 flex-shrink-0 gap-2 rounded-full px-3"
                onClick={() => setShowCreateStudySet(true)}
                disabled={subjects.length === 0}
              >
                <Plus className="w-4 h-4" />
                Nieuw
              </Button>
            </div>
          </div>
        </div>      ) : section === "bestanden" ? (
        <PageTitle className="mb-6">Bestanden</PageTitle>
      ) : null}
      {/* ===== RECENT TAB ===== */}
      {activeTab === "recent" && selectedStudySetId && (
        <StudySetDetail
          setId={selectedStudySetId}
          onBack={() => { navigate("/flashcards"); reloadStudySets(); }}
          onOpenSet={(id) => { navigate(`/flashcards/${id}`); void reloadStudySets(); }}
          defaultSubjectId={selectedSubjectId}
        />
      )}

      {activeTab === "recent" && showCreateStudySet && (
        <CreateStudySet
          subjects={subjects}
          defaultSubjectId={selectedSubjectId}
          onBack={() => setShowCreateStudySet(false)}
          onCreated={(id) => { setShowCreateStudySet(false); reloadStudySets(); navigate(`/flashcards/${id}`); }}
        />
      )}

      {activeTab === "recent" && !selectedStudySetId && !showCreateStudySet && (
        <div className="w-full min-w-0">
          {/* Vakkenselector */}
          <div className="mt-6 mb-6 flex w-full min-w-0 items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <SubjectPackageSelector
                subjects={subjects}
                selectedSubjectId={selectedSubjectId}
                onChange={setSelectedSubjectId}
                allLabel="Alle flashcards"
                emptyLabel="Nog geen vakken. Maak er een aan!"
                testIdPrefix="studieset"
              />
            </div>

            <div className="flex flex-shrink-0 items-center gap-2 text-sm">
              <span className="text-muted-foreground">Sorteren:</span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 min-w-[112px] justify-between gap-2 rounded-full px-3 text-sm text-muted-foreground hover:bg-background/70 hover:text-foreground"
                    aria-label="Sortering kiezen"
                  >
                    <span>{sortBy === "date" ? "Datum" : "Naam (A-Z)"}</span>
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[128px] rounded-xl">
                  <DropdownMenuRadioGroup
                    value={sortBy}
                    onValueChange={(value) => setSortBy(value as "name" | "date")}
                  >
                    <DropdownMenuRadioItem value="date" className="rounded-lg">Datum</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="name" className="rounded-lg">Naam (A-Z)</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Study set cards, filtered by selected vak & sorted */}
          {(() => {
            const filtered = studySets
              .filter((s: any) => !selectedSubjectId || s.subjectId === selectedSubjectId)
              .sort((a, b) =>
                sortBy === "name"
                  ? a.title.localeCompare(b.title)
                  : (b.lastStudied || b.createdAt) - (a.lastStudied || a.createdAt)
              );
            return (
              <div className="min-h-[360px]">
                {filtered.length > 0 ? (
                  <motion.div layout className="mb-8 flex w-full flex-wrap justify-start gap-x-6 gap-y-6">
                    <AnimatePresence mode="popLayout">
                      {filtered.map((set) => (
                        <motion.div
                          key={set.id}
                          layout
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.85 }}
                          transition={{ type: "spring", stiffness: 380, damping: 28 }}
                          className="min-w-[260px] basis-full sm:basis-[calc((100%_-_24px)_/_2)] lg:basis-[calc((100%_-_48px)_/_3)] 2xl:basis-[calc((100%_-_72px)_/_4)]"
                        >
                          <Card
                            className="relative w-full min-w-0 cursor-pointer rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md"
                            onClick={() => navigate(`/flashcards/${set.id}`)}
                          >
                            {!selectedSubjectId && (() => {
                              const subject = subjects.find((item) => item.id === set.subjectId);
                              return subject ? (
                                <span
                                  title={subject.name}
                                  className="absolute left-3 top-3 z-10 inline-flex max-w-[calc(100%-24px)] items-center gap-1 rounded-full bg-muted/90 px-3 py-1.5 text-xs font-medium leading-none text-muted-foreground"
                                >
                                  <span>{subject.emoji}</span>
                                  <span className="truncate">{subject.name}</span>
                                </span>
                              ) : null;
                            })()}
                            <CardContent className="p-5">
                              <div className="h-24 flex items-center justify-center mb-3">
                                <span className="text-5xl">{set.emoji}</span>
                              </div>
                              <h3 className="font-semibold text-base truncate">{set.title}</h3>
                              <div className="flex items-center justify-between mt-1">
                                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                  <span>{set.cards.length} kaarten</span>

                                </span>
                                {set.lastStudied && (
                                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {getTimeAgo(new Date(set.lastStudied).toISOString())}
                                  </span>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </motion.div>
                ) : selectedSubjectId ? (
                  <div className="text-center py-8 text-muted-foreground mb-8">
                    <p className="text-lg font-medium">Nog geen studiesets</p>
                    <p className="text-sm">Maak een studieset aan voor dit vak.</p>
                  </div>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <p className="text-lg font-medium">Maak eerst een vak aan</p>
                    <p className="text-sm">Klik op 'Voeg toe' → 'Voeg vak toe' om te beginnen.</p>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}


      {/* ===== BESTANDEN TAB ===== */}
      {activeTab === "bestanden" && (
        <div>
          {/* File sub-tabs */}
          <div className="flex justify-center mb-6">
            <div className="inline-flex bg-muted rounded-full p-1 border relative" style={{ minWidth: "360px" }}>
              <div
                className="absolute top-1 bottom-1 rounded-full bg-background shadow-sm transition-all duration-300 ease-out"
                style={{
                  width: "calc(33.333% - 3px)",
                  left: `calc(${fileTabIndex} * 33.333% + 2px)`,
                }}
              />
              {FILE_TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setFileActiveView(tab.key)}
                  className={`flex-1 px-6 py-2 rounded-full text-sm font-medium transition-colors relative z-10 ${
                    fileActiveView === tab.key
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 mb-6">
            <Button onClick={() => setShowFolderDialog(true)} variant="ghost" size="sm" className="rounded-full gap-2 h-9 px-4">
              <Plus className="w-4 h-4" />
              Voeg map toe
            </Button>
            <Button onClick={() => setShowUpload(!showUpload)} variant="ghost" size="sm" className="rounded-full gap-2 h-9 px-4">
              <Plus className="w-4 h-4" />
              Importeer
            </Button>
          </div>

          {showUpload && (
            <div className="mb-6 p-6 bg-secondary rounded-2xl shadow-sm border border-border/60">
              <FileUpload userId={user.id} onUploadComplete={handleUploadComplete} />
            </div>
          )}

          {fileActiveView === "recent" && folders.length > 0 && (
            <div className="mb-8">
              <h2 className="text-[0.8rem] font-semibold mb-4 text-muted-foreground">Mappen</h2>
              <div className="flex gap-6 overflow-x-auto pb-2">
                {folders.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    fileCount={folderFileCounts[folder.id] || 0}
                    onUpdate={() => {
                      loadFolders(user.id);
                      setRefreshTrigger(prev => prev + 1);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[0.8rem] font-semibold text-muted-foreground">Bestanden</h2>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Sorteren:</span>
              <select
                value={fileSortBy}
                onChange={(e) => setFileSortBy(e.target.value as "name" | "date")}
                className="h-9 px-3 rounded-full border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option value="name">Naam (A-Z)</option>
                <option value="date">Datum</option>
              </select>
            </div>
          </div>

          <FileList
            userId={user.id}
            viewType={fileActiveView}
            searchQuery={searchQuery}
            refreshTrigger={refreshTrigger}
            sortBy={fileSortBy}
            fileTypeFilter="all"
            onFavoritesChange={() => {}}
          />
        </div>
      )}

      {/* ===== STUDIEGROEP TAB ===== */}
      {activeTab === "studiegroep" && (
        <div>
          {loadingGroups ? (
            <div className="text-center py-12 text-muted-foreground">Laden...</div>
          ) : studyGroups.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium">Geen studiegroepen</p>
              <p className="text-sm">Je bent nog geen lid van privé studiegroepen.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {studyGroups.map((group) => (
                <Card
                  key={group.id}
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => navigate(`/groep/${group.id}`)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="w-12 h-12 bg-background">
                        {group.avatar_url && <AvatarImage src={group.avatar_url} className="object-cover" />}
                        <AvatarFallback className="bg-muted text-primary">
                          <Users className="w-5 h-5" />
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-medium truncate">{group.name}</h3>
                        <p className="text-sm text-muted-foreground">
                          {group.member_count} {group.member_count === 1 ? "lid" : "leden"}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dialogs */}
      <Dialog open={showCreateLesson} onOpenChange={setShowCreateLesson}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nieuwe Les Aanmaken</DialogTitle>
            <DialogDescription>Voeg een les toe aan {selectedSubject?.name || "dit vak"}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Lesnaam</Label>
              <Input
                placeholder="bijv. Chapitre 4+5 TW2"
                value={newLessonName}
                onChange={(e) => setNewLessonName(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="flex gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowCreateLesson(false)} className="flex-1">Annuleren</Button>
              <Button onClick={createLesson} disabled={!newLessonName.trim() || isCreating} className="flex-1">
                {isCreating ? "Aanmaken..." : "Les Aanmaken"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <FolderDialog
        open={showFolderDialog}
        onClose={() => setShowFolderDialog(false)}
        onSuccess={handleFolderCreated}
        userId={user.id}
      />

      <SubjectEditDialog
        open={showEditSubjects}
        onClose={() => setShowEditSubjects(false)}
        subjects={subjects}
        userId={user.id}
        onChanged={async (newSubjectId) => {
          await loadSubjects();
          if (newSubjectId) setSelectedSubjectId(newSubjectId);
        }}
      />

      <ImportStudySetDialog
        open={showImportStudySet}
        onClose={() => setShowImportStudySet(false)}
        subjects={subjects}
        defaultSubjectId={selectedSubjectId}
        onImported={(id) => { reloadStudySets(); navigate(`/flashcards/${id}`); }}
      />

    </div>
  );
};

export default Materialen;
