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

/** Find matching sets by title, description, cards, subject, StudyGo method, book series, grade or edition. */
export async function searchStudySetsForUser(
  userId: string,
  rawQuery: string,
): Promise<StudySetSearchResults> {
  const query = rawQuery.trim();
  if (query.length < 2) return { owned: [], publicSets: [], methods: [], books: [] };
  const safeQuery = query.replace(/[%_]/g, "\\$&");
  const pattern = "%" + safeQuery + "%";
  const db = supabase as any;
  const selection = "id, owner_id, title, description, emoji, is_public, method_id, textbook_id, subject_id, updated_at, study_textbook_methods(method_name, subject_name), study_textbooks(title, education_level, grade_scope, edition, cover_url), subjects(name)";

  const [
    { data: libraryRows, error: libraryError },
    matchingTitle,
    matchingDescription,
    matchingTerms,
    matchingDefinitions,
    matchingMethodNames,
    matchingMethodSubjects,
    matchingBookTitles,
    matchingBookEditions,
    matchingBookLevels,
    matchingBookGrades,
    matchingSubjectNames,
  ] = await Promise.all([
    db.from("study_set_library").select("set_id, subject_id, study_sets(copied_from_set_id)").eq("user_id", userId),
    // RLS already limits these rows to owned, shared-with-me and public sets.
    db.from("study_sets").select(selection).ilike("title", pattern),
    db.from("study_sets").select(selection).ilike("description", pattern),
    db.from("study_cards").select("set_id").ilike("term", pattern),
    db.from("study_cards").select("set_id").ilike("definition", pattern),
    db.from("study_textbook_methods").select("id, method_name, subject_name").eq("is_active", true).ilike("method_name", pattern),
    db.from("study_textbook_methods").select("id, method_name, subject_name").eq("is_active", true).ilike("subject_name", pattern),
    db.from("study_textbooks").select("id, method_id, title, edition, education_level, grade_scope, cover_url, study_textbook_methods(method_name, subject_name)").eq("is_active", true).ilike("title", pattern),
    db.from("study_textbooks").select("id, method_id, title, edition, education_level, grade_scope, cover_url, study_textbook_methods(method_name, subject_name)").eq("is_active", true).ilike("edition", pattern),
    db.from("study_textbooks").select("id, method_id, title, edition, education_level, grade_scope, cover_url, study_textbook_methods(method_name, subject_name)").eq("is_active", true).ilike("education_level", pattern),
    db.from("study_textbooks").select("id, method_id, title, edition, education_level, grade_scope, cover_url, study_textbook_methods(method_name, subject_name)").eq("is_active", true).ilike("grade_scope", pattern),
    db.from("subjects").select("id").eq("user_id", userId).ilike("name", pattern),
  ]);
  if (libraryError) throw libraryError;
  const catalogQueries = [
    matchingTitle, matchingDescription, matchingTerms, matchingDefinitions,
    matchingMethodNames, matchingMethodSubjects, matchingBookTitles, matchingBookEditions,
    matchingBookLevels, matchingBookGrades, matchingSubjectNames,
  ];
  for (const result of catalogQueries) {
    if (result.error) throw result.error;
  }

  const personalLibrarySetIds = new Set((libraryRows || []).map((row: any) => row.set_id));
  const savedPublicSourceIds = new Set((libraryRows || [])
    .map((row: any) => row.study_sets?.copied_from_set_id)
    .filter((id: string | null | undefined): id is string => !!id));

  const catalogMethodIds = [...new Set([
    ...(matchingMethodNames.data || []).map((row: any) => row.id),
    ...(matchingMethodSubjects.data || []).map((row: any) => row.id),
  ])];
  const catalogBookIds = [...new Set([
    ...(matchingBookTitles.data || []).map((row: any) => row.id),
    ...(matchingBookEditions.data || []).map((row: any) => row.id),
    ...(matchingBookLevels.data || []).map((row: any) => row.id),
    ...(matchingBookGrades.data || []).map((row: any) => row.id),
  ])];
  const subjectIds = (matchingSubjectNames.data || []).map((row: any) => row.id);
  const librarySubjectSetIds = (libraryRows || [])
    .filter((row: any) => row.subject_id && subjectIds.includes(row.subject_id))
    .map((row: any) => row.set_id);

  const setIdResults = new Set<string>();
  const lookupQueries: PromiseLike<any>[] = [];
  if (catalogMethodIds.length) {
    lookupQueries.push(db.from("study_sets").select("id").in("method_id", catalogMethodIds));
  }
  if (catalogBookIds.length) {
    lookupQueries.push(db.from("study_sets").select("id").in("textbook_id", catalogBookIds));
  }
  if (subjectIds.length) {
    lookupQueries.push(db.from("study_sets").select("id").in("subject_id", subjectIds));
  }
  for (const id of librarySubjectSetIds) setIdResults.add(id);
  const lookupResults = await Promise.all(lookupQueries);
  for (const result of lookupResults) {
    if (result.error) throw result.error;
    for (const row of result.data || []) setIdResults.add(row.id);
  }

  const cardSetIds = [...new Set([
    ...(matchingTerms.data || []).map((card: any) => card.set_id),
    ...(matchingDefinitions.data || []).map((card: any) => card.set_id),
  ])];
  for (const id of cardSetIds) setIdResults.add(id);

  let catalogMatchedSets: any[] = [];
  const allMatchedSetIds = [...setIdResults];
  if (allMatchedSetIds.length) {
    const result = await db.from("study_sets").select(selection).in("id", allMatchedSetIds);
    if (result.error) throw result.error;
    catalogMatchedSets = result.data || [];
  }

  const ownedMap = new Map<string, any>();
  const publicMap = new Map<string, any>();
  const addSet = (row: any) => {
    if (!row) return;
    if (row.owner_id === userId || personalLibrarySetIds.has(row.id)) ownedMap.set(row.id, row);
    else if (row.is_public === true && !savedPublicSourceIds.has(row.id)) publicMap.set(row.id, row);
  };
  [
    ...(matchingTitle.data || []),
    ...(matchingDescription.data || []),
    ...catalogMatchedSets,
  ].forEach(addSet);

  const methodMap = new Map<string, StudyCatalogMethodMatch>();
  for (const row of [...(matchingMethodNames.data || []), ...(matchingMethodSubjects.data || [])] as any[]) {
    methodMap.set(row.id, { id: row.id, methodName: row.method_name, subjectName: row.subject_name });
  }
  const methods = [...methodMap.values()].sort((a, b) =>
    a.subjectName.localeCompare(b.subjectName, "nl") || a.methodName.localeCompare(b.methodName, "nl")
  );

  const bookMap = new Map<string, StudyCatalogBookMatch>();
  for (const row of [
    ...(matchingBookTitles.data || []),
    ...(matchingBookEditions.data || []),
    ...(matchingBookLevels.data || []),
    ...(matchingBookGrades.data || []),
  ] as any[]) {
    const method = Array.isArray(row.study_textbook_methods) ? row.study_textbook_methods[0] : row.study_textbook_methods;
    bookMap.set(row.id, {
      id: row.id, methodId: row.method_id, title: row.title,
      edition: row.edition || null, educationLevel: row.education_level || null,
      gradeScope: row.grade_scope || null, coverUrl: row.cover_url || null,
      methodName: method?.method_name || row.title, subjectName: method?.subject_name || "",
    });
  }
  const books = [...bookMap.values()].sort((a, b) =>
    a.subjectName.localeCompare(b.subjectName, "nl") || a.title.localeCompare(b.title, "nl") ||
    (a.edition || "").localeCompare(b.edition || "", "nl")
  );

  const allRows = [...ownedMap.values(), ...publicMap.values()];
  if (!allRows.length) return { owned: [], publicSets: [], methods, books };
  const { data: cards, error: cardsError } = await db
    .from("study_cards")
    .select("set_id")
    .in("set_id", allRows.map((row: any) => row.id));
  if (cardsError) throw cardsError;

  const counts = new Map<string, number>();
  for (const card of cards || []) counts.set(card.set_id, (counts.get(card.set_id) || 0) + 1);
  const toMatch = (row: any): StudySetSearchMatch => {
    const method = Array.isArray(row.study_textbook_methods) ? row.study_textbook_methods[0] : row.study_textbook_methods;
    const book = Array.isArray(row.study_textbooks) ? row.study_textbooks[0] : row.study_textbooks;
    const subject = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
    return {
      id: row.id,
      title: row.title || "Naamloze studieset",
      description: row.description || "",
      emoji: row.emoji || "📚",
      ownerId: row.owner_id,
      isPublic: row.is_public === true,
      cardsCount: counts.get(row.id) || 0,
      methodName: method?.method_name || null,
      textbookLabel: book ? [book.title, book.edition, book.education_level, book.grade_scope].filter(Boolean).join(" · ") : null,
      subjectName: subject?.name || method?.subject_name || null,
      updatedAt: new Date(row.updated_at).getTime(),
    };
  };
  const score = (item: StudySetSearchMatch) => {
    const title = item.title.toLocaleLowerCase();
    const needle = query.toLocaleLowerCase();
    return title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
  };
  const sortMatches = (a: StudySetSearchMatch, b: StudySetSearchMatch) =>
    score(a) - score(b) || b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, "nl");

  return {
    owned: [...ownedMap.values()].map(toMatch).sort(sortMatches),
    publicSets: [...publicMap.values()].map(toMatch).sort(sortMatches),
    methods,
    books,
  };
}
