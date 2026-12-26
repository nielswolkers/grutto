// deno-lint-ignore-file no-explicit-any
// Shared, user-scoped data readers for Grutto AI. Every query is restricted
// to the already verified user ID supplied by scholar-chat.

export async function listStudySets(db: any, userId: string, searchTerm = "", includeCards = true) {
  const [libraryResult, subjectsResult, ownedResult] = await Promise.all([
    db.from("study_set_library")
      .select("set_id, subject_id, last_studied, study_sets(id, title, description, emoji, owner_id, subject_id, created_at, updated_at)")
      .eq("user_id", userId),
    db.from("subjects").select("id, name").eq("user_id", userId),
    db.from("study_sets")
      .select("id, title, description, emoji, owner_id, subject_id, created_at, updated_at")
      .eq("owner_id", userId)
      .order("updated_at", { ascending: false }),
  ]);
  if (libraryResult.error) return { error: libraryResult.error.message, sets: [] };
  if (subjectsResult.error) return { error: subjectsResult.error.message, sets: [] };
  if (ownedResult.error) return { error: ownedResult.error.message, sets: [] };

  const rowsById = new Map<string, any>();
  for (const row of libraryResult.data || []) {
    if (row.study_sets?.id) rowsById.set(row.study_sets.id, row);
  }
  for (const set of ownedResult.data || []) {
    if (!rowsById.has(set.id)) {
      rowsById.set(set.id, {
        set_id: set.id,
        subject_id: set.subject_id,
        last_studied: null,
        study_sets: set,
      });
    }
  }
  const visible = [...rowsById.values()];
  const subjectNames = new Map((subjectsResult.data || []).map((subject: any) => [subject.id, subject.name]));
  const setIds = visible.map((row: any) => row.set_id).filter(Boolean);
  let allCards: any[] = [];
  let cardsQueryTruncated = false;
  const maxCardsFetched = 20000;
  const pageSize = 1000;
  if (includeCards && setIds.length) {
    for (let offset = 0; offset < maxCardsFetched; offset += pageSize) {
      const { data, error } = await db.from("study_cards")
        .select("id, set_id, term, definition, position")
        .in("set_id", setIds)
        .order("set_id", { ascending: true })
        .order("position", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) return { error: error.message, sets: [] };
      const page = data || [];
      allCards.push(...page);
      if (page.length < pageSize) break;
      if (offset + pageSize >= maxCardsFetched) cardsQueryTruncated = true;
    }
  }

  const cardsBySet = new Map<string, any[]>();
  for (const card of allCards) {
    const rows = cardsBySet.get(card.set_id) || [];
    rows.push({ id: card.id, term: card.term, definition: card.definition, position: card.position });
    cardsBySet.set(card.set_id, rows);
  }
  const terms = String(searchTerm || "").toLocaleLowerCase("nl-NL")
    .split(/[^\p{L}\p{N}]+/u).filter((term) => term.length >= 2);

  let includedCards = 0;
  const maxCardsInContext = 5000;
  const sets = visible.map((row: any) => {
    const set = row.study_sets;
    const subjectId = row.subject_id ?? (set.owner_id === userId ? set.subject_id : null);
    const cards = cardsBySet.get(set.id) || [];
    const haystack = [
      set.title, set.description, subjectId ? subjectNames.get(subjectId) : "",
      ...cards.flatMap((card: any) => [card.term, card.definition]),
    ].join(" ").toLocaleLowerCase("nl-NL");
    const matches = !terms.length || terms.some((term) => haystack.includes(term));
    const selectedCards = includeCards && matches ? cards.slice(0, Math.max(0, maxCardsInContext - includedCards)) : [];
    includedCards += selectedCards.length;
    return {
      id: set.id,
      title: set.title,
      emoji: set.emoji || "📚",
      description: set.description || "",
      owner_id: set.owner_id,
      is_owner: set.owner_id === userId,
      subject_id: subjectId,
      subject_name: subjectId ? subjectNames.get(subjectId) ?? null : null,
      created_at: set.created_at,
      updated_at: set.updated_at,
      last_studied: row.last_studied,
      card_count: includeCards && !cardsQueryTruncated ? cards.length : undefined,
      cards_returned: includeCards && matches ? selectedCards.length : undefined,
      cards_truncated: includeCards && matches
        ? selectedCards.length < cards.length || cardsQueryTruncated
        : undefined,
      cards: includeCards && matches ? selectedCards : undefined,
      matches_search: matches,
    };
  });

  const matchingSets = sets.filter((set: any) => set.matches_search);
  return {
    sets: matchingSets,
    total_sets: sets.length,
    matching_sets: matchingSets.length,
    total_cards: includeCards ? allCards.length : null,
    cards_returned: includedCards,
    cards_included: includeCards,
    cards_complete: includeCards && !cardsQueryTruncated
      && includedCards === allCards.length
      && sets.every((set: any) => !set.cards_truncated),
    cards_query_truncated: cardsQueryTruncated,
    search: searchTerm || null,
  };
}

