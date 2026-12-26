import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const CLIENT_ID = "551498588751-aiuojj5bprqmhi3g4545mu2d3mri7v5r.apps.googleusercontent.com";
const CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET");

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { access_token, refresh_token, time_min, time_max } = await req.json();

    let token = String(access_token || "").trim();
    let tokenExpiresAt: string | null = null;
    if (!token) {
      return new Response(JSON.stringify({ error: "Google Calendar access token ontbreekt.", code: "missing_access_token" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate the access token with a bounded request before fetching calendars.
    const testResponse = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }
    );

    if (!testResponse.ok && [401, 403].includes(testResponse.status) && refresh_token) {
      if (!CLIENT_SECRET) {
        return new Response(
          JSON.stringify({ error: "Google Calendar-token is verlopen, maar GOOGLE_CLIENT_SECRET ontbreekt in Supabase Edge Function Secrets.", code: "google_oauth_secret_missing", reconnect_required: true }),
          { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const refreshResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          refresh_token: String(refresh_token),
          grant_type: "refresh_token",
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!refreshResponse.ok) {
        const refreshError = await refreshResponse.json().catch(() => ({}));
        console.error("Google Calendar token refresh rejected:", refreshResponse.status, String(refreshError.error || "unknown"));
        return new Response(
          JSON.stringify({ error: "Google Calendar-autorisatie is verlopen. Koppel Google Calendar opnieuw.", code: "google_refresh_rejected", reconnect_required: true }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const refreshData = await refreshResponse.json();
      if (!refreshData.access_token) {
        return new Response(JSON.stringify({ error: "Google gaf geen nieuw toegangstoken terug.", code: "google_refresh_empty" }), {
          status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      token = String(refreshData.access_token);
      const expiresIn = Math.max(60, Number(refreshData.expires_in) || 3600);
      tokenExpiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
    } else if (!testResponse.ok) {
      return new Response(
        JSON.stringify({ error: "Google Calendar kon de toegang niet valideren.", code: "google_access_denied", google_status: testResponse.status, reconnect_required: [401, 403].includes(testResponse.status) }),
        { status: [401, 403].includes(testResponse.status) ? 401 : 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get calendar list
    const calendarsResponse = await fetch(
      "https://www.googleapis.com/calendar/v3/users/me/calendarList",
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12_000) }
    );

    if (!calendarsResponse.ok) {
      return new Response(
        JSON.stringify({ error: "Failed to fetch calendars", new_token: token }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const calendars = await calendarsResponse.json();
    // Calendars are independent: fetch them concurrently instead of serially.
    const calendarResults = await Promise.all((calendars.items || []).map(async (calendar: any) => {
      try {
        const eventsUrl = new URL(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events`
        );
        eventsUrl.searchParams.set("maxResults", "250");
        eventsUrl.searchParams.set("singleEvents", "true");
        eventsUrl.searchParams.set("orderBy", "startTime");
        if (time_min) eventsUrl.searchParams.set("timeMin", time_min);
        if (time_max) eventsUrl.searchParams.set("timeMax", time_max);

        const eventsResponse = await fetch(eventsUrl.toString(), {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(12_000),
        });
        if (!eventsResponse.ok) {
          console.warn("Google Calendar events request failed:", eventsResponse.status);
          return [];
        }
        const eventsData = await eventsResponse.json();
        return (eventsData.items || []).filter((event: any) => event.status !== "cancelled").map((event: any) => ({
          id: event.id,
          title: event.summary || "(Geen titel)",
          start: event.start?.dateTime || event.start?.date,
          end: event.end?.dateTime || event.end?.date,
          allDay: !event.start?.dateTime,
          calendarName: calendar.summary,
          calendarColor: calendar.backgroundColor,
        }));
      } catch (error) {
        console.error("Google Calendar calendar fetch failed:", error instanceof Error ? error.message : "unknown");
        return [];
      }
    }));
    const allEvents: any[] = calendarResults.flat();

    return new Response(
      JSON.stringify({ events: allEvents, new_token: token !== access_token ? token : null, new_token_expiry: tokenExpiresAt }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    console.error("Error fetching Google Calendar events:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
