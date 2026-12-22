import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, Users, X, UserPlus, Play, Pause, Clock, ChevronLeft, ChevronRight, Settings, Trash2, Camera, FolderOpen, Newspaper, Lock, Globe, Square, Trophy, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { UserPicker, PickedUser, rememberUsers } from "@/components/UserPicker";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { format, startOfDay, endOfDay, addDays, subDays, addWeeks, subWeeks, addMonths, subMonths, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from "date-fns";
import { nl } from "date-fns/locale";
import { GroupPosts } from "@/components/studie/GroupPosts";
import { MemberStatsGrid } from "@/components/studie/MemberStatsGrid";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useVerifiedGroups } from "@/hooks/useVerifiedStatus";
import { fireConfetti } from "@/components/ConfettiOverlay";
import PomodoroTimer from "@/components/studie/PomodoroTimer";
import { AnimatePresence, motion } from "framer-motion";
import { useUnreadStudyGroupPosts } from "@/hooks/useUnreadStudyGroupPosts";
import { getCurrentMagisterCourses } from "@/lib/magister";
import { PageTitle } from "@/components/PageTitle";
import StudyTimeHistoryDialog from "@/components/studie/StudyTimeHistoryDialog";

interface StudyGroup {
  id: string;
  name: string;
  bio: string | null;
  owner_id: string;
  avatar_url: string | null;
  banner_url: string | null;
  is_public: boolean;
  created_at: string;
  members?: GroupMember[];
}

interface GroupMember {
  id: string;
  user_id: string;
  status: string;
  profile?: {
    username: string;
    full_name: string;
    display_name: string | null;
    avatar_url: string | null;
  };
  isStudying?: boolean;
  todayStudyTime?: number;
}

interface Profile {
  user_id: string;
  username: string;
  full_name: string;
  display_name: string | null;
}

interface StudySession {
  id: string;
  user_id: string;
  started_at: string;
  is_active: boolean;
  is_paused?: boolean | null;
  duration_minutes?: number;
}

const DEFAULT_STUDY_COURSES = [
  "Natuurkunde", "Wiskunde", "Scheikunde", "Biologie", "Economie",
  "Bedrijfseconomie", "Geschiedenis", "BSM", "Engels", "Duits",
  "Frans", "Nederlands", "Spaans", "Informatica",
  "Maatschappijwetenschappen", "Aardrijkskunde",
];

function uniqueTimerCourseNames(names: Array<string | null | undefined>): string[] {
  const unique = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase("nl-NL");
    if (!unique.has(key)) unique.set(key, name);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, "nl-NL"));
}

