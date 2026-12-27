const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ChannelRow = {
  id: string;
  name: string;
  youtube_username: string | null;
  youtube_url: string;
  youtube_channel_id: string | null;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function thumbnailUrl(thumbnails: any): string | null {
  return thumbnails?.maxres?.url
    || thumbnails?.high?.url
    || thumbnails?.medium?.url
    || thumbnails?.default?.url
    || null;
}

function userScopedRestHeaders(req: Request): HeadersInit {
  const apiKey = req.headers.get("apikey")
    || Deno.env.get("SUPABASE_ANON_KEY")
    || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const authorization = req.headers.get("authorization");
  if (!apiKey || !authorization) {
    throw new Error("De geauthenticeerde Supabase-verbinding ontbreekt. Meld je opnieuw aan en probeer opnieuw.");
  }
  // Forward the signed-in user's JWT so the existing authenticated SELECT
  // policy on youtube_channels applies. No service-role key is needed here.
  return { apikey: apiKey, Authorization: authorization };
}

async function loadChannelConfig(channelDbId: string, req: Request): Promise<ChannelRow | null> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) throw new Error("SUPABASE_URL ontbreekt in de Edge Function-configuratie.");

  const query = new URLSearchParams({
    select: "id,name,youtube_username,youtube_url,youtube_channel_id",
    id: `eq.${channelDbId}`,
    limit: "1",
  });
  const response = await fetch(`${supabaseUrl}/rest/v1/youtube_channels?${query}`, {
    headers: userScopedRestHeaders(req),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Kanaalcatalogus ophalen mislukt (HTTP ${response.status}). ${details.slice(0, 180)}`);
  }
  const rows = await response.json();
  return Array.isArray(rows) && rows[0] ? rows[0] as ChannelRow : null;
}

async function loadChannelConfigs(channelDbIds: string[], req: Request): Promise<ChannelRow[]> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) throw new Error("SUPABASE_URL ontbreekt in de Edge Function-configuratie.");

  const ids = channelDbIds.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id),
  ).slice(0, 30);
  if (!ids.length) return [];

  const query = new URLSearchParams({
    select: "id,name,youtube_username,youtube_url,youtube_channel_id",
    id: `in.(${ids.join(",")})`,
  });
  const response = await fetch(`${supabaseUrl}/rest/v1/youtube_channels?${query}`, {
    headers: userScopedRestHeaders(req),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Kanaalcatalogus ophalen mislukt (HTTP ${response.status}). ${details.slice(0, 180)}`);
  }
  return await response.json() as ChannelRow[];
}

async function youtubeRequest(params: Record<string, string>) {
  const apiKey = Deno.env.get("YOUTUBE_API_KEY");
  if (!apiKey) {
    return { error: "YOUTUBE_API_KEY ontbreekt. Voeg een YouTube Data API v3-key toe bij Supabase → Project Settings → Edge Functions → Secrets.", status: 503 };
  }
  const url = new URL("https://youtube.googleapis.com/youtube/v3/channels");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("key", apiKey);

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = payload?.error?.errors?.[0]?.reason || "";
    const message = payload?.error?.message || "YouTube kon het kanaal niet ophalen.";
    return {
      error: reason === "quotaExceeded"
        ? "De dagelijkse YouTube API-quota is bereikt. Probeer het morgen opnieuw."
        : String(message).slice(0, 400),
      status: response.status === 403 ? 429 : response.status,
    };
  }
  return { payload, status: 200 };
}