async function edgeFunctionRequest(supabaseUrl: string, serviceRole: string, name: string, body: any) {
  const url = supabaseUrl.replace(/\/$/, "") + "/functions/v1/" + name;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + serviceRole,
      "apikey": serviceRole,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result?.error || (name + " HTTP " + response.status));
  return result;
}

function parseCalendarIcs(content: string, provider: string, displayName: string | null, from: string, to: string) {
  const unfolded = String(content || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const output: any[] = [];
  const unescape = (value: string) => value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");

  const toDateValue = (raw: string, timezone: string) => {
    const dateOnly = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (dateOnly) return { value: dateOnly[1] + "-" + dateOnly[2] + "-" + dateOnly[3], allDay: true };
    const match = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
    if (!match) return { value: raw, allDay: false };
    const [, year, month, day, hour, minute, second, utc] = match;
    const guess = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second);
    if (utc === "Z") return { value: new Date(guess).toISOString(), allDay: false };
    try {
      const label = new Intl.DateTimeFormat("en-US", { timeZone: timezone || "Europe/Amsterdam", timeZoneName: "shortOffset" })
        .formatToParts(new Date(guess)).find((part) => part.type === "timeZoneName")?.value || "GMT+0";
      const offset = label.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
      const minutes = offset ? (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3] || 0)) : 0;
      return { value: new Date(guess - minutes * 60_000).toISOString(), allDay: false };
    } catch {
      return { value: new Date(guess).toISOString(), allDay: false };
    }
  };

  let current: Record<string, string> | null = null;
  for (const line of unfolded) {
    if (line === "BEGIN:VEVENT") { current = {}; continue; }
    if (line === "END:VEVENT" && current) {
      const start = current.DTSTART ? toDateValue(current.DTSTART, current.DTSTART_TZID || "Europe/Amsterdam") : null;
      const end = current.DTEND ? toDateValue(current.DTEND, current.DTEND_TZID || current.DTSTART_TZID || "Europe/Amsterdam") : start;
      if (current.SUMMARY && start && start.value >= from.slice(0, 10) && start.value <= to) {
        output.push({
          id: current.UID || provider + "-" + output.length,
          title: unescape(current.SUMMARY),
          start_time: start.value,
          end_time: end?.value || start.value,
          all_day: start.allDay,
          source: provider,
          calendar_name: displayName || provider,
          location: current.LOCATION ? unescape(current.LOCATION) : null,
          description: current.DESCRIPTION ? unescape(current.DESCRIPTION).slice(0, 1000) : null,
        });
      }
      current = null;
      if (output.length >= 1500) break;
      continue;
    }
    if (!current) continue;
    const split = line.indexOf(":");
    if (split < 0) continue;
    const left = line.slice(0, split);
    const value = line.slice(split + 1);
    const [property, ...parameters] = left.split(";");
    const timezone = parameters.find((parameter) => parameter.toUpperCase().startsWith("TZID="))?.slice(5);
    if (property === "DTSTART" || property === "DTEND") {
      current[property] = value;
      if (timezone) current[property + "_TZID"] = timezone;
    } else if (["SUMMARY", "UID", "LOCATION", "DESCRIPTION"].includes(property)) {
      current[property] = value;
    }
  }
  return output;
}

