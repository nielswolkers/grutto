import { supabase } from "@/integrations/supabase/client";
import { StudySet, Flashcard } from "@/types/study";

export const COLOR_MAP: Record<string, string> = {
  indigo: "from-primary to-blue-400",
  orange: "from-orange-500 to-amber-400",
  teal: "from-emerald-500 to-teal-400",
  rose: "from-rose-500 to-pink-400",
  violet: "from-violet-500 to-purple-400",
  sky: "from-sky-500 to-cyan-400",
};

export const COLOR_BG_MAP: Record<string, string> = {
  indigo: "bg-primary/10 text-primary",
  orange: "bg-orange-50 text-orange-600",
  teal: "bg-emerald-50 text-emerald-600",
  rose: "bg-rose-50 text-rose-600",
  violet: "bg-violet-50 text-violet-600",
  sky: "bg-sky-50 text-sky-600",
};

function normalizeSubjectName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function subjectNameDistance(a: string, b: string) {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[b.length];
}

/** Reuse the recipient's equivalent subject, or create it from the maker's original subject name. */
export async function resolveSubjectIdForUser(
  userId: string,
  sourceSubjectName?: string | null,
  sourceSubjectEmoji?: string | null,
): Promise<string> {
  const { data: existing, error } = await supabase
    .from("subjects")
    .select("id, name")
    .eq("user_id", userId)
    .order("sort_order");
  if (error) throw error;

  const name = sourceSubjectName?.trim();
  if (name) {
    const target = normalizeSubjectName(name);
    const matches = (existing || [])
      .map((subject) => {
        const candidate = normalizeSubjectName(subject.name);
        const distinctLevelVariant =
          candidate !== target
          && candidate.replace(/[ab]$/, "") === target.replace(/[ab]$/, "")
          && (/[ab]$/.test(candidate) || /[ab]$/.test(target));
        return {
          id: subject.id,
          distance: distinctLevelVariant ? Number.MAX_SAFE_INTEGER : subjectNameDistance(candidate, target),
        };
      })
      .sort((a, b) => a.distance - b.distance);
    const threshold = target.length >= 14 ? 2 : target.length >= 7 ? 1 : 0;
    if (matches[0] && matches[0].distance <= threshold) return matches[0].id;
  } else if (existing?.[0]) {
    return existing[0].id;
  }

  const subjectName = name || "Algemeen";
  const { data: created, error: createError } = await supabase
    .from("subjects")
    .insert({
      user_id: userId,
      name: subjectName,
      emoji: sourceSubjectEmoji || "📚",
      sort_order: existing?.length || 0,
      source: "manual",
    })
    .select("id")
    .single();
  if (createError) throw createError;
  window.dispatchEvent(new Event("subjects-updated"));
  return created.id;
}

function rowToSet(row: any, cards: any[], currentUserId?: string): StudySet {
  return {
    id: row.id,
    title: row.title,
    description: row.description || "",
    emoji: row.emoji || "📚",
    color: row.color || "indigo",
    subjectId: row.subject_id || undefined,
    cards: (cards || [])
      .sort((a, b) => a.position - b.position)
      .map((c) => ({ id: c.id, term: c.term, definition: c.definition })),
    createdAt: new Date(row.created_at).getTime(),
    lastStudied: undefined,
    ownerId: row.owner_id,
    isOwner: currentUserId ? row.owner_id === currentUserId : false,
    canEdit: currentUserId ? row.owner_id === currentUserId : false,
    isPublic: row.is_public === true,
    copiedFromSetId: row.copied_from_set_id || null,
    methodId: row.method_id || null,
    textbookId: row.textbook_id || null,
    methodName: row.study_textbook_methods?.method_name || row.method_name || null,
    textbookLabel: row.study_textbooks
      ? [row.study_textbooks.title, row.study_textbooks.edition, row.study_textbooks.education_level, row.study_textbooks.grade_scope].filter(Boolean).join(" · ")
      : row.textbook_label || null,
  };
}