async function resolveChannel(channel: ChannelRow) {
  const username = channel.youtube_username?.trim() || "";
  const url = channel.youtube_url || "";
  const directId = channel.youtube_channel_id
    || url.match(/youtube\.com\/channel\/([A-Za-z0-9_-]+)/i)?.[1];

  const queries: Record<string, string>[] = [];
  if (directId) queries.push({ id: directId, part: "snippet,contentDetails" });
  else if (username.startsWith("@")) queries.push({ forHandle: username, part: "snippet,contentDetails" });
  else if (username) {
    queries.push({ forUsername: username, part: "snippet,contentDetails" });
    queries.push({ forHandle: `@${username}`, part: "snippet,contentDetails" });
  } else {
    const legacyUser = url.match(/youtube\.com\/user\/([^/?]+)/i)?.[1];
    const handle = url.match(/youtube\.com\/@([^/?]+)/i)?.[1];
    if (legacyUser) queries.push({ forUsername: legacyUser, part: "snippet,contentDetails" });
    if (handle) queries.push({ forHandle: `@${handle}`, part: "snippet,contentDetails" });
  }

  if (!queries.length) return { error: "Dit kanaal heeft nog geen koppelbare YouTube-handle of kanaal-ID.", status: 422 };

  let lastError: any = null;
  for (const params of queries) {
    const result = await youtubeRequest(params);
    if ((result as any).error) {
      lastError = result;
      if ((result as any).status === 503 || (result as any).status === 429) return result;
      continue;
    }
    const items = (result as any).payload?.items || [];
    if (!items.length) continue;
    const item = items[0];
    const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads;
    return {
      channel: {
        id: item.id,
        title: item.snippet?.title || channel.name,
        description: item.snippet?.description || "",
        customUrl: item.snippet?.customUrl || channel.youtube_username || "",
        thumbnailUrl: thumbnailUrl(item.snippet?.thumbnails),
        uploadsPlaylistId: uploadsPlaylistId || null,
        sourceUrl: channel.youtube_url,
      },
      status: 200,
    };
  }
  return lastError || { error: "YouTube kon dit kanaal niet vinden. Controleer de handle of voeg de kanaal-ID toe aan de catalogus.", status: 404 };
}

async function searchChannelVideos(channelId: string, query: string, pageToken?: string) {
  const apiKey = Deno.env.get("YOUTUBE_API_KEY");
  if (!apiKey) return { error: "YOUTUBE_API_KEY ontbreekt in Supabase Edge Function Secrets.", status: 503 };
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) return { error: "Ongeldige YouTube-kanaal-ID voor zoeken.", status: 400 };
  const cleanQuery = query.trim().slice(0, 100);
  if (!cleanQuery) return { error: "Vul een zoekterm in.", status: 400 };
  const url = new URL("https://youtube.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet"); url.searchParams.set("channelId", channelId);
  url.searchParams.set("type", "video"); url.searchParams.set("q", cleanQuery);
  url.searchParams.set("maxResults", "50"); url.searchParams.set("order", "relevance"); url.searchParams.set("key", apiKey);
  if (pageToken) {
    if (pageToken.length > 2048 || /[\\u0000-\\u001f\\u007f]/.test(pageToken)) return { error: "Ongeldige YouTube-paginatoken. Start de zoekopdracht opnieuw.", status: 400 };
    url.searchParams.set("pageToken", pageToken);
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = payload?.error?.errors?.[0]?.reason || "";
    const message = payload?.error?.message || "Zoeken in dit YouTube-kanaal is mislukt.";
    return { error: reason === "quotaExceeded" ? "De dagelijkse YouTube API-quota is bereikt. Zoeken gebruikt extra YouTube-quota; probeer het morgen opnieuw." : String(message).slice(0, 400), status: response.status === 403 ? 429 : response.status };
  }
  const videos = (payload.items || []).filter((item: any) => item.id?.videoId).map((item: any) => ({
    videoId: item.id.videoId, title: item.snippet?.title || "Video zonder titel", description: item.snippet?.description || "",
    tags: [], publishedAt: item.snippet?.publishedAt || null, thumbnailUrl: thumbnailUrl(item.snippet?.thumbnails), channelTitle: item.snippet?.channelTitle || "",
  }));
  return { videos, nextPageToken: payload.nextPageToken || null, totalResults: payload.pageInfo?.totalResults || null, resultsPerPage: payload.pageInfo?.resultsPerPage || videos.length, status: 200 };
}