export async function listCalendarEventsForUser(db: any, userId: string, args: any, supabaseUrl: string, serviceRole: string) {
  const now = new Date();
  // Keep the default AI agenda window useful and bounded; callers can request a wider range explicitly.
  const from = args.from || new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const to = args.to || new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();

  const [localResult, tasksResult, connectionsResult, googleConnectionsResult] = await Promise.all([
    db.from("calendar_events").select("id, title, description, start_time, end_time, all_day, location, event_type, color")
      .eq("user_id", userId).gte("start_time", from).lte("start_time", to).order("start_time").limit(1500),
    db.from("tasks").select("id, title, description, due_date, due_time, completed, priority, add_to_calendar")
      .eq("user_id", userId).eq("completed", false).eq("add_to_calendar", true).order("due_date").limit(1500),
    db.from("calendar_connections").select("provider, display_name, ics_url").eq("user_id", userId),
    db.from("google_calendar_connections").select("id, google_email, google_name, access_token, refresh_token")
      .eq("user_id", userId),
  ]);

  const errors: string[] = [];
  if (localResult.error) errors.push("Grutto-agenda: " + localResult.error.message);
  if (tasksResult.error) errors.push("Agenda-taken: " + tasksResult.error.message);
  if (connectionsResult.error) errors.push("Agenda-koppelingen: " + connectionsResult.error.message);
  if (googleConnectionsResult.error) errors.push("Google Calendar-koppelingen: " + googleConnectionsResult.error.message);

  const events: any[] = (localResult.data || []).map((event: any) => ({
    id: event.id, title: event.title, description: event.description,
    start_time: event.start_time, end_time: event.end_time, all_day: event.all_day,
    location: event.location, event_type: event.event_type, color: event.color, source: "grutto",
  }));
  for (const task of tasksResult.data || []) {
    const due = task.due_time ? task.due_date + "T" + task.due_time + ":00" : task.due_date;
    if (due < from.slice(0, 10) || due > to) continue;
    events.push({
      id: "task-" + task.id, title: task.title, description: task.description,
      start_time: due, end_time: due, all_day: !task.due_time,
      event_type: "taak", priority: task.priority, source: "task",
    });
  }

  const [icsResults, googleResults] = await Promise.all([
    Promise.all((connectionsResult.data || []).map(async (connection: any) => {
      try {
        const response = await edgeFunctionRequest(supabaseUrl, serviceRole, "fetch-ics", { url: connection.ics_url });
        return parseCalendarIcs(response.content || "", connection.provider || "external", connection.display_name, from, to);
      } catch (error) {
        errors.push((connection.provider || "Externe agenda") + ": " + (error as Error).message);
        return [];
      }
    })),
    Promise.all((googleConnectionsResult.data || []).map(async (connection: any) => {
      try {
        const response = await edgeFunctionRequest(supabaseUrl, serviceRole, "google-calendar-events", {
          access_token: connection.access_token,
          refresh_token: connection.refresh_token,
          time_min: from,
          time_max: to,
        });
        if (response.new_token) {
          const { error: updateError } = await db.from("google_calendar_connections")
            .update({
              access_token: response.new_token,
              token_expiry: response.new_token_expiry || new Date(Date.now() + 60 * 60 * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", connection.id).eq("user_id", userId);
          if (updateError) errors.push("Google Calendar-token vernieuwd maar niet opgeslagen: " + updateError.message);
        }
        return (response.events || []).map((event: any) => ({
          id: "google-" + String(event.id || ""),
          title: event.title || "(Geen titel)",
          start_time: event.start,
          end_time: event.end,
          all_day: event.allDay === true,
          location: null,
          event_type: "google_calendar",
          color: event.calendarColor || null,
          calendar_name: event.calendarName || connection.google_name || connection.google_email || "Google Calendar",
          source: "google_calendar",
        }));
      } catch (error) {
        errors.push("Google Calendar (" + (connection.google_email || "gekoppeld account") + "): " + (error as Error).message);
        return [];
      }
    })),
  ]);
  for (const imported of icsResults) events.push(...imported);
  for (const imported of googleResults) events.push(...imported);

  const seen = new Set<string>();
  const unique = events.filter((event) => {
    const key = String(event.start_time || "").slice(0, 16) + "|" +
      String(event.title || "").toLocaleLowerCase("nl-NL").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));

  return {
    data: unique,
    sources: {
      grutto_events: localResult.data?.length || 0,
      task_deadlines: tasksResult.data?.length || 0,
      external_calendar_connections: connectionsResult.data?.length || 0,
      google_calendar_connections: googleConnectionsResult.data?.length || 0,
      google_calendar_events: googleResults.reduce((total: number, rows: any[]) => total + rows.length, 0),
      google_calendar_included_in_ai_context: (googleConnectionsResult.data || []).length > 0,
    },
    errors,
    window: { from, to, timezone: "Europe/Amsterdam" },
  };
}

export async function searchChatHistory(db: any, userId: string, search = "", requestedLimit = 25) {
  const { data: threads, error: threadError } = await db.from("scholar_threads")
    .select("id, title, created_at, updated_at").eq("user_id", userId)
    .order("updated_at", { ascending: false }).limit(500);
  if (threadError) return { error: threadError.message, matches: [] };
  const threadIds = (threads || []).map((thread: any) => thread.id);
  if (!threadIds.length) return { matches: [], total_threads: 0, total_messages_searched: 0 };

  const { data: messages, error: messageError } = await db.from("scholar_messages")
    .select("thread_id, role, parts, created_at").in("thread_id", threadIds)
    .order("created_at", { ascending: false }).limit(10000);
  if (messageError) return { error: messageError.message, matches: [] };

  const titleById = new Map((threads || []).map((thread: any) => [thread.id, thread.title]));
  const terms = String(search || "").toLocaleLowerCase("nl-NL").split(/[^\p{L}\p{N}]+/u).filter((term) => term.length >= 3);
  const matches = (messages || []).filter((message: any) => {
    const content = String(message.parts?.text || message.parts?.payload?.intro || "").toLocaleLowerCase("nl-NL");
    return !terms.length || terms.some((term) => content.includes(term));
  }).slice(0, Math.max(1, Math.min(60, Number(requestedLimit) || 25)));

  return {
    matches: matches.map((message: any) => ({
      thread_title: titleById.get(message.thread_id) || "Gesprek",
      role: message.role,
      created_at: message.created_at,
      text: String(message.parts?.text || message.parts?.payload?.intro || "").slice(0, 2200),
      attachment_names: message.parts?.attachment_names || [],
      payload: message.role === "assistant" ? message.parts?.payload || null : undefined,
    })),
    total_threads: threads?.length || 0,
    total_messages_searched: messages?.length || 0,
    search: search || null,
  };
}

export async function getOwnedThreadHistory(db: any, userId: string, threadId: string) {
  if (!threadId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(threadId)) return null;
  const { data: thread, error: threadError } = await db.from("scholar_threads")
    .select("id").eq("id", threadId).eq("user_id", userId).maybeSingle();
  if (threadError || !thread) return null;
  const { data, error } = await db.from("scholar_messages")
    .select("role, parts, created_at").eq("thread_id", threadId)
    .order("created_at", { ascending: false }).limit(24);
  if (error || !data) return null;
  return data.reverse().map((row: any) => {
    const parts = row.parts || {};
    const content = String(parts.text || "");
    const payload = parts.payload;
    const sourceDetails = row.role === "assistant" && payload
      ? "\n\n[Opgeslagen antwoordgegevens: " + JSON.stringify({
        comparison: payload.comparison,
        results: payload.results,
        study_sets: payload.study_sets,
        app_action: payload.app_action,
        followUps: payload.followUps,
      }).slice(0, 12000) + "]"
      : "";
    const attachments = Array.isArray(parts.attachment_names) && parts.attachment_names.length
      ? "\n[Bijlagen: " + parts.attachment_names.join(", ") + "]"
      : "";
    return { role: row.role === "assistant" ? "assistant" : "user", content: (content + attachments + sourceDetails).slice(0, 3000) };
  });
}