/** Returns all study sets in the user's library (incl. owned ones via trigger). */
export async function getLibrarySets(userId: string): Promise<StudySet[]> {
  const { data: lib, error } = await supabase
    .from("study_set_library")
    .select("set_id, subject_id, last_studied, study_sets(*)")
    .eq("user_id", userId);
  if (error) throw error;
  if (!lib || lib.length === 0) return [];

  const setIds = lib.map((l: any) => l.set_id);
  const { data: cards } = await supabase
    .from("study_cards")
    .select("*")
    .in("set_id", setIds);

  const sets = lib
    .filter((l: any) => l.study_sets)
    .map((l: any) => {
      const setCards = (cards || []).filter((c: any) => c.set_id === l.set_id);
      const isOwner = l.study_sets.owner_id === userId;
      // A shared set uses the recipient's personal subject assignment.
      // Never fall back to the owner's subject ID for another user's library.
      const subjectId = isOwner
        ? (l.subject_id || l.study_sets.subject_id || null)
        : (l.subject_id ?? null);
      const s = rowToSet({ ...l.study_sets, subject_id: subjectId }, setCards, userId);
      s.isInLibrary = true;
      s.lastStudied = l.last_studied ? new Date(l.last_studied).getTime() : undefined;
      return s;
    });

  const { data: participants, error: participantsError } = await supabase.rpc(
    "get_study_set_live_participants",
    { p_set_ids: setIds },
  );
  if (participantsError) {
    console.warn("Could not load live study-set participants:", participantsError);
    return sets;
  }

  const participantsBySet = new Map<string, NonNullable<StudySet["liveParticipants"]>>();
  for (const participant of participants || []) {
    const current = participantsBySet.get(participant.set_id) || [];
    current.push({
      user_id: participant.user_id,
      username: participant.username,
      display_name: participant.display_name,
      full_name: participant.full_name,
      avatar_url: participant.avatar_url,
      can_edit: participant.can_edit,
    });
    participantsBySet.set(participant.set_id, current);
  }

  return sets.map((set) => ({
    ...set,
    liveParticipants: participantsBySet.get(set.id) || [],
  }));
}