async function listVideos(uploadsPlaylistId: string, pageToken?: string, afterVideoId?: string) {
  const apiKey = Deno.env.get("YOUTUBE_API_KEY");
  if (!apiKey) return { error: "YOUTUBE_API_KEY ontbreekt. Voeg een YouTube Data API v3-key toe bij Supabase → Project Settings → Edge Functions → Secrets.", status: 503 };
  if (!/^UU[A-Za-z0-9_-]{20,}$/.test(uploadsPlaylistId)) {
    return { error: "Ongeldige uploads-playlist voor dit kanaal.", status: 400 };
  }
  const requestPlaylistPage = async (token?: string) => {
    const url = new URL("https://youtube.googleapis.com/youtube/v3/playlistItems");
    url.searchParams.set("part", "snippet,contentDetails");
    url.searchParams.set("playlistId", uploadsPlaylistId);
    url.searchParams.set("maxResults", "50");
    url.searchParams.set("key", apiKey);
    if (token) url.searchParams.set("pageToken", token);
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    const payload = await response.json().catch(() => ({}));
    return { response, payload };
  };

  let { response, payload } = await requestPlaylistPage(pageToken);
  // YouTube page tokens are opaque and can occasionally expire or become
  // invalid. Recover by walking the playlist from the beginning until the
  // last video already shown by Grutto is found, then fetch its next page.
  if (!response.ok && pageToken && afterVideoId && payload?.error?.errors?.[0]?.reason === "invalidPageToken") {
    let cursor: string | undefined;
    let foundAnchor = false;
    for (let page = 0; page < 20; page += 1) {
      const current = await requestPlaylistPage(cursor);
      if (!current.response.ok) {
        const reason = current.payload?.error?.errors?.[0]?.reason || "";
        const message = current.payload?.error?.message || "De video's konden niet worden geladen.";
        return {
          error: reason === "quotaExceeded"
            ? "De dagelijkse YouTube API-quota is bereikt. Probeer het morgen opnieuw."
            : String(message).slice(0, 400),
          status: current.response.status === 403 ? 429 : current.response.status,
        };
      }
      const items = current.payload?.items || [];
      if (items.some((item: any) =>
        (item.contentDetails?.videoId || item.snippet?.resourceId?.videoId) === afterVideoId
      )) {
        foundAnchor = true;
        const nextToken = current.payload?.nextPageToken;
        if (!nextToken) return { videos: [], nextPageToken: null, recoveredPagination: true, status: 200 };
        const next = await requestPlaylistPage(nextToken);
        response = next.response;
        payload = next.payload;
        break;
      }
      cursor = current.payload?.nextPageToken;
      if (!cursor) break;
    }
    if (!foundAnchor) {
      return { error: "De laatst geladen video is niet meer terug te vinden in deze playlist. Open het kanaal opnieuw om de lijst te vernieuwen.", status: 409 };
    }
  }

  if (!response.ok) {
    const reason = payload?.error?.errors?.[0]?.reason || "";
    const message = payload?.error?.message || "De video's konden niet worden geladen.";
    return {
      error: reason === "quotaExceeded"
        ? "De dagelijkse YouTube API-quota is bereikt. Probeer het morgen opnieuw."
        : reason === "invalidPageToken"
          ? "YouTube heeft de paginering geweigerd. Open het kanaal opnieuw om de lijst te vernieuwen."
          : String(message).slice(0, 400),
      status: response.status === 403 ? 429 : response.status,
    };
  }

  const playlistItems = (payload.items || []).filter((item: any) => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId);
  const videoIds = playlistItems.map((item: any) => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId);
  const detailsById = new Map<string, any>();
  const detailUrl = new URL("https://youtube.googleapis.com/youtube/v3/videos");
  detailUrl.searchParams.set("part", "snippet");
  detailUrl.searchParams.set("id", videoIds.join(","));
  detailUrl.searchParams.set("key", apiKey);
  if (videoIds.length) {
    const detailResponse = await fetch(detailUrl, { signal: AbortSignal.timeout(15000) });
    if (detailResponse.ok) {
      const detailPayload = await detailResponse.json().catch(() => ({}));
      for (const detail of detailPayload.items || []) detailsById.set(detail.id, detail.snippet);
    }
  }
  const videos = playlistItems.map((item: any) => {
    const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
    const details = detailsById.get(videoId);
    return {
      videoId,
      title: details?.title || item.snippet?.title || "Video zonder titel",
      description: details?.description || item.snippet?.description || "",
      tags: Array.isArray(details?.tags) ? details.tags : [],
      publishedAt: details?.publishedAt || item.snippet?.publishedAt || null,
      thumbnailUrl: thumbnailUrl(details?.thumbnails || item.snippet?.thumbnails),
      channelTitle: details?.channelTitle || item.snippet?.channelTitle || "",
    };
  });

  return {
    videos,
    nextPageToken: payload.nextPageToken || null,
    totalResults: payload.pageInfo?.totalResults || null,
    resultsPerPage: payload.pageInfo?.resultsPerPage || videos.length,
    status: 200,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Gebruik POST." }, 405);

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Ongeldig verzoek." }, 400);

    if (body.action === "channel") {
      const channelDbId = String(body.channelDbId || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(channelDbId)) {
        return json({ error: "Ongeldig kanaal." }, 400);
      }
      const channel = await loadChannelConfig(channelDbId, req);
      if (!channel) return json({ error: "Kanaal bestaat niet in de Grutto-catalogus." }, 404);
      const result = await resolveChannel(channel);
      if ((result as any).error) return json({ error: (result as any).error }, (result as any).status || 502);
      return json({ channel: (result as any).channel });
    }

    if (body.action === "channels") {
      const ids = Array.isArray(body.channelDbIds) ? body.channelDbIds.map(String) : [];
      if (ids.length > 30) return json({ error: "Vraag maximaal 30 kanalen tegelijk op." }, 400);
      const channels = await loadChannelConfigs(ids, req);
      const apiKey = Deno.env.get("YOUTUBE_API_KEY");
      if (!apiKey) {
        return json({
          error: "YOUTUBE_API_KEY ontbreekt. Voeg een YouTube Data API v3-key toe bij Supabase → Project Settings → Edge Functions → Secrets.",
          channels: channels.map((channel) => ({ channelDbId: channel.id, error: "YOUTUBE_API_KEY ontbreekt." })),
        }, 503);
      }
      // Resolve channels concurrently. Sequential lookups made the catalogue
      // appear frozen while every channel waited for a separate Google request.
      const resolved = await Promise.all(channels.map(async (channel) => {
        try {
          const result = await resolveChannel(channel);
          if ((result as any).error) {
            return { channelDbId: channel.id, error: (result as any).error };
          }
          return { channelDbId: channel.id, channel: (result as any).channel };
        } catch (error) {
          return {
            channelDbId: channel.id,
            error: error instanceof Error ? error.message : "YouTube-kanaal ophalen mislukt.",
          };
        }
      }));
      return json({ channels: resolved });
    }

    if (body.action === "video") {
      const videoId = String(body.videoId || "");
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return json({ error: "Ongeldige YouTube-video-ID." }, 400);
      const apiKey = Deno.env.get("YOUTUBE_API_KEY");
      if (!apiKey) return json({ error: "YOUTUBE_API_KEY ontbreekt in Supabase Edge Function Secrets." }, 503);
      const url = new URL("https://youtube.googleapis.com/youtube/v3/videos");
      url.searchParams.set("part", "snippet");
      url.searchParams.set("id", videoId);
      url.searchParams.set("key", apiKey);
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const reason = payload?.error?.errors?.[0]?.reason || "";
        const message = payload?.error?.message || "YouTube-video ophalen mislukt.";
        return json({ error: reason === "quotaExceeded" ? "De dagelijkse YouTube API-quota is bereikt. Probeer het morgen opnieuw." : String(message).slice(0, 400) }, response.status === 403 ? 429 : response.status);
      }
      const item = payload.items?.[0];
      if (!item) return json({ error: "Deze YouTube-video bestaat niet (meer) of is niet openbaar." }, 404);
      const snippet = item.snippet || {};
      return json({
        video: {
          videoId: item.id,
          title: snippet.title || "Video zonder titel",
          description: snippet.description || "",
          tags: Array.isArray(snippet.tags) ? snippet.tags : [],
          publishedAt: snippet.publishedAt || null,
          thumbnailUrl: thumbnailUrl(snippet.thumbnails),
          channelTitle: snippet.channelTitle || "",
          channelId: snippet.channelId || "",
        },
      });
    }

    if (body.action === "searchVideos") {
      const result = await searchChannelVideos(String(body.channelId || ""), String(body.query || ""), typeof body.pageToken === "string" ? body.pageToken : undefined);
      if ((result as any).error) return json({ error: (result as any).error }, (result as any).status || 502);
      return json(result);
    }

    if (body.action === "videos") {
      const playlistId = String(body.uploadsPlaylistId || "");
      const result = await listVideos(playlistId, typeof body.pageToken === "string" ? body.pageToken : undefined, typeof body.afterVideoId === "string" ? body.afterVideoId : undefined);
      if ((result as any).error) return json({ error: (result as any).error }, (result as any).status || 502);
      return json(result);
    }

    return json({ error: "Onbekende actie." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Onbekende fout";
    console.error("youtube-library error:", message);
    return json({ error: `YouTube-integratie: ${message.slice(0, 300)}` }, 500);
  }
});
