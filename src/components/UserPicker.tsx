import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Search, X } from "lucide-react";

export interface PickedUser {
  id: string;
  username: string;
  name: string;
  avatar_url?: string | null;
}

const RECENT_KEY = "grutto_recent_people";

export function getRecentUsers(): PickedUser[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return [];
  }
}

export function rememberUsers(users: PickedUser[]) {
  const existing = getRecentUsers().filter((u) => !users.some((n) => n.id === u.id));
  localStorage.setItem(RECENT_KEY, JSON.stringify([...users, ...existing].slice(0, 8)));
}

const initials = (n: string) => n.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();

function UserRow({ u, onClick }: { u: PickedUser; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-12 w-full px-3 text-left hover:bg-accent transition-colors flex items-center gap-3">
      <Avatar className="w-8 h-8">
        {u.avatar_url && <AvatarImage src={u.avatar_url} className="object-cover" />}
        <AvatarFallback className="text-xs">{initials(u.name || u.username)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="font-medium truncate">{u.name}</p>
        <p className="text-sm text-muted-foreground truncate">@{u.username}</p>
      </div>
    </button>
  );
}

interface Props {
  selected: PickedUser[];
  onChange: (users: PickedUser[]) => void;
  excludeIds?: string[];
  mutualOnly?: boolean;
}

export function UserPicker({ selected, onChange, excludeIds = [], mutualOnly = true }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRequestRef = useRef(0);
  const [myId, setMyId] = useState<string | null>(null);
  const [mutualIds, setMutualIds] = useState<Set<string>>(new Set());
  const [followsLoaded, setFollowsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const loadPickerContext = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const id = sessionData.session?.user.id ?? null;
      if (!id) {
        if (!cancelled) {
          setMyId(null);
          setMutualIds(new Set());
          setFollowsLoaded(true);
        }
        return;
      }

      let mutual = new Set<string>();
      if (mutualOnly) {
        const [followingResult, followerResult] = await Promise.all([
          supabase.from("follows").select("following_id").eq("follower_id", id),
          supabase.from("follows").select("follower_id").eq("following_id", id),
        ]);
        const followingIds = new Set((followingResult.data || []).map((row) => row.following_id));
        mutual = new Set((followerResult.data || [])
          .map((row) => row.follower_id)
          .filter((otherId) => followingIds.has(otherId)));
      }

      if (!cancelled) {
        setMyId(id);
        setMutualIds(mutual);
        setFollowsLoaded(true);
      }
    };

    setFollowsLoaded(false);
    loadPickerContext();
    return () => { cancelled = true; };
  }, [mutualOnly]);

  const hidden = (id: string) =>
    id === myId ||
    (mutualOnly && !mutualIds.has(id)) ||
    excludeIds.includes(id) ||
    selected.some((s) => s.id === id);

  useEffect(() => {
    const normalizedQuery = query.trim();
    const requestId = ++searchRequestRef.current;

    if (!followsLoaded || normalizedQuery.length < 2) {
      setResults([]);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    const t = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);

      try {
        let data;
        let error;

        if (!mutualOnly) {
          // Group invitations may include users who are not mutual connections.
          // The RPC returns only the small set of profile fields needed by this picker.
          const result = await supabase.rpc("search_profiles_for_group_invite", {
            p_query: normalizedQuery,
            p_limit: 50,
          });
          data = result.data;
          error = result.error;
        } else {
          const q = normalizedQuery.replace(/[%,()]/g, "");
          const result = await supabase
            .from("profiles")
            .select("user_id, username, display_name, full_name, avatar_url")
            .or(`username.ilike.%${q}%,display_name.ilike.%${q}%,full_name.ilike.%${q}%`)
            .limit(50);
          data = result.data;
          error = result.error;
        }

        if (error) throw error;

        const mapped = (data || [])
          .filter((profile) => !mutualOnly || mutualIds.has(profile.user_id))
          .map((profile) => ({
            id: profile.user_id,
            username: profile.username || "",
            name: profile.display_name || profile.full_name || profile.username || "Grutto-gebruiker",
            avatar_url: profile.avatar_url,
          }));

        if (requestId === searchRequestRef.current) setResults(mapped);
      } catch (error) {
        console.error("User search failed:", error);
        if (requestId === searchRequestRef.current) {
          setResults([]);
          setSearchError("Gebruikers zoeken is mislukt. Probeer het opnieuw.");
        }
      } finally {
        if (requestId === searchRequestRef.current) setIsSearching(false);
      }
    }, 250);

    return () => {
      clearTimeout(t);
      if (searchRequestRef.current === requestId) searchRequestRef.current += 1;
    };
  }, [query, mutualIds, followsLoaded, mutualOnly]);

  const add = (u: PickedUser) => { onChange([...selected, u]); setQuery(""); setResults([]); };
  const recents = getRecentUsers().filter((u) => !hidden(u.id));
  const visibleResults = results.filter((u) => !hidden(u.id));

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder={mutualOnly ? "Zoek onder wederzijdse volgers" : "Zoek iedereen op Grutto"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      {query === "" && recents.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Laatst gebruikt:</p>
          <div className="relative">
            <div className="max-h-44 overflow-y-auto rounded-lg border">
              {recents.map((u) => <UserRow key={u.id} u={u} onClick={() => add(u)} />)}
            </div>
            {recents.length > 3 && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-9 rounded-b-lg bg-gradient-to-t from-background via-background/75 to-transparent" />
            )}
          </div>
        </div>
      )}

      {visibleResults.length > 0 && (
        <div className="relative">
          <div className="max-h-44 overflow-y-auto rounded-lg border">
            {visibleResults.map((u) => <UserRow key={u.id} u={u} onClick={() => add(u)} />)}
          </div>
          {visibleResults.length > 3 && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-9 rounded-b-lg bg-gradient-to-t from-background via-background/75 to-transparent" />
          )}
        </div>
      )}
      {query.trim().length >= 2 && isSearching && visibleResults.length === 0 && (
        <p className="text-sm text-muted-foreground">Zoeken...</p>
      )}
      {query.trim().length >= 2 && searchError && (
        <p role="alert" className="text-sm text-destructive">{searchError}</p>
      )}
      {query.trim().length >= 2 && followsLoaded && !isSearching && !searchError && visibleResults.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {mutualOnly ? "Geen wederzijdse volgers gevonden" : "Geen gebruikers gevonden"}
        </p>
      )}

      {selected.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Geselecteerde gebruikers:</p>
          <div className="flex flex-wrap gap-2">
            {selected.map((u) => (
              <Badge key={u.id} variant="secondary" className="pl-3 pr-1 py-1 gap-1">
                <span>{u.name}</span>
                <span className="text-muted-foreground font-normal">@{u.username}</span>
                <Button type="button" variant="ghost" size="icon" className="h-4 w-4 ml-1" onClick={() => onChange(selected.filter((x) => x.id !== u.id))}>
                  <X className="w-3 h-3" />
                </Button>
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