export async function getStudySet(id: string, currentUserId?: string): Promise<StudySet | null> {
  const { data: set, error } = await supabase
    .from("study_sets")
    .select("*, study_textbook_methods(method_name, subject_name), study_textbooks(title, education_level, grade_scope, edition)")
    .eq("id", id)
    .maybeSingle();
  if (error || !set) return null;

  let visibleSet = set;
  let isInLibrary = set.owner_id === currentUserId;
  let libraryLookupFailed = false;
  if (currentUserId && set.owner_id !== currentUserId) {
    const { data: libraryEntry, error: libraryError } = await supabase
      .from("study_set_library")
      .select("subject_id")
      .eq("user_id", currentUserId)
      .eq("set_id", id)
      .maybeSingle();
    if (libraryError) {
      // A transient library lookup failure must not hide the recipient's
      // remove action when their Live share is still valid.
      console.warn("Could not verify study-set library membership:", libraryError);
      libraryLookupFailed = true;
    }
    isInLibrary = !!libraryEntry;
    visibleSet = { ...set, subject_id: libraryEntry?.subject_id ?? null };
  }

  const [{ data: cards }, editResult, participantResult, directShareResult, savedCopyResult] = await Promise.all([
    supabase.from("study_cards").select("*").eq("set_id", id),
    supabase.rpc("can_edit_study_set", { p_set_id: id }),
    supabase.rpc("get_study_set_live_participants", { p_set_ids: [id] }),
    currentUserId
      ? supabase
          .from("study_set_shares")
          .select("can_edit")
          .eq("set_id", id)
          .eq("shared_with_user_id", currentUserId)
          .eq("share_mode", "live")
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    currentUserId && set.is_public === true && set.owner_id !== currentUserId
      ? supabase.from("study_sets").select("id").eq("owner_id", currentUserId).eq("copied_from_set_id", id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const liveParticipants = (participantResult.data || []).map((participant) => ({
    user_id: participant.user_id,
    username: participant.username,
    display_name: participant.display_name,
    full_name: participant.full_name,
    avatar_url: participant.avatar_url,
    can_edit: participant.can_edit,
  }));

  const isLiveRecipient = !!directShareResult.data;
  const canEditThroughLiveShare = !!editResult.data || directShareResult.data?.can_edit === true;
  const effectiveLibraryMembership = isInLibrary
    || (libraryLookupFailed && (isLiveRecipient || canEditThroughLiveShare));

  return {
    ...rowToSet(visibleSet, cards || [], currentUserId),
    canEdit: currentUserId
      ? (set.owner_id === currentUserId || canEditThroughLiveShare)
      : true,
    liveParticipants,
    isInLibrary: effectiveLibraryMembership,
    savedCopyId: savedCopyResult.data?.id ?? null,
  };
}

export async function createStudySet(input: {
  title: string;
  description?: string;
  emoji?: string;
  subjectId: string;
  cards: { term: string; definition: string }[];
  isPublic?: boolean;
  methodId?: string | null;
  textbookId?: string | null;
}): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  if (!input.subjectId?.trim()) throw new Error("Kies een vak voor deze studieset.");
  const { data: set, error } = await supabase
    .from("study_sets")
    .insert({
      owner_id: user.id,
      title: input.title,
      description: input.description || "",
      emoji: input.emoji || "📚",
      subject_id: input.subjectId,
      is_public: input.isPublic ?? false,
      method_id: input.methodId || null,
      textbook_id: input.textbookId || null,
    })
    .select()
    .single();
  if (error) throw error;
  if (input.cards.length > 0) {
    const { error: cErr } = await supabase.from("study_cards").insert(
      input.cards.map((c, i) => ({ set_id: set.id, term: c.term, definition: c.definition, position: i })),
    );
    if (cErr) throw cErr;
  }
  return set.id;
}

export async function updateStudySet(
  id: string,
  patch: {
    title?: string;
    description?: string;
    emoji?: string;
    subjectId?: string;
    cards?: { term: string; definition: string }[];
    isPublic?: boolean;
    methodId?: string | null;
    textbookId?: string | null;
  },
) {
  const upd: any = {};
  if (patch.title !== undefined) upd.title = patch.title;
  if (patch.description !== undefined) upd.description = patch.description;
  if (patch.emoji !== undefined) upd.emoji = patch.emoji;
  if (patch.isPublic !== undefined) upd.is_public = patch.isPublic;
  if (patch.methodId !== undefined) upd.method_id = patch.methodId || null;
  if (patch.textbookId !== undefined) upd.textbook_id = patch.textbookId || null;

  let currentUserId: string | null = null;
  if (patch.subjectId !== undefined) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Je moet ingelogd zijn om het vak te wijzigen.");
    currentUserId = user.id;

    const { data: studySet, error: ownerError } = await supabase
      .from("study_sets")
      .select("owner_id")
      .eq("id", id)
      .maybeSingle();
    if (ownerError) throw ownerError;
    if (!studySet) throw new Error("De studieset kon niet worden gevonden.");

    // A shared editor changes only their personal library assignment, never the owner's subject.
    if (studySet.owner_id === user.id) upd.subject_id = patch.subjectId;
  }

  if (Object.keys(upd).length) {
    const { data, error } = await supabase
      .from("study_sets")
      .update(upd)
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("De studieset kon niet worden bijgewerkt.");
  }

  // The overview reads each user's subject assignment from study_set_library.
  if (patch.subjectId !== undefined && currentUserId) {
    const { error } = await supabase
      .from("study_set_library")
      .upsert(
        { user_id: currentUserId, set_id: id, subject_id: patch.subjectId },
        { onConflict: "user_id,set_id" },
      );
    if (error) throw error;
  }

  if (patch.cards) {
    const { error: deleteError } = await supabase.from("study_cards").delete().eq("set_id", id);
    if (deleteError) throw deleteError;

    if (patch.cards.length > 0) {
      const { error: insertError } = await supabase.from("study_cards").insert(
        patch.cards.map((c, i) => ({ set_id: id, term: c.term, definition: c.definition, position: i })),
      );
      if (insertError) throw insertError;
    }
  }

  // The original owner's edits flow down to saved copies, never the other way around.
  const { data: { user: editor } } = await supabase.auth.getUser();
  if (editor) {
    const { data: updatedSet, error: ownerLookupError } = await supabase
      .from("study_sets").select("owner_id").eq("id", id).maybeSingle();
    if (ownerLookupError) throw ownerLookupError;
    if (updatedSet?.owner_id === editor.id) {
      const { error: syncError } = await supabase.rpc("sync_study_set_copies", { p_source_set_id: id });
      if (syncError) throw syncError;
    }
  }
}

/** Deletes the set entirely (owner only). */
export async function deleteStudySetAsOwner(id: string) {
  const { error } = await supabase.from("study_sets").delete().eq("id", id);
  if (error) throw error;
}

/** Removes the set from current user's library. */
export async function removeFromLibrary(setId: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const { error } = await supabase
    .from("study_set_library")
    .delete()
    .eq("user_id", user.id)
    .eq("set_id", setId);
  if (error) throw error;
}

export async function addToLibrary(setId: string, subjectId: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Je moet ingelogd zijn om een studieset op te slaan.");
  if (!subjectId?.trim()) throw new Error("Kies een vak voordat je deze studieset opslaat.");

  const { error } = await supabase
    .from("study_set_library")
    .upsert(
      { user_id: user.id, set_id: setId, subject_id: subjectId },
      { onConflict: "user_id,set_id" },
    );
  if (error) throw error;
}

/** Saves a public source as a separate editable set in the current user's library. */
export async function savePublicStudySetCopy(sourceSetId: string, subjectId?: string | null): Promise<string> {
  const { data, error } = await supabase.rpc("save_public_study_set_copy", {
    p_source_set_id: sourceSetId,
  });
  if (error) throw error;
  if (!data) throw new Error("De kopie kon niet worden opgeslagen.");

  // Keep the new copy visible under the currently selected subject filter.
  if (subjectId) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Je moet ingelogd zijn om deze kopie op te slaan.");
    const { error: libraryError } = await supabase
      .from("study_set_library")
      .upsert({ user_id: user.id, set_id: data, subject_id: subjectId }, { onConflict: "user_id,set_id" });
    if (libraryError) throw libraryError;
  }
  return data;
}