// Owner Member Card Component
function OwnerMemberCard({
  ownerId,
  isStudying,
  elapsedTime,
  todayMinutes,
  activeSession,
  formatTime,
  formatMinutes,
  navigateToProfile,
}: {
  ownerId: string;
  isStudying: boolean;
  elapsedTime: number;
  todayMinutes: number;
  activeSession?: StudySession;
  formatTime: (seconds: number) => string;
  formatMinutes: (minutes: number) => string;
  navigateToProfile: (username: string) => void;
}) {
  const [ownerProfile, setOwnerProfile] = useState<{
    username: string;
    full_name: string;
    display_name: string | null;
    avatar_url: string | null;
  } | null>(null);

  useEffect(() => {
    const loadOwnerProfile = async () => {
      const { data } = await supabase
        .from("profiles")
        .select("username, full_name, display_name, avatar_url")
        .eq("user_id", ownerId)
        .single();
      if (data) setOwnerProfile(data);
    };
    loadOwnerProfile();
  }, [ownerId]);

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const displayName = ownerProfile?.display_name || ownerProfile?.full_name || "Beheerder";
  const currentSessionTime = activeSession 
    ? Math.floor((Date.now() - new Date(activeSession.started_at).getTime()) / 60000)
    : 0;
  const totalTodayMinutes = todayMinutes + currentSessionTime;

  return (
    <Card 
      className="cursor-pointer hover:shadow-md transition-shadow"
      onClick={() => ownerProfile?.username && navigateToProfile(ownerProfile.username)}
    >
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          <Avatar className="w-15 h-15 bg-background" style={{ width: '3.75rem', height: '3.75rem' }}>
            {ownerProfile?.avatar_url && (
              <AvatarImage src={ownerProfile.avatar_url} className="object-cover" />
            )}
            <AvatarFallback className={`font-semibold bg-background ${isStudying ? 'text-green-700' : 'text-primary'}`}>
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <p className={`font-medium ${isStudying ? 'text-green-600' : ''}`}>
                {displayName}
              </p>
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary">Beheerder</span>
              {isStudying && (
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              )}
            </div>
            {ownerProfile?.username && (
              <p className="text-sm text-muted-foreground">@{ownerProfile.username}</p>
            )}
            {isStudying && (
              <p className="text-sm text-green-600 mt-1">
                Aan het studeren • {formatMinutes(totalTodayMinutes)} vandaag
              </p>
            )}
            {!isStudying && totalTodayMinutes > 0 && (
              <p className="text-sm text-muted-foreground mt-1">
                {formatMinutes(totalTodayMinutes)} gestudeerd vandaag
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Studie() {
  const { user } = useAuth();
  const { unreadGroupIds } = useUnreadStudyGroupPosts(user?.id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [groups, setGroups] = useState<StudyGroup[]>([]);
  const groupsRef = useRef<StudyGroup[]>([]);
  groupsRef.current = groups;
  const [loading, setLoading] = useState(true);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [studyHistoryOpen, setStudyHistoryOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupIsPublic, setNewGroupIsPublic] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<Profile[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  // Group avatar upload for creation
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);
  const [newGroupAvatarFile, setNewGroupAvatarFile] = useState<File | null>(null);
  const [newGroupAvatarPreview, setNewGroupAvatarPreview] = useState<string | null>(null);

  // Selected group for detail view
  const [selectedGroup, setSelectedGroup] = useState<StudyGroup | null>(null);
  const [activeTab, setActiveTab] = useState("members");
  const [rankingPeriod, setRankingPeriod] = useState<"dag" | "week" | "maand">("week");
  const [rankingDate, setRankingDate] = useState(new Date());
  const [rankingEntries, setRankingEntries] = useState<Array<{ userId: string; name: string; username: string; avatarUrl: string | null; seconds: number }>>([]);
  const [rankingLoading, setRankingLoading] = useState(false);
  const { verifiedGroupIds } = useVerifiedGroups();

  // Group editing
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupBio, setEditGroupBio] = useState("");
  const [editGroupIsPublic, setEditGroupIsPublic] = useState(false);
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);
  const editAvatarInputRef = useRef<HTMLInputElement>(null);
  const editBannerInputRef = useRef<HTMLInputElement>(null);
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);
  const [uploadingGroupBanner, setUploadingGroupBanner] = useState(false);

  // Invite dialog
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [inviteSearchQuery, setInviteSearchQuery] = useState("");
  const [invitePicked, setInvitePicked] = useState<PickedUser[]>([]);
  const [inviteSearchResults, setInviteSearchResults] = useState<Profile[]>([]);
  const [isInviting, setIsInviting] = useState(false);

  // Study timer state
  const [pomodoroSettingsRequest, setPomodoroSettingsRequest] = useState(0);
  const [isPomodoroRunning, setIsPomodoroRunning] = useState(false);
  const [isPomodoroSession, setIsPomodoroSession] = useState(false);
  const [isStudying, setIsStudying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [studyStartTime, setStudyStartTime] = useState<Date | null>(null);
  const [pausedElapsedTime, setPausedElapsedTime] = useState(0);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [liveStudyingUsers, setLiveStudyingUsers] = useState<Set<string>>(new Set());
  const [todayStudyTimes, setTodayStudyTimes] = useState<Map<string, number>>(new Map());
  const [myTodayStudyMinutes, setMyTodayStudyMinutes] = useState(0);
  const [subjectDialogOpen, setSubjectDialogOpen] = useState(false);
  const [currentSubjectName, setCurrentSubjectName] = useState<string | null>(null);
  const [startingSubject, setStartingSubject] = useState<string | null>(null);
  const [timerCourses, setTimerCourses] = useState<string[]>(DEFAULT_STUDY_COURSES);

  // Confetti for first visit
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    if (!user) return;

    const presenceChannel = supabase.channel("study-timer-live-presence", {
      config: { presence: { key: user.id } },
    });

    presenceChannel.on("presence", { event: "sync" }, () => {
      const presence = presenceChannel.presenceState();
      const studyingUsers = new Set<string>();

      Object.entries(presence).forEach(([userId, entries]) => {
        if ((entries as Array<{ studying?: boolean }>).some((entry) => entry.studying === true)) {
          studyingUsers.add(userId);
        }
      });

      setLiveStudyingUsers(studyingUsers);
    });

    presenceChannel.subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;

      if (isStudying && !isPaused) {
        await presenceChannel.track({ studying: true, since: new Date().toISOString() });
      } else {
        await presenceChannel.untrack();
      }
    });
    return () => {
      void presenceChannel.untrack();
      void supabase.removeChannel(presenceChannel);
    };
  }, [user, isStudying, isPaused]);

  useEffect(() => {
    if (user) {
      loadGroups();
      checkActiveSession();
      loadMyTodayStudyTime();

      const channel = supabase
        .channel('study-sessions-realtime')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'study_sessions',
          },
          () => {
            loadActiveSessions();
            loadMyTodayStudyTime();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user]);

  useEffect(() => {
    const requestedGroupId = searchParams.get("groupId");
    if (!requestedGroupId || loading) return;
    const requestedGroup = groups.find((group) => group.id === requestedGroupId);
    if (!requestedGroup || selectedGroup?.id === requestedGroupId) return;
    setSelectedGroup(requestedGroup);
    setActiveTab(searchParams.get("postId") ? "posts" : "members");
  }, [searchParams, loading, groups, selectedGroup?.id]);


  // Load the study leaderboard for the selected group and period.
  useEffect(() => {
    if (!user || !selectedGroup || activeTab !== "ranking") return;

    let cancelled = false;
    const loadRanking = async () => {
      setRankingLoading(true);

      const periodStart = rankingPeriod === "dag"
        ? startOfDay(rankingDate)
        : rankingPeriod === "week"
          ? startOfWeek(rankingDate, { weekStartsOn: 1 })
          : startOfMonth(rankingDate);
      const periodEnd = rankingPeriod === "dag"
        ? endOfDay(rankingDate)
        : rankingPeriod === "week"
          ? endOfWeek(rankingDate, { weekStartsOn: 1 })
          : endOfMonth(rankingDate);

      const participantIds = Array.from(new Set([
        selectedGroup.owner_id,
        ...(selectedGroup.members || [])
          .filter((member) => member.status === "accepted")
          .map((member) => member.user_id),
      ]));

      const [profilesResult, sessionsResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("user_id, username, full_name, display_name, avatar_url")
          .in("user_id", participantIds),
        supabase
          .from("study_sessions")
          .select("user_id, started_at, duration_minutes, is_active, is_paused, elapsed_seconds, last_resumed_at")
          .in("user_id", participantIds)
          .gte("started_at", periodStart.toISOString())
          .lte("started_at", periodEnd.toISOString()),
      ]);

      if (cancelled) return;
      if (profilesResult.error || sessionsResult.error) {
        console.error("Failed to load group ranking:", profilesResult.error || sessionsResult.error);
        setRankingEntries([]);
        setRankingLoading(false);
        return;
      }

      const totals = new Map<string, number>();
      (sessionsResult.data || []).forEach((session: any) => {
        let seconds = Math.max(0, (session.duration_minutes || 0) * 60);
        if (session.is_active) {
          const elapsed = session.elapsed_seconds || 0;
          const resumedAt = session.last_resumed_at || session.started_at;
          seconds = elapsed + (session.is_paused
            ? 0
            : Math.max(0, Math.floor((Date.now() - new Date(resumedAt).getTime()) / 1000)));
        }
        totals.set(session.user_id, (totals.get(session.user_id) || 0) + seconds);
      });

      const profiles = profilesResult.data || [];
      const entries = participantIds.map((userId) => {
        const profile = profiles.find((item) => item.user_id === userId);
        return {
          userId,
          name: profile?.display_name || profile?.full_name || profile?.username || "Onbekend",
          username: profile?.username || "",
          avatarUrl: profile?.avatar_url || null,
          seconds: totals.get(userId) || 0,
        };
      }).sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));

      setRankingEntries(entries);
      setRankingLoading(false);
    };

    loadRanking();
    const refreshInterval = setInterval(loadRanking, 30000);
    const channel = supabase
      .channel("group-ranking-" + selectedGroup.id)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_sessions",
      }, loadRanking)
      .subscribe();

    return () => {
      cancelled = true;
      clearInterval(refreshInterval);
      void supabase.removeChannel(channel);
    };
  }, [user, selectedGroup, activeTab, rankingPeriod, rankingDate]);

  // Check first visit when group is selected
  useEffect(() => {
    const checkFirstVisit = async () => {
      if (!user || !selectedGroup) return;

      // Check if this is a first visit
      const { data: existingVisit } = await supabase
        .from("group_first_visits")
        .select("id")
        .eq("user_id", user.id)
        .eq("group_id", selectedGroup.id)
        .maybeSingle();

      if (!existingVisit) {
        // This is a first visit - record it and show confetti if user was invited
        await supabase.from("group_first_visits").insert({
          user_id: user.id,
          group_id: selectedGroup.id,
        });

        // Check if user is a member (invited) - not the owner
        if (selectedGroup.owner_id !== user.id) {
          fireConfetti();
        }
      }
    };

    checkFirstVisit();
  }, [selectedGroup, user]);

  const loadMyTodayStudyTime = async () => {
    if (!user) return;
    const today = new Date();
    const dayStart = startOfDay(today).toISOString();
    const dayEnd = endOfDay(today).toISOString();

    // Only completed sessions; the running session is added live in the timer card.
    const { data: sessions } = await supabase
      .from("study_sessions")
      .select("duration_minutes, is_active, started_at")
      .eq("user_id", user.id)
      .eq("is_active", false)
      .gte("started_at", dayStart)
      .lte("started_at", dayEnd);

    let totalMinutes = 0;
    sessions?.forEach(session => {
      totalMinutes += session.duration_minutes || 0;
    });
    setMyTodayStudyMinutes(totalMinutes);
  };

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isStudying && !isPaused && studyStartTime) {
      interval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - studyStartTime.getTime()) / 1000);
        setElapsedTime(Math.max(0, elapsed));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isStudying, isPaused, studyStartTime]);

  useEffect(() => {
    if (groups.length > 0) {
      loadActiveSessions();
    }
  }, [groups]);

  const checkActiveSession = async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from("study_sessions")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("started_at", { ascending: false })
      .limit(1);

    if (error) {
      console.error("checkActiveSession error:", error);
      return;
    }
    const active = data?.[0];
    if (!active) return;

    // Auto-close stuck sessions older than 12 hours so the timer UI keeps working.
    const startedMs = new Date(active.started_at).getTime();
    const ageHours = (Date.now() - startedMs) / 36e5;
    if (ageHours > 12) {
      await supabase
        .from("study_sessions")
        .update({ is_active: false, ended_at: new Date().toISOString(), duration_minutes: 0 })
        .eq("user_id", user.id)
        .eq("is_active", true);
      return;
    }

    const banked = active.elapsed_seconds ?? 0;
    const resumedMs = new Date(active.last_resumed_at ?? active.started_at).getTime();
    const paused = active.is_paused ?? false;
    const total = paused ? banked : banked + Math.floor((Date.now() - resumedMs) / 1000);

    setIsStudying(true);
    setIsPaused(paused);
    const activeIsPomodoro = Boolean(active.is_pomodoro || active.subject_name === "Pomodoro");
    setIsPomodoroSession(activeIsPomodoro);
    setIsPomodoroRunning(activeIsPomodoro && !paused);
    setStudyStartTime(new Date(Date.now() - total * 1000));
    setCurrentSessionId(active.id);
    setCurrentSubjectName(active.subject_name ?? null);
    setPausedElapsedTime(total);
    setElapsedTime(Math.max(0, total));
  };

  const loadActiveSessions = async () => {
    if (!user) return;

    const groupMemberIds = new Set<string>();
    groupsRef.current.forEach(group => {
      groupMemberIds.add(group.owner_id);
      group.members?.forEach(member => {
        if (member.status === 'accepted') {
          groupMemberIds.add(member.user_id);
        }
      });
    });

    if (groupMemberIds.size === 0) {
      setTodayStudyTimes(new Map());
      return;
    }

    const memberIdsArray = Array.from(groupMemberIds);

    const today = new Date();
    const dayStart = startOfDay(today).toISOString();
    const dayEnd = endOfDay(today).toISOString();

    const { data: todaySessions } = await supabase
      .from("study_sessions")
      .select("user_id, duration_minutes, started_at, is_active")
      .in("user_id", memberIdsArray)
      .gte("started_at", dayStart)
      .lte("started_at", dayEnd);

    const timesMap = new Map<string, number>();
    todaySessions?.forEach(session => {
      const current = timesMap.get(session.user_id) || 0;
      const duration = session.duration_minutes || 0;
      timesMap.set(session.user_id, current + duration);
    });
    setTodayStudyTimes(timesMap);
  };

  const loadTimerCourses = async () => {
    if (!user) {
      setTimerCourses(DEFAULT_STUDY_COURSES);
      return;
    }

    try {
      const [currentMagisterCourses, subjectsResult] = await Promise.all([
        getCurrentMagisterCourses(user.id),
        supabase
          .from("subjects")
          .select("id, name, source, sort_order")
          .eq("user_id", user.id)
          .order("sort_order", { ascending: true }),
      ]);

      if (subjectsResult.error) throw subjectsResult.error;

      const subjectRows = subjectsResult.data ?? [];
      const connected = currentMagisterCourses !== null;
      const importedCourses = currentMagisterCourses ?? [];

      const managedSubjects = subjectRows
        .filter((subject) => subject.source === "manual")
        .map((subject) => subject.name);

      // For a connected Magister account, the saved, date-verified current
      // school year is the only source of imported timer options. Historical
      // Magister rows remain stored for Studiesets history but are not options.
      const nextCourses = connected
        ? uniqueTimerCourseNames([...importedCourses, ...managedSubjects])
        : uniqueTimerCourseNames([
            ...DEFAULT_STUDY_COURSES,
            ...managedSubjects,
          ]);

      setTimerCourses(nextCourses);
    } catch (error) {
      console.error("Kon de vakken voor de studietimer niet laden:", error);
      // Do not show the generic list when the app cannot determine whether
      // this account has an imported Magister schedule.
      setTimerCourses([]);
    }
  };

  useEffect(() => {
    void loadTimerCourses();
    const reloadTimerCourses = () => { void loadTimerCourses(); };
    window.addEventListener("magister-updated", reloadTimerCourses);
    window.addEventListener("subjects-updated", reloadTimerCourses);
    return () => {
      window.removeEventListener("magister-updated", reloadTimerCourses);
      window.removeEventListener("subjects-updated", reloadTimerCourses);
    };
  }, [user?.id]);

  // A timer selection is only linked to an existing Studiesets subject.
  // Starting a session must never create a new subject as a side effect.
  const findExistingSubjectId = async (name: string) => {
    if (!user) return null;
    const { data, error } = await supabase
      .from("subjects")
      .select("id")
      .eq("user_id", user.id)
      .eq("name", name)
      .maybeSingle();
    if (error) {
      console.warn("Could not link timer session to a saved subject:", error);
      return null;
    }
    return data?.id ?? null;
  };

  const startStudySession = async (courseName: string, isPomodoro = false): Promise<number | null> => {
    if (!user) return null;

    setStartingSubject(courseName);
    try {
      // Defensive: clean any lingering active session for this user before starting a new one
      await supabase
        .from("study_sessions")
        .update({ is_active: false, ended_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("is_active", true);

      const subjectId = await findExistingSubjectId(courseName);

      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from("study_sessions")
        .insert({
          user_id: user.id,
          is_active: true,
          is_paused: false,
          elapsed_seconds: 0,
          started_at: nowIso,
          last_resumed_at: nowIso,
          subject_id: subjectId,
          subject_name: courseName,
          is_pomodoro: isPomodoro,
        })
        .select()
        .single();

      if (error) throw error;

      setIsStudying(true);
      setIsPaused(false);
      setIsPomodoroSession(isPomodoro);
      setIsPomodoroRunning(isPomodoro);
      const sharedStartAt = new Date(data.started_at).getTime();
      setStudyStartTime(new Date(sharedStartAt));
      setCurrentSessionId(data.id);
      setCurrentSubjectName(courseName);
      setElapsedTime(0);
      setPausedElapsedTime(0);
      setSubjectDialogOpen(false);
      toast.success(`Studiesessie gestart: ${courseName}`);
      return sharedStartAt;
    } catch (error: any) {
      console.error("Failed to start session:", error);
      toast.error(error?.message || "Kon studiesessie niet starten");
      return null;
    } finally {
      setStartingSubject(null);
    }
  };


  const pauseStudySession = async (pausedAt: number = Date.now()) => {
    if (!isStudying || isPaused || !currentSessionId) return;

    const exactElapsedTime = studyStartTime
      ? Math.max(0, Math.floor((pausedAt - studyStartTime.getTime()) / 1000))
      : elapsedTime;
    setElapsedTime(exactElapsedTime);
    setPausedElapsedTime(exactElapsedTime);
    setIsPaused(true);

    const { error } = await supabase
      .from("study_sessions")
      .update({ is_paused: true, elapsed_seconds: exactElapsedTime })
      .eq("id", currentSessionId);

    if (error) {
      console.error("Failed to pause session:", error);
      toast.error("Kon studiesessie niet pauzeren");
      return;
    }
    toast.success("Studiesessie gepauzeerd");
  };

  const resumeStudySession = async (): Promise<number | null> => {
    if (!isPaused || !currentSessionId) return null;

    const resumedAt = new Date();
    const { error } = await supabase
      .from("study_sessions")
      .update({
        is_paused: false,
        elapsed_seconds: pausedElapsedTime,
        last_resumed_at: resumedAt.toISOString(),
      })
      .eq("id", currentSessionId);

    if (error) {
      console.error("Failed to resume session:", error);
      toast.error("Kon studiesessie niet hervatten");
      return null;
    }

    // Resume both timers from the exact same moment.
    setStudyStartTime(new Date(resumedAt.getTime() - pausedElapsedTime * 1000));
    setIsPaused(false);
    toast.success("Studiesessie hervat");
    return resumedAt.getTime();
  };

  const stopStudySession = async () => {
    if (!user || !currentSessionId) return;

    try {
      const finalElapsedTime = isStudying && !isPaused && studyStartTime
        ? Math.max(0, Math.floor((Date.now() - studyStartTime.getTime()) / 1000))
        : elapsedTime;
      const durationMinutes = Math.floor(finalElapsedTime / 60);

      await supabase
        .from("study_sessions")
        .update({
          is_active: false,
          ended_at: new Date().toISOString(),
          duration_minutes: durationMinutes,
        })
        .eq("id", currentSessionId);

      setIsStudying(false);
      setIsPaused(false);
      setIsPomodoroSession(false);
      setIsPomodoroRunning(false);
      setStudyStartTime(null);
      setCurrentSessionId(null);
      setCurrentSubjectName(null);
      setElapsedTime(0);
      setPausedElapsedTime(0);
      
      // Update today's study time immediately after stopping
      setMyTodayStudyMinutes(prev => prev + durationMinutes);
      
      toast.success(`Studiesessie beëindigd (${formatTime(finalElapsedTime)})`);
    } catch (error) {
      console.error("Failed to stop session:", error);
      toast.error("Kon studiesessie niet stoppen");
    }
  };

  const startPomodoroStudySession = async (courseName: string): Promise<{ startedAt: number; elapsedSeconds: number } | null> => {
    if (isStudying) {
      toast.error("Beëindig eerst je huidige studiesessie voordat je een nieuwe Pomodoro-sessie start.");
      return null;
    }

    const startedAt = await startStudySession(courseName, true);
    if (startedAt === null) return null;
    setIsPomodoroSession(true);
    setIsPomodoroRunning(true);
    return { startedAt, elapsedSeconds: 0 };
  };

  const resumePomodoroFocusSession = async (): Promise<{ startedAt: number; elapsedSeconds: number } | null> => {
    if (isPaused) {
      const resumedAt = await resumeStudySession();
      if (resumedAt !== null) {
        setIsPomodoroSession(true);
        setIsPomodoroRunning(true);
        return { startedAt: resumedAt, elapsedSeconds: pausedElapsedTime };
      }
      return null;
    }

    if (isStudying && currentSessionId) {
      setIsPomodoroRunning(true);
      return { startedAt: Date.now(), elapsedSeconds: elapsedTime };
    }
    return null;
  };

  const pausePomodoroStudySession = async (pausedAt: number) => {
    setIsPomodoroRunning(false);
    if (isStudying && !isPaused) await pauseStudySession(pausedAt);
  };

  const formatTime = (seconds: number) => {
    const safeSeconds = Math.max(0, seconds);
    const hours = Math.floor(safeSeconds / 3600);
    const mins = Math.floor((safeSeconds % 3600) / 60);
    const secs = safeSeconds % 60;
    
    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatMinutes = (minutes: number) => {
    const safeMinutes = Math.max(0, minutes);
    const hours = Math.floor(safeMinutes / 60);
    const mins = safeMinutes % 60;
    if (hours > 0) {
      return `${hours}u ${mins}m`;
    }
    return `${mins}m`;
  };

  const loadGroups = async () => {
    if (!user) return;
    setLoading(true);

    try {
      // Discover owned, joined and administered groups in parallel.
      const [ownedResult, memberResult, adminResult] = await Promise.all([
        supabase
          .from("study_groups")
          .select("id, name, bio, owner_id, avatar_url, banner_url, is_public, created_at")
          .eq("owner_id", user.id),
        supabase
          .from("group_members")
          .select("group_id")
          .eq("user_id", user.id)
          .eq("status", "accepted"),
        supabase
          .from("group_admins")
          .select("group_id")
          .eq("user_id", user.id),
      ]);

      if (ownedResult.error) throw ownedResult.error;
      if (memberResult.error) throw memberResult.error;
      if (adminResult.error) throw adminResult.error;

      const relatedGroupIds = Array.from(new Set([
        ...(memberResult.data || []).map((member) => member.group_id),
        ...(adminResult.data || []).map((admin) => admin.group_id),
      ]));

      let joinedGroups: StudyGroup[] = [];
      if (relatedGroupIds.length > 0) {
        const { data, error } = await supabase
          .from("study_groups")
          .select("id, name, bio, owner_id, avatar_url, banner_url, is_public, created_at")
          .in("id", relatedGroupIds);
        if (error) throw error;
        joinedGroups = (data || []).map((group) => ({
          ...group,
          is_public: group.is_public ?? false,
        }));
      }

      const allGroups = [
        ...(ownedResult.data || []).map((group) => ({
          ...group,
          is_public: group.is_public ?? false,
        })),
        ...joinedGroups,
      ];
      const uniqueGroups = Array.from(
        new Map(allGroups.map((group) => [group.id, group])).values(),
      );

      // Show the group cards immediately; participant details fill in below in bulk.
      setGroups(uniqueGroups);
      const requestedGroupId = searchParams.get("groupId");
      if (requestedGroupId) {
        const requestedGroup = uniqueGroups.find((group) => group.id === requestedGroupId);
        if (requestedGroup) {
          setSelectedGroup(requestedGroup);
          setActiveTab(searchParams.get("postId") ? "posts" : "members");
        }
      }
      setLoading(false);

      if (uniqueGroups.length === 0) {
        setTodayStudyTimes(new Map());
        return;
      }

      const groupIds = uniqueGroups.map((group) => group.id);
      const { data: members, error: membersError } = await supabase
        .from("group_members")
        .select("id, group_id, user_id, status")
        .in("group_id", groupIds);
      if (membersError) throw membersError;

      const memberRows = members || [];
      const memberUserIds = Array.from(new Set(memberRows.map((member) => member.user_id)));
      const { data: profiles, error: profilesError } = memberUserIds.length > 0
        ? await supabase
            .from("profiles")
            .select("user_id, username, full_name, display_name, avatar_url")
            .in("user_id", memberUserIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;

      const profileMap = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
      const membersByGroup = new Map<string, GroupMember[]>();
      for (const member of memberRows) {
        const groupMembers = membersByGroup.get(member.group_id) || [];
        groupMembers.push({
          id: member.id,
          user_id: member.user_id,
          status: member.status,
          profile: profileMap.get(member.user_id),
        });
        membersByGroup.set(member.group_id, groupMembers);
      }

      const enrichedGroups = uniqueGroups.map((group) => ({
        ...group,
        members: membersByGroup.get(group.id) || [],
      }));
      setGroups(enrichedGroups);
      setSelectedGroup((current) => current
        ? enrichedGroups.find((group) => group.id === current.id) || current
        : null);
    } catch (error: any) {
      console.error("Failed to load groups:", error);
      toast.error(error?.message || "Kon groepen niet laden");
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = async (query: string) => {
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("user_id, username, full_name, display_name")
        .or(`username.ilike.%${query}%,full_name.ilike.%${query}%`)
        .neq("user_id", user?.id)
        .limit(10);

      if (error) throw error;

      const filtered = (data || []).filter(
        profile => !selectedUsers.some(u => u.user_id === profile.user_id)
      );
      setSearchResults(filtered);
    } catch (error) {
      console.error("Search error:", error);
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    const debounce = setTimeout(() => {
      searchUsers(searchQuery);
    }, 300);
    return () => clearTimeout(debounce);
  }, [searchQuery]);

  // Invite search
  const searchUsersForInvite = async (query: string) => {
    if (query.length < 2 || !selectedGroup) {
      setInviteSearchResults([]);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("user_id, username, full_name, display_name")
        .or(`username.ilike.%${query}%,full_name.ilike.%${query}%`)
        .neq("user_id", user?.id)
        .limit(10);

      if (error) throw error;

      const existingMemberIds = selectedGroup.members?.map(m => m.user_id) || [];
      const filtered = (data || []).filter(
        profile => !existingMemberIds.includes(profile.user_id) && profile.user_id !== selectedGroup.owner_id
      );
      setInviteSearchResults(filtered);
    } catch (error) {
      console.error("Search error:", error);
    }
  };

  useEffect(() => {
    const debounce = setTimeout(() => {
      searchUsersForInvite(inviteSearchQuery);
    }, 300);
    return () => clearTimeout(debounce);
  }, [inviteSearchQuery]);

  const inviteUsersToGroup = async () => {
    if (!user || !selectedGroup || invitePicked.length === 0) return;
    setIsInviting(true);
    try {
      const { error } = await supabase.from("group_members").insert(invitePicked.map((u) => ({
        group_id: selectedGroup!.id,
        user_id: u.id,
        invited_by: user.id,
        status: "accepted",
        request_type: "invite",
      })));
      if (error) throw error;
      await supabase.from("notifications").insert(invitePicked.map((u) => ({
        recipient_id: u.id,
        sender_id: user.id,
        type: "group_added",
        message: `Je bent toegevoegd aan de studiegroep "${selectedGroup!.name}"`,
      })));
      rememberUsers(invitePicked);
      toast.success(`${invitePicked.length} lid/leden toegevoegd`);
      setInvitePicked([]);
      setInviteDialogOpen(false);
      loadGroups();
    } catch (error) {
      console.error("Invite error:", error);
      toast.error("Kon gebruiker niet toevoegen");
    } finally {
      setIsInviting(false);
    }
  };

  const addUser = (profile: Profile) => {
    setSelectedUsers(prev => [...prev, profile]);
    setSearchResults(prev => prev.filter(p => p.user_id !== profile.user_id));
    setSearchQuery("");
  };

  const removeUser = (userId: string) => {
    setSelectedUsers(prev => prev.filter(u => u.user_id !== userId));
  };

  const handleNewGroupAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Alleen afbeeldingen zijn toegestaan");
      return;
    }

    setNewGroupAvatarFile(file);
    setNewGroupAvatarPreview(URL.createObjectURL(file));
  };

  const createGroup = async () => {
    if (!user || !newGroupName.trim()) return;

    setIsCreating(true);
    try {
      let avatarUrl: string | null = null;

      if (newGroupAvatarFile) {
        const fileExt = newGroupAvatarFile.name.split('.').pop();
        const filePath = `${user.id}/group-avatars/${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, newGroupAvatarFile);

        if (!uploadError) {
          const { data: urlData } = supabase.storage
            .from('user-files')
            .getPublicUrl(filePath);
          avatarUrl = urlData.publicUrl;
        }
      }

      const { data: group, error: groupError } = await supabase
        .from("study_groups")
        .insert({
          name: newGroupName.trim(),
          owner_id: user.id,
          avatar_url: avatarUrl,
          is_public: newGroupIsPublic,
        })
        .select()
        .single();

      if (groupError) {
        console.error("Group creation error:", groupError);
        throw groupError;
      }

      if (!group) {
        throw new Error("No group data returned");
      }

      if (selectedUsers.length > 0) {
        rememberUsers(selectedUsers.map((p) => ({ id: p.user_id, username: p.username, name: p.display_name || p.full_name })));
        const membersToInsert = selectedUsers.map(u => ({
          group_id: group.id,
          user_id: u.user_id,
          invited_by: user.id,
          status: "accepted",
          request_type: "invite",
        }));

        const { error: membersError } = await supabase
          .from("group_members")
          .insert(membersToInsert);

        if (membersError) {
          console.error("Members insertion error:", membersError);
        }

        const notifications = selectedUsers.map(u => ({
          recipient_id: u.user_id,
          sender_id: user.id,
          type: "group_added",
          message: `Je bent toegevoegd aan de studiegroep "${newGroupName.trim()}"`,
        }));

        const { error: notifError } = await supabase.from("notifications").insert(notifications);
        if (notifError) {
          console.error("Notifications error:", notifError);
        }
      }

      toast.success("Groep aangemaakt!");
      setNewGroupName("");
      setNewGroupIsPublic(false);
      setSelectedUsers([]);
      setNewGroupAvatarFile(null);
      setNewGroupAvatarPreview(null);
      setCreateDialogOpen(false);
      loadGroups();
    } catch (error: any) {
      console.error("Failed to create group:", error);
      toast.error(`Kon groep niet aanmaken: ${error.message || 'Onbekende fout'}`);
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditGroupAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedGroup) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Alleen afbeeldingen zijn toegestaan");
      return;
    }

    setUploadingGroupAvatar(true);
    try {
      const fileExt = file.name.split('.').pop();
      const filePath = `${user!.id}/group-avatars/${selectedGroup.id}-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('user-files')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('user-files')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('study_groups')
        .update({ avatar_url: urlData.publicUrl })
        .eq('id', selectedGroup.id);

      if (updateError) throw updateError;

      toast.success("Groepsfoto bijgewerkt");
      loadGroups();
      setSelectedGroup(prev => prev ? { ...prev, avatar_url: urlData.publicUrl } : null);
    } catch (error) {
      console.error("Avatar upload error:", error);
      toast.error("Kon groepsfoto niet uploaden");
    } finally {
      setUploadingGroupAvatar(false);
    }
  };

  const handleEditGroupBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedGroup) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Alleen afbeeldingen zijn toegestaan");
      return;
    }

    setUploadingGroupBanner(true);
    try {
      const fileExt = file.name.split('.').pop();
      const filePath = `${user!.id}/group-banners/${selectedGroup.id}-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('user-files')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('user-files')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('study_groups')
        .update({ banner_url: urlData.publicUrl })
        .eq('id', selectedGroup.id);

      if (updateError) throw updateError;

      toast.success("Groepsbanner bijgewerkt");
      loadGroups();
      setSelectedGroup(prev => prev ? { ...prev, banner_url: urlData.publicUrl } : null);
    } catch (error) {
      console.error("Banner upload error:", error);
      toast.error("Kon groepsbanner niet uploaden");
    } finally {
      setUploadingGroupBanner(false);
    }
  };

  const saveGroupEdit = async () => {
    if (!selectedGroup || !editGroupName.trim()) return;

    setIsSavingGroup(true);
    try {
      const { error } = await supabase
        .from('study_groups')
        .update({ 
          name: editGroupName.trim(),
          bio: editGroupBio.trim() || null,
          is_public: editGroupIsPublic,
        })
        .eq('id', selectedGroup.id);

      if (error) throw error;

      toast.success("Groep bijgewerkt");
      setEditDialogOpen(false);
      loadGroups();
      setSelectedGroup(prev => prev ? { 
        ...prev, 
        name: editGroupName.trim(),
        bio: editGroupBio.trim() || null,
        is_public: editGroupIsPublic,
      } : null);
    } catch (error) {
      toast.error("Kon groep niet bijwerken");
    } finally {
      setIsSavingGroup(false);
    }
  };

  const deleteGroup = async () => {
    if (!selectedGroup) return;

    setIsDeletingGroup(true);
    try {
      const { error } = await supabase
        .from('study_groups')
        .delete()
        .eq('id', selectedGroup.id);

      if (error) throw error;

      toast.success("Groep verwijderd");
      setSelectedGroup(null);
      setEditDialogOpen(false);
      loadGroups();
    } catch (error) {
      toast.error("Kon groep niet verwijderen");
    } finally {
      setIsDeletingGroup(false);
    }
  };

  const navigateToProfile = (username: string) => {
    navigate(`/profiel/${username}`);
  };

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">Je moet ingelogd zijn om te studeren</p>
      </div>
    );
  }

  // Show group detail view
  if (selectedGroup) {
    const isOwner = selectedGroup.owner_id === user.id;
    const currentTab = (selectedGroup.is_public && !isOwner && activeTab === "members") ? "posts" : activeTab;
    const acceptedMembers = selectedGroup.members?.filter(m => m.status === "accepted") || [];
    const pendingMembers = selectedGroup.members?.filter(m => m.status === "pending") || [];

    return (
      <div className="w-full max-w-full min-w-0">
        {/* Group Banner */}
        <div className="relative h-48 rounded-2xl overflow-hidden bg-gradient-to-br from-primary/20 to-primary/5">
          {selectedGroup.banner_url && (
            <img
              src={selectedGroup.banner_url}
              alt="Group banner"
              className="w-full h-full object-cover"
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSelectedGroup(null)}
            className="absolute top-3 left-3 rounded-full bg-background/80 backdrop-blur-sm hover:bg-background/90"
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>
        </div>

        {/* Avatar positioned exactly halfway on banner (decreased by 10%) */}
        <div className="relative flex justify-start px-8" style={{ marginTop: '-3.9375rem', zIndex: 10 }}>
          <div className="relative inline-block">
            <Avatar className="border-4 border-background shadow-xl ring-4 ring-background bg-background" style={{ width: '7.875rem', height: '7.875rem' }}>
              {selectedGroup.avatar_url ? (
                <AvatarImage src={selectedGroup.avatar_url} className="object-cover" />
              ) : null}
              <AvatarFallback className="bg-background text-primary text-3xl">
                <Users className="w-10 h-10" />
              </AvatarFallback>
            </Avatar>
            {unreadGroupIds.has(selectedGroup.id) && (
              <span className="absolute right-1 top-1 h-3 w-3 rounded-full bg-red-500 ring-2 ring-background" />
            )}
          </div>
        </div>

        {/* Group Title and Actions */}
        <div className="flex items-start justify-between mb-4 mt-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-3xl font-bold text-foreground">{selectedGroup.name}</h1>
              {/* Only show verified badge for PUBLIC groups */}
              {selectedGroup.is_public && verifiedGroupIds.includes(selectedGroup.id) && <VerifiedBadge />}
              {!selectedGroup.is_public && <Lock className="w-5 h-5 text-muted-foreground" />}
            </div>
            <p className="text-muted-foreground">
              {acceptedMembers.length + 1} leden
            </p>
          </div>

          {isOwner && (
            <div className="flex items-center gap-2">
              <Dialog open={inviteDialogOpen} onOpenChange={setInviteDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="rounded-full gap-2">
                    <UserPlus className="w-4 h-4" />
                    Nodig leden uit
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>Leden uitnodigen</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 pt-2">
                    <UserPicker
                      selected={invitePicked}
                      onChange={setInvitePicked}
                      excludeIds={[selectedGroup?.owner_id, ...(selectedGroup?.members?.map((m: any) => m.user_id) || [])].filter(Boolean) as string[]}
                    />
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => setInviteDialogOpen(false)} className="flex-1">Annuleren</Button>
                      <Button onClick={inviteUsersToGroup} disabled={invitePicked.length === 0 || isInviting} className="flex-1">
                        <UserPlus className="w-4 h-4 mr-2" />
                        {isInviting ? "Toevoegen..." : `Toevoegen (${invitePicked.length})`}
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>

              <Dialog open={editDialogOpen} onOpenChange={(open) => {
                setEditDialogOpen(open);
                if (open) {
                  setEditGroupName(selectedGroup.name);
                  setEditGroupBio(selectedGroup.bio || "");
                  setEditGroupIsPublic(selectedGroup.is_public);
                }
              }}>
                <DialogTrigger asChild>
                  <Button variant="ghost" size="icon" className="rounded-full">
                    <Settings className="w-5 h-5" />
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>Groep bewerken</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 pt-4">
                    {/* Profile picture editing */}
                    <div className="flex justify-center">
                      <div className="relative">
                        <Avatar className="w-25 h-25 bg-background" style={{ width: '6.25rem', height: '6.25rem' }}>
                          {selectedGroup.avatar_url ? (
                            <AvatarImage src={selectedGroup.avatar_url} className="object-cover" />
                          ) : null}
                          <AvatarFallback className="bg-background text-primary">
                            <Users className="w-10 h-10" />
                          </AvatarFallback>
                        </Avatar>
                        <button
                          onClick={() => editAvatarInputRef.current?.click()}
                          disabled={uploadingGroupAvatar}
                          className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 transition-colors"
                        >
                          {uploadingGroupAvatar ? (
                            <div className="w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                          ) : (
                            <Camera className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <input
                          ref={editAvatarInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleEditGroupAvatarUpload}
                          className="hidden"
                        />
                      </div>
                    </div>

                    {/* Banner editing */}
                    <div className="space-y-2">
                      <Label>Banner afbeelding</Label>
                      <Button
                        variant="outline"
                        className="w-full gap-2"
                        onClick={() => editBannerInputRef.current?.click()}
                        disabled={uploadingGroupBanner}
                      >
                        {uploadingGroupBanner ? (
                          <div className="w-4 h-4 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                        Banner wijzigen
                      </Button>
                      <input
                        ref={editBannerInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleEditGroupBannerUpload}
                        className="hidden"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Groepsnaam</Label>
                      <Input
                        value={editGroupName}
                        onChange={(e) => setEditGroupName(e.target.value)}
                        placeholder="Groepsnaam"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Bio</Label>
                      <Textarea
                        value={editGroupBio}
                        onChange={(e) => setEditGroupBio(e.target.value)}
                        placeholder="Beschrijf de groep..."
                        rows={3}
                      />
                    </div>

                    {/* Public/Private toggle */}
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label className="flex items-center gap-2">
                          {editGroupIsPublic ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                          {editGroupIsPublic ? "Openbaar" : "Privé"}
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          {editGroupIsPublic 
                            ? "Iedereen kan deze groep vinden en lid worden" 
                            : "Alleen via uitnodiging"}
                        </p>
                      </div>
                      <Switch
                        checked={editGroupIsPublic}
                        onCheckedChange={setEditGroupIsPublic}
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button
                        onClick={saveGroupEdit}
                        disabled={!editGroupName.trim() || isSavingGroup}
                        className="flex-1"
                      >
                        {isSavingGroup ? "Opslaan..." : "Opslaan"}
                      </Button>
                    </div>

                    <div className="pt-4 border-t">
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="destructive" className="w-full gap-2">
                            <Trash2 className="w-4 h-4" />
                            Groep verwijderen
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Groep verwijderen?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Dit verwijdert de groep permanent, inclusief alle berichten en lesmateriaal. Deze actie kan niet ongedaan worden gemaakt.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Annuleren</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={deleteGroup}
                              disabled={isDeletingGroup}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              {isDeletingGroup ? "Verwijderen..." : "Verwijderen"}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          )}
        </div>

        {/* Tabs - styled like Dag/Week/Maand selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex bg-muted rounded-lg p-1 gap-0.5">
            {[
              // Only show Leden tab for private groups OR if user is admin in public groups
              ...((selectedGroup.is_public && !isOwner) ? [] : [{ value: 'members', label: 'Leden', icon: Users }]),
              { value: 'ranking', label: 'Ranglijst', icon: Trophy },
              { value: 'posts', label: 'Posts', icon: Newspaper },
            ].map((tab) => (
              <button 
                key={tab.value} 
                onClick={() => setActiveTab(tab.value)} 
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all flex items-center gap-2 ${
                  currentTab === tab.value 
                    ? 'bg-background text-foreground shadow-sm' 
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
                {tab.value === "posts" && unreadGroupIds.has(selectedGroup.id) && (
                  <span className="ml-0.5 h-2 w-2 rounded-full bg-red-500" />
                )}
              </button>
            ))}
          </div>
          
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            {/* Leave Group button for non-owners */}
            {!isOwner && (
              <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="rounded-full text-destructive hover:text-destructive">
                  Verlaat groep
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Groep verlaten?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Weet je zeker dat je "{selectedGroup.name}" wilt verlaten? Je kunt later weer lid worden.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Annuleren</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={async () => {
                      try {
                        await supabase
                          .from("group_members")
                          .delete()
                          .eq("group_id", selectedGroup.id)
                          .eq("user_id", user.id);
                        toast.success("Je hebt de groep verlaten");
                        setSelectedGroup(null);
                        loadGroups();
                      } catch (error) {
                        toast.error("Kon groep niet verlaten");
                      }
                    }}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Verlaten
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
              </AlertDialog>
            )}
            {currentTab === "ranking" && (
              <div className="flex items-center gap-0.5 rounded-lg bg-muted p-1">
                {([
                  { value: "dag", label: "Dag" },
                  { value: "week", label: "Week" },
                  { value: "maand", label: "Maand" },
                ] as const).map((period) => (
                  <button
                    key={period.value}
                    onClick={() => setRankingPeriod(period.value)}
                    className={"rounded-md px-4 py-1.5 text-sm font-medium transition-all " + (
                      rankingPeriod === period.value
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tab Contents */}

        {currentTab === 'ranking' && (
          <div className="space-y-5">
            <div className="flex justify-end">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="rounded-full h-9 w-9"
                  aria-label="Vorige periode"
                  onClick={() => setRankingDate((date) =>
                    rankingPeriod === "dag" ? subDays(date, 1)
                      : rankingPeriod === "week" ? subWeeks(date, 1)
                        : subMonths(date, 1)
                  )}
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="min-w-[150px] text-center text-sm font-medium capitalize">
                  {rankingPeriod === "dag"
                    ? format(rankingDate, "d MMMM yyyy", { locale: nl })
                    : rankingPeriod === "week"
                      ? format(startOfWeek(rankingDate, { weekStartsOn: 1 }), "d MMM", { locale: nl }) + " – " + format(endOfWeek(rankingDate, { weekStartsOn: 1 }), "d MMM yyyy", { locale: nl })
                      : format(rankingDate, "MMMM yyyy", { locale: nl })}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  className="rounded-full h-9 w-9"
                  aria-label="Volgende periode"
                  onClick={() => setRankingDate((date) =>
                    rankingPeriod === "dag" ? addDays(date, 1)
                      : rankingPeriod === "week" ? addWeeks(date, 1)
                        : addMonths(date, 1)
                  )}
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <Card className="rounded-2xl overflow-hidden">
              <CardContent className="p-0">
                {rankingLoading && rankingEntries.length === 0 ? (
                  <div className="py-12 flex justify-center">
                    <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-primary" />
                  </div>
                ) : rankingEntries.length === 0 ? (
                  <div className="py-12 text-center text-sm text-muted-foreground">
                    Nog geen studietijd in deze periode.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {rankingEntries.map((entry, index) => {
                      const maxSeconds = Math.max(rankingEntries[0]?.seconds || 0, 1);
                      const percentage = Math.max(entry.seconds > 0 ? 3 : 0, (entry.seconds / maxSeconds) * 100);
                      const hours = Math.floor(entry.seconds / 3600);
                      const minutes = Math.floor((entry.seconds % 3600) / 60);
                      const seconds = entry.seconds % 60;
                      const isCurrentUser = entry.userId === user.id;
                      return (
                        <div
                          key={entry.userId}
                          className={"flex items-center gap-3 sm:gap-4 p-4 sm:p-5 " + (isCurrentUser ? "bg-primary/5" : "")}
                        >
                          <div className={"flex items-center justify-center shrink-0 w-10 h-10 rounded-full font-semibold " + (
                            index === 0 ? "bg-primary text-primary-foreground"
                              : index === 1 ? "bg-muted-foreground/20 text-foreground"
                                : index === 2 ? "bg-secondary text-secondary-foreground"
                                  : "border border-border text-muted-foreground"
                          )}>
                            {index + 1}
                          </div>
                          <Avatar className="w-11 h-11 shrink-0">
                            {entry.avatarUrl && <AvatarImage src={entry.avatarUrl} className="object-cover" />}
                            <AvatarFallback className="bg-primary/10 text-primary font-medium">
                              {getInitials(entry.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="font-medium truncate">{entry.name}</p>
                              {isCurrentUser && <span className="text-xs text-primary font-medium">Jij</span>}
                            </div>
                            <div className="mt-2 h-2 rounded-full bg-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary transition-all"
                                style={{ width: percentage + "%" }}
                              />
                            </div>
                          </div>
                          <p className={"shrink-0 text-sm sm:text-base font-semibold tabular-nums " + (index === 0 ? "text-primary" : "text-foreground")}>
                            {hours}:{String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {currentTab === 'posts' && (
          <GroupPosts groupId={selectedGroup.id} isPublicGroup={selectedGroup.is_public} isAdmin={isOwner} />
        )}

        {currentTab === 'members' && (
          <div className="space-y-4">
            <MemberStatsGrid
              userIds={[selectedGroup.owner_id, ...acceptedMembers.filter(m => m.user_id !== selectedGroup.owner_id).map(m => m.user_id)]}
              onOpenProfile={navigateToProfile}
            />

            {pendingMembers.length > 0 && (
              <>
                <h3 className="text-lg font-medium text-muted-foreground mt-6">Uitgenodigd</h3>
                {pendingMembers.map((member) => {
                  const displayName = member.profile?.display_name || member.profile?.full_name || "Onbekend";
                  return (
                    <Card key={member.id} className="opacity-60">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-4">
                          <Avatar className="w-15 h-15 bg-background" style={{ width: '3.75rem', height: '3.75rem' }}>
                            {member.profile?.avatar_url && (
                              <AvatarImage src={member.profile.avatar_url} className="object-cover" />
                            )}
                            <AvatarFallback className="bg-background text-yellow-700 font-semibold">
                              {getInitials(displayName)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1">
                            <p className="font-medium">{displayName}</p>
                            <p className="text-sm text-yellow-600">Wacht op reactie</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </>
            )}
          </div>
        )}

      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0">
      <div className="flex items-start justify-between mb-6 flex-shrink-0">
        <PageTitle>Studie</PageTitle>

        <div className="mr-24 flex items-center gap-2">
          <div className="inline-flex h-[46px] w-[46px] flex-shrink-0 items-center justify-center rounded-full border bg-muted p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 flex-shrink-0 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
              onClick={() => setStudyHistoryOpen(true)}
              title="Studiestatistieken"
              aria-label="Studiestatistieken"
            >
              <BarChart3 className="h-4 w-4" />
            </Button>
          </div>

          <div className="inline-flex min-h-[46px] flex-shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
            <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 flex-shrink-0 gap-2 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground"
                >
                  <Plus className="h-4 w-4" />
                  Nieuwe groep
                </Button>
              </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Nieuwe studiegroep</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              {/* Group avatar selection */}
              <div className="flex justify-center">
                <div className="relative">
                  <Avatar className="w-25 h-25 bg-background" style={{ width: '6.25rem', height: '6.25rem' }}>
                    {newGroupAvatarPreview ? (
                      <AvatarImage src={newGroupAvatarPreview} className="object-cover" />
                    ) : null}
                    <AvatarFallback className="bg-background text-primary">
                      <Users className="w-10 h-10" />
                    </AvatarFallback>
                  </Avatar>
                  <button
                    onClick={() => groupAvatarInputRef.current?.click()}
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                  <input
                    ref={groupAvatarInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleNewGroupAvatarSelect}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Groepsnaam</Label>
                <Input
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Bijv. Wiskunde studiegroep"
                />
              </div>

              {/* Public/Private toggle */}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="flex items-center gap-2">
                    {newGroupIsPublic ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    {newGroupIsPublic ? "Openbaar" : "Privé"}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {newGroupIsPublic 
                      ? "Iedereen kan deze groep vinden" 
                      : "Alleen via uitnodiging"}
                  </p>
                </div>
                <Switch
                  checked={newGroupIsPublic}
                  onCheckedChange={setNewGroupIsPublic}
                />
              </div>

              <div className="space-y-2">
                <Label>Leden uitnodigen</Label>
                <UserPicker
                  selected={selectedUsers.map((p) => ({ id: p.user_id, username: p.username, name: p.display_name || p.full_name }))}
                  onChange={(us) => setSelectedUsers(us.map((u) => ({ user_id: u.id, username: u.username, full_name: u.name, display_name: u.name })))}
                />
              </div>

              <div className="flex gap-2 pt-4">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setCreateDialogOpen(false);
                    setNewGroupName("");
                    setNewGroupIsPublic(false);
                    setSelectedUsers([]);
                    setNewGroupAvatarFile(null);
                    setNewGroupAvatarPreview(null);
                  }}
                >
                  Annuleren
                </Button>
                <Button
                  className="flex-1"
                  onClick={createGroup}
                  disabled={!newGroupName.trim() || isCreating}
                >
                  {isCreating ? "Aanmaken..." : "Aanmaken"}
                </Button>
              </div>
            </div>
          </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      <StudyTimeHistoryDialog
        open={studyHistoryOpen}
        onOpenChange={setStudyHistoryOpen}
        userId={user.id}
      />

      <div className="mb-8">
      <div className={isPomodoroSession ? "hidden" : "block"}>
      {/* Study Timer Card */}
      <Card className="rounded-3xl overflow-hidden border-border">
        <CardContent className={`p-8 transition-colors duration-500 ${isStudying ? (isPaused ? 'bg-muted/60' : 'bg-primary/5') : ''}`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                  isStudying
                    ? isPaused ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'
                    : 'bg-muted text-muted-foreground'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${
                    isStudying ? (isPaused ? 'bg-orange-500 animate-pulse' : 'bg-green-500 animate-pulse') : 'bg-muted-foreground/40'
                  }`} />
                  {isStudying ? (isPaused ? 'Gepauzeerd' : 'Bezig') : 'Studietimer'}
                </span>
                {currentSubjectName && isStudying && (
                  <span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium">
                    {currentSubjectName}
                  </span>
                )}
              </div>
              <p className={`text-6xl font-bold tracking-tight tabular-nums leading-none ${isPaused ? 'text-muted-foreground' : 'text-foreground'}`}>
                {formatTime(elapsedTime)}
              </p>
              <p className="text-sm text-muted-foreground">
                {isStudying ? 'Huidige sessie' : 'Kies een vak om te starten'}
                <span className="mx-2">·</span>
                <span className="text-foreground font-medium">
                  Vandaag {formatMinutes(myTodayStudyMinutes + (isStudying ? Math.floor(elapsedTime / 60) : 0))}
                </span>
              </p>
            </div>

            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <Button
                size="lg"
                variant="outline"
                onClick={() => setPomodoroSettingsRequest((request) => request + 1)}
                className="h-12 rounded-full border-0 bg-green-600 px-5 text-white shadow-sm hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-500"
                aria-haspopup="dialog"
              >
                <Clock className="mr-2 h-4 w-4" />
                Pomodoro starten
              </Button>

              {isStudying ? (
                isPomodoroSession ? null : (
                  <div className="flex items-center gap-2">
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={isPaused ? () => void resumeStudySession() : () => void pauseStudySession()}
                      disabled={isPomodoroRunning}
                      className="h-12 rounded-xl px-5"
                    >
                      {isPaused ? (
                        <Play className="mr-2 h-4 w-4" />
                      ) : (
                        <Pause className="mr-2 h-4 w-4" />
                      )}
                      {isPaused ? "Hervatten" : "Pauzeren"}
                    </Button>
                    <Button
                      size="lg"
                      onClick={stopStudySession}
                      disabled={isPomodoroRunning}
                      className="h-12 rounded-xl bg-destructive px-5 hover:bg-destructive/90"
                    >
                      <Square className="mr-2 h-4 w-4" />
                      Stoppen
                    </Button>
                  </div>
                )
              ) : (
                <Dialog open={subjectDialogOpen} onOpenChange={setSubjectDialogOpen}>
                  <DialogTrigger asChild>
                    <Button size="lg" disabled={isPomodoroRunning} className="h-12 rounded-full bg-green-600 px-5 text-white shadow-sm hover:bg-green-700 dark:bg-green-600 dark:hover:bg-green-500">
                      <Play className="mr-2 h-4 w-4" />
                      Timer starten
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-lg">
                    <DialogHeader>
                      <DialogTitle>Welk vak ga je studeren?</DialogTitle>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      {timerCourses.length === 0 ? (
                        <p className="col-span-2 text-sm text-muted-foreground">
                          Geen vakken beschikbaar. Synchroniseer Magister of voeg een vak toe bij Studiesets.
                        </p>
                      ) : timerCourses.map((course) => (
                        <Button
                          key={course}
                          variant="outline"
                          disabled={startingSubject !== null}
                          onClick={() => startStudySession(course)}
                          className="justify-start rounded-full h-11"
                        >
                          {startingSubject === course ? "Starten..." : course}
                        </Button>
                      ))}
                    </div>
                  </DialogContent>
                </Dialog>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
      </div>
      <div className={isPomodoroSession ? "block" : "hidden"}>
        <PomodoroTimer
          onFocusStart={resumePomodoroFocusSession}
          onFocusPause={pausePomodoroStudySession}
          onStartSession={startPomodoroStudySession}
          onEndSession={stopStudySession}
          courses={timerCourses}
          settingsRequest={pomodoroSettingsRequest}
          onSettingsRequestHandled={() => setPomodoroSettingsRequest(0)}
          studyElapsedSeconds={elapsedTime}
        />
      </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      ) : groups.filter(g => !g.is_public).length === 0 ? (
        <div className="text-center py-12">
          <Users className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
          <p className="text-muted-foreground mb-4">Nog geen privé studiegroepen</p>
          <p className="text-sm text-muted-foreground mb-4">
            Publieke communities vind je op de Ontdekken pagina
          </p>
          <Button onClick={() => setCreateDialogOpen(true)} className="rounded-full gap-2">
            <Plus className="w-4 h-4" />
            Maak je eerste groep
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Only show PRIVATE groups in Studie - public groups are in Ontdekken */}
          {groups.filter(g => !g.is_public).map((group) => (
            <Card 
              key={group.id} 
              className="rounded-3xl hover:shadow-md transition-shadow cursor-pointer"
              onClick={() => setSelectedGroup(group)}
            >
              <CardContent className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0">
                      <Avatar className="w-12.5 h-12.5 bg-background" style={{ width: '3.125rem', height: '3.125rem' }}>
                        {group.avatar_url ? (
                          <AvatarImage src={group.avatar_url} className="object-cover" />
                        ) : null}
                        <AvatarFallback className="bg-background text-primary">
                          <Users className="w-6 h-6" />
                        </AvatarFallback>
                      </Avatar>
                      {unreadGroupIds.has(group.id) && (
                        <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-red-500 ring-2 ring-background" />
                      )}
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground flex items-center gap-1">
                        {group.name}
                        <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {(group.members?.filter(m => m.status === "accepted").length || 0) + 1} leden
                      </p>
                    </div>
                  </div>
                  {group.owner_id === user.id && (
                    <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full">
                      Beheerder
                    </span>
                  )}
                </div>

                {group.members && group.members.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground font-medium">Leden</p>
                    <div className="flex flex-wrap gap-1">
                      {group.members.slice(0, 5).map((member) => {
                        const memberIsStudying = liveStudyingUsers.has(member.user_id);
                        return (
                          <span
                            key={member.id}
                            className={`text-xs px-2 py-1 rounded-full flex items-center gap-1 ${
                              member.status === "pending"
                                ? "bg-yellow-100 text-yellow-800"
                                : memberIsStudying
                                ? "bg-green-100 text-green-800"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {memberIsStudying && (
                              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            )}
                            {member.profile?.display_name || member.profile?.full_name || "Onbekend"}
                            {member.status === "pending" && " (wachtend)"}
                          </span>
                        );
                      })}
                      {group.members.length > 5 && (
                        <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground">
                          +{group.members.length - 5} meer
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