export async function touchLastStudied(setId: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase
    .from("study_set_library")
    .update({ last_studied: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("set_id", setId);
}

export function studySetShareUrl(id: string): string {
  return `${window.location.origin}/flashcards/${id}`;
}


export interface StudyCatalogMethodMatch {
  id: string;
  methodName: string;
  subjectName: string;
}

export interface StudyCatalogBookMatch {
  id: string;
  methodId: string;
  title: string;
  edition: string | null;
  educationLevel: string | null;
  gradeScope: string | null;
  coverUrl: string | null;
  methodName: string;
  subjectName: string;
}

export interface StudySetSearchResults {
  owned: StudySetSearchMatch[];
  publicSets: StudySetSearchMatch[];
  methods: StudyCatalogMethodMatch[];
  books: StudyCatalogBookMatch[];
}

export interface StudySetSearchMatch {
  id: string;
  title: string;
  description: string;
  emoji: string;
  ownerId: string;
  isPublic: boolean;
  cardsCount: number;
  methodName: string | null;
  textbookLabel: string | null;
  subjectName: string | null;
  updatedAt: number;
}

function normalizeCatalogSearch(value: string | null | undefined): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("nl")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type StudyCatalogSearchCache = {
  methods: Array<{ id: string; method_name: string; subject_name: string }>;
  books: Array<{
    id: string;
    method_id: string;
    title: string;
    edition: string | null;
    education_level: string | null;
    grade_scope: string | null;
    cover_url: string | null;
  }>;
};

let studyCatalogSearchCache: Promise<StudyCatalogSearchCache> | null = null;

async function getStudyCatalogSearchData(): Promise<StudyCatalogSearchCache> {
  if (!studyCatalogSearchCache) {
    studyCatalogSearchCache = (async () => {
      const db = supabase as any;
      const [methodsResult, booksResult] = await Promise.all([
        db.from("study_textbook_methods")
          .select("id,method_name,subject_name")
          .eq("is_active", true)
          .order("sort_order")
          .order("method_name"),
        db.from("study_textbooks")
          .select("id,method_id,title,edition,education_level,grade_scope,cover_url")
          .eq("is_active", true)
          .order("sort_order")
          .order("title"),
      ]);
      if (methodsResult.error) throw methodsResult.error;
      if (booksResult.error) throw booksResult.error;
      return {
        methods: (methodsResult.data || []) as StudyCatalogSearchCache["methods"],
        books: (booksResult.data || []) as StudyCatalogSearchCache["books"],
      };
    })().catch((error) => {
      studyCatalogSearchCache = null;
      throw error;
    });
  }
  return studyCatalogSearchCache;
}

/**
 * Searches the already-loaded personal library in memory and reuses a cached
 * StudyGo catalog. Only a small public-set lookup remains network-bound.
 */
export async function searchStudySetsForUser(
  userId: string,
  rawQuery: string,
  librarySets: StudySet[] = [],
  userSubjects: Array<{ id: string; name: string }> = [],
): Promise<StudySetSearchResults> {
  const query = rawQuery.trim();
  if (query.length < 2) return { owned: [], publicSets: [], methods: [], books: [] };

  const needle = normalizeCatalogSearch(query);
  const matches = (values: Array<string | null | undefined>) =>
    values.some((value) => normalizeCatalogSearch(value).includes(needle));
  const safeQuery = query.replace(/[%_]/g, "\\$&");
  const pattern = "%" + safeQuery + "%";
  const db = supabase as any;

  const catalog = await getStudyCatalogSearchData();
  const methodById = new Map(catalog.methods.map((row) => [row.id, row]));
  const directMethods = catalog.methods.filter((method) =>
    matches([method.method_name, method.subject_name])
  );
  const directBooks = catalog.books.filter((book) => {
    const method = methodById.get(book.method_id);
    return matches([
      book.title, book.edition, book.education_level, book.grade_scope,
      method?.method_name, method?.subject_name,
    ]);
  });

  // Search by subject or method also exposes the book editions in that series.
  const matchedMethodIds = new Set<string>([
    ...directMethods.map((method) => method.id),
    ...directBooks.map((book) => book.method_id).filter(Boolean),
  ]);
  const matchedBookIds = new Set<string>(directBooks.map((book) => book.id));
  const matchedBooks = catalog.books.filter((book) =>
    matchedBookIds.has(book.id) || matchedMethodIds.has(book.method_id)
  );
  const matchedMethods = catalog.methods.filter((method) => matchedMethodIds.has(method.id));

  const methods: StudyCatalogMethodMatch[] = matchedMethods.map((row) => ({
    id: row.id,
    methodName: row.method_name,
    subjectName: row.subject_name,
  }));
  const books: StudyCatalogBookMatch[] = matchedBooks.map((row) => {
    const method = methodById.get(row.method_id);
    return {
      id: row.id,
      methodId: row.method_id,
      title: row.title,
      edition: row.edition || null,
      educationLevel: row.education_level || null,
      gradeScope: row.grade_scope || null,
      coverUrl: row.cover_url || null,
      methodName: method?.method_name || "",
      subjectName: method?.subject_name || "",
    };
  });

  methods.sort((a, b) =>
    a.subjectName.localeCompare(b.subjectName, "nl") || a.methodName.localeCompare(b.methodName, "nl")
  );
  books.sort((a, b) =>
    a.subjectName.localeCompare(b.subjectName, "nl")
    || a.title.localeCompare(b.title, "nl")
    || (a.edition || "").localeCompare(b.edition || "", "nl")
  );

  const subjectById = new Map(userSubjects.map((subject) => [subject.id, subject.name]));
  const localMatches = librarySets.filter((set) => {
    const linkedToCatalog = (!!set.methodId && matchedMethodIds.has(set.methodId))
      || (!!set.textbookId && matchedBookIds.has(set.textbookId));
    return linkedToCatalog || matches([
      set.title,
      set.description,
      set.methodName,
      set.textbookLabel,
      set.subjectId ? subjectById.get(set.subjectId) : null,
      ...(set.cards || []).flatMap((card) => [card.term, card.definition]),
    ]);
  });

  const toMatch = (set: StudySet): StudySetSearchMatch => ({
    id: set.id,
    title: set.title || "Naamloze studieset",
    description: set.description || "",
    emoji: set.emoji || "📚",
    ownerId: set.ownerId || "",
    isPublic: set.isPublic === true,
    cardsCount: set.cards?.length || 0,
    methodName: set.methodName || null,
    textbookLabel: set.textbookLabel || null,
    subjectName: (set.methodId ? methodById.get(set.methodId)?.subject_name : null)
      || (set.subjectId ? subjectById.get(set.subjectId) : null)
      || null,
    updatedAt: set.lastStudied || set.createdAt || 0,
  });

  const owned = localMatches.map(toMatch).sort((a, b) =>
    b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, "nl")
  );

  // Public sets are searched separately, with small bounded result sets. No
  // full library/card-table scan is repeated for each keystroke.
  const publicQueries: PromiseLike<any>[] = [
    db.from("study_sets")
      .select("id,owner_id,title,description,emoji,is_public,method_id,textbook_id,subject_id,updated_at")
      .eq("is_public", true)
      .ilike("title", pattern)
      .order("updated_at", { ascending: false })
      .limit(30),
  ];
  if (matchedMethodIds.size) {
    publicQueries.push(
      db.from("study_sets")
        .select("id,owner_id,title,description,emoji,is_public,method_id,textbook_id,subject_id,updated_at")
        .eq("is_public", true)
        .in("method_id", [...matchedMethodIds])
        .order("updated_at", { ascending: false })
        .limit(30)
    );
  }
  if (matchedBookIds.size) {
    publicQueries.push(
      db.from("study_sets")
        .select("id,owner_id,title,description,emoji,is_public,method_id,textbook_id,subject_id,updated_at")
        .eq("is_public", true)
        .in("textbook_id", [...matchedBookIds])
        .order("updated_at", { ascending: false })
        .limit(30)
    );
  }

  const publicResults = await Promise.all(publicQueries);
  for (const result of publicResults) if (result.error) throw result.error;

  const personalSetIds = new Set(librarySets.map((set) => set.id));
  const savedSourceIds = new Set(
    librarySets.map((set) => set.copiedFromSetId).filter((id): id is string => !!id)
  );
  const publicRowsById = new Map<string, any>();
  for (const result of publicResults) {
    for (const row of result.data || []) {
      if (!personalSetIds.has(row.id) && !savedSourceIds.has(row.id)) publicRowsById.set(row.id, row);
    }
  }

  const publicRows = [...publicRowsById.values()];
  const publicSetIds = publicRows.map((row) => row.id);
  const cardCounts = new Map<string, number>();
  if (publicSetIds.length) {
    const { data: cardRows, error } = await db.from("study_cards")
      .select("set_id")
      .in("set_id", publicSetIds);
    if (error) throw error;
    for (const card of cardRows || []) cardCounts.set(card.set_id, (cardCounts.get(card.set_id) || 0) + 1);
  }

  const publicSets = publicRows.map((row): StudySetSearchMatch => {
    const method = methodById.get(row.method_id);
    const book = catalog.books.find((candidate) => candidate.id === row.textbook_id);
    return {
      id: row.id,
      title: row.title || "Naamloze studieset",
      description: row.description || "",
      emoji: row.emoji || "📚",
      ownerId: row.owner_id || "",
      isPublic: true,
      cardsCount: cardCounts.get(row.id) || 0,
      methodName: method?.method_name || null,
      textbookLabel: book
        ? [book.title, book.edition, book.education_level, book.grade_scope].filter(Boolean).join(" · ")
        : null,
      subjectName: method?.subject_name || (row.subject_id ? subjectById.get(row.subject_id) : null) || null,
      updatedAt: new Date(row.updated_at || 0).getTime(),
    };
  }).sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, "nl"));

  return { owned, publicSets, methods, books };
}

