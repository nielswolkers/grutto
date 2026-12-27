import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LinkifiedText } from "@/components/LinkifiedText";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useVerifiedUsers } from "@/hooks/useVerifiedStatus";
import { UserGroupAffiliations } from "@/components/studie/UserGroupAffiliations";
import { ChevronLeft, User, Calendar, FileText, GraduationCap } from "lucide-react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { toast } from "sonner";

interface UserProfileData {
  user_id: string;
  username: string;
  full_name: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  banner_url: string | null;
  created_at: string | null;
  is_private: boolean;
  show_education_info: boolean;
  school_name: string | null;
  education_profile: string | null;
}

interface Publication {
  id: string;
  content: string | null;
  image_url: string | null;
  file_url: string | null;
  file_name: string | null;
  created_at: string;
}

export default function UserProfile() {
  const { username } = useParams<{ username: string }>();
  const [searchParams] = useSearchParams();
  const profileUserId = searchParams.get("user_id");
  const navigate = useNavigate();
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [privacySettingsAvailable, setPrivacySettingsAvailable] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [canViewPublications, setCanViewPublications] = useState(false);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const { verifiedUserIds } = useVerifiedUsers();

  useEffect(() => {
    if (username || profileUserId) {
      setLoading(true);
      setProfile(null);
      setProfileLoadError(null);
      setPrivacySettingsAvailable(true);
      loadProfile();
    }
  }, [username, user, profileUserId]);

  const loadProfile = async () => {
    try {
      // First load only the same basic columns used by search results. This
      // keeps the profile discoverable even if a newer optional privacy/profile
      // column has not yet been added to the connected Supabase database.
      const basicColumns = "user_id, username, full_name, display_name, avatar_url";
      let basicResult = profileUserId
        ? await supabase.from("profiles").select(basicColumns).eq("user_id", profileUserId).maybeSingle()
        : await supabase.from("profiles").select(basicColumns).ilike("username", username || "").maybeSingle();

      // Old links may not include a user_id. Also fall back to username if a
      // stale search result supplied an ID that no longer resolves.
      if (!basicResult.data && username && profileUserId) {
        basicResult = await supabase
          .from("profiles")
          .select(basicColumns)
          .ilike("username", username)
          .maybeSingle();
      }

      if (basicResult.error) throw basicResult.error;
      const basicProfile = basicResult.data;
      if (!basicProfile) {
        setProfile(null);
        setPublications([]);
        return;
      }

      // Load optional profile details and privacy in separate requests. An
      // unavailable optional field must not turn a real account into
      // "Gebruiker niet gevonden".
      const [detailsResult, privacyResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("bio, banner_url, created_at, show_education_info")
          .eq("user_id", basicProfile.user_id)
          .maybeSingle(),
        supabase
          .from("profiles")
          .select("is_private")
          .eq("user_id", basicProfile.user_id)
          .maybeSingle(),
      ]);

      const hasPrivacySettings =
        !privacyResult.error && typeof privacyResult.data?.is_private === "boolean";
      if (detailsResult.error) {
        console.warn("Could not load optional profile details:", detailsResult.error);
      }
      if (!hasPrivacySettings) {
        console.error("Could not load profile privacy setting:", privacyResult.error);
      }

      const showEducationInfo = detailsResult.data?.show_education_info === true;
      let educationInfo: { school_name: string | null; education_profile: string | null } | null = null;
      // The owner can still see their own school details after hiding them
      // from everyone else. Other viewers only request them when enabled.
      if (showEducationInfo || user?.id === basicProfile.user_id) {
        const { data: education, error: educationError } = await (supabase as any)
          .from("profile_education")
          .select("school_name, education_profile")
          .eq("user_id", basicProfile.user_id)
          .maybeSingle();
        if (educationError) {
          console.warn("Could not load Magister profile education:", educationError);
        } else {
          educationInfo = education;
        }
      }

      const data: UserProfileData = {
        ...basicProfile,
        bio: detailsResult.data?.bio ?? null,
        banner_url: detailsResult.data?.banner_url ?? null,
        created_at: detailsResult.data?.created_at ?? null,
        show_education_info: showEducationInfo,
        school_name: educationInfo?.school_name ?? null,
        education_profile: educationInfo?.education_profile ?? null,
        // Fail closed: never assume an account is public when its privacy
        // setting cannot be read.
        is_private: privacyResult.data?.is_private ?? true,
      };
      setPrivacySettingsAvailable(hasPrivacySettings);
      setProfile(data);

      if (data) {
        const { data: followCounts, error: followCountsError } = await supabase.rpc(
          "get_follow_counts",
          { p_user_id: data.user_id },
        );
        if (followCountsError) throw followCountsError;

        setFollowerCount(Number(followCounts?.[0]?.follower_count || 0));
        setFollowingCount(Number(followCounts?.[0]?.following_count || 0));

        let mayViewPublications = !data.is_private || user?.id === data.user_id;

        if (user && user.id !== data.user_id) {
          const [followResult, reciprocalResult, requestResult] = await Promise.all([
            supabase.from("follows").select("id").eq("follower_id", user.id).eq("following_id", data.user_id).maybeSingle(),
            supabase.from("follows").select("id").eq("follower_id", data.user_id).eq("following_id", user.id).maybeSingle(),
            supabase.from("follow_requests").select("id, status").eq("requester_id", user.id).eq("target_id", data.user_id).maybeSingle(),
          ]);

          setIsFollowing(!!followResult.data);
          setHasPendingRequest(requestResult.data?.status === "pending");
          mayViewPublications = !data.is_private || (!!followResult.data && !!reciprocalResult.data);
        } else {
          setIsFollowing(false);
          setHasPendingRequest(false);
        }

        setCanViewPublications(mayViewPublications);
        if (mayViewPublications) {
          const { data: pubs } = await supabase
            .from("publications")
            .select("*")
            .eq("user_id", data.user_id)
            .order("created_at", { ascending: false });
          setPublications(pubs || []);
        } else {
          setPublications([]);
        }
      }
    } catch (error) {
      console.error("Failed to load profile:", error);
      setProfileLoadError(error instanceof Error ? error.message : "Onbekende fout bij het laden van het profiel");
    } finally {
      setLoading(false);
    }
  };

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const handleFollow = async () => {
    if (!user || !profile || hasPendingRequest) return;
    if (!privacySettingsAvailable) {
      toast.error("Volgen is tijdelijk niet beschikbaar: Grutto kan de privacyinstellingen van dit account niet laden. Controleer de Supabase-migratie voor privéaccounts.");
      return;
    }

    setFollowLoading(true);
    try {
      if (isFollowing) {
        const { error } = await supabase
          .from("follows")
          .delete()
          .eq("follower_id", user.id)
          .eq("following_id", profile.user_id);
        if (error) throw error;

        setIsFollowing(false);
        setFollowerCount(prev => Math.max(0, prev - 1));
        if (profile.is_private) {
          setCanViewPublications(false);
          setPublications([]);
        }
        toast.success("Niet meer volgend");
      } else if (profile.is_private) {
        const { error: deleteError } = await supabase
          .from("follow_requests")
          .delete()
          .eq("requester_id", user.id)
          .eq("target_id", profile.user_id);
        if (deleteError) throw deleteError;

        const { error: requestError } = await supabase
          .from("follow_requests")
          .insert({ requester_id: user.id, target_id: profile.user_id, status: "pending" });
        if (requestError) throw requestError;

        const { error: notificationError } = await supabase.from("notifications").insert({
          recipient_id: profile.user_id,
          sender_id: user.id,
          type: "follow_request",
          message: "heeft je een volgverzoek gestuurd",
        });
        if (notificationError) throw notificationError;

        setHasPendingRequest(true);
        toast.success("Volgverzoek verstuurd");
      } else {
        const { error } = await supabase.from("follows").insert({
          follower_id: user.id,
          following_id: profile.user_id,
        });
        if (error) throw error;

        setIsFollowing(true);
        setFollowerCount(prev => prev + 1);
        toast.success("Je volgt nu deze gebruiker");

        await supabase.from("notifications").insert({
          recipient_id: profile.user_id,
          sender_id: user.id,
          type: "new_follower",
          message: "volgt je nu",
        });
      }
    } catch (error) {
      console.error("Follow error:", error);
      toast.error(error instanceof Error ? error.message : "Er ging iets mis bij het volgen van deze gebruiker");
    } finally {
      setFollowLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return format(date, "d MMM yyyy", { locale: nl });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="w-full text-center py-12">
        <User className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">{profileLoadError ? "Profiel kon niet worden geladen" : "Gebruiker niet gevonden"}</h2>
        <p className="text-muted-foreground mb-4">{profileLoadError || `@${username} bestaat niet of is niet beschikbaar.`}</p>
        <Button variant="outline" onClick={() => navigate(-1)} className="rounded-full">
          Terug
        </Button>
      </div>
    );
  }

  const displayName = profile.display_name || profile.full_name;
  const isOwnProfile = user?.id === profile.user_id;

  return (
    <div className="w-full relative">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => navigate(-1)}
        className="rounded-full mb-4"
      >
        <ChevronLeft className="w-5 h-5" />
      </Button>

      {/* Banner */}
      <div className="relative h-48 rounded-2xl overflow-hidden bg-gradient-to-br from-primary/20 to-primary/5">
        {profile.banner_url && (
          <img
            src={profile.banner_url}
            alt="Banner"
            className="w-full h-full object-cover"
          />
        )}
        
        {/* Group Affiliations - positioned in bottom right of banner with padding */}
        <div className="absolute bottom-3 right-3 z-10">
          <UserGroupAffiliations userId={profile.user_id} />
        </div>
      </div>
      
      {/* Avatar - positioned exactly halfway on banner (same as study groups) */}
      <div className="relative flex justify-start px-8" style={{ marginTop: '-3.9375rem', zIndex: 10 }}>
        <Avatar className="border-4 border-background shadow-xl ring-4 ring-background bg-background" style={{ width: '7.875rem', height: '7.875rem' }}>
          {profile.avatar_url ? (
            <AvatarImage src={profile.avatar_url} alt={displayName} className="object-cover" />
          ) : null}
          <AvatarFallback className="text-3xl bg-background text-primary">
            {getInitials(displayName)}
          </AvatarFallback>
        </Avatar>
      </div>

      {/* Profile Info - same vertical spacing as community pages */}
      <div className="px-2 mt-4">
        {/* Header with name and button on the same row */}
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-2xl font-bold inline-flex items-center">
              {displayName}
              {verifiedUserIds.includes(profile.user_id) && <VerifiedBadge />}
            </h1>
            <p className="text-muted-foreground">@{profile.username}</p>
            {(profile.show_education_info || isOwnProfile) && (profile.school_name || profile.education_profile) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <GraduationCap className="h-4 w-4 shrink-0" />
                {profile.school_name && <span>{profile.school_name}</span>}
                {profile.school_name && profile.education_profile && <span aria-hidden="true">·</span>}
                {profile.education_profile && <span>Vakkenpakket {profile.education_profile}</span>}
                {isOwnProfile && !profile.show_education_info && (
                  <span className="text-xs">· Alleen zichtbaar voor jou</span>
                )}
              </div>
            )}
          </div>
          
          {/* Follow/Edit button - positioned on same row as title */}
          {isOwnProfile ? (
            <Button
              variant="outline"
              onClick={() => navigate("/account")}
              className="rounded-full"
            >
              Bewerken
            </Button>
          ) : (
            <Button
              onClick={handleFollow}
              disabled={followLoading || hasPendingRequest || !privacySettingsAvailable}
              className={`rounded-full ${!isFollowing && !hasPendingRequest ? 'bg-foreground text-background hover:bg-foreground/90' : ''}`}
              variant={isFollowing || hasPendingRequest ? "secondary" : "default"}
            >
              {followLoading ? (
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : hasPendingRequest ? (
                "Volgverzoek verstuurd"
              ) : isFollowing ? (
                "Volgend"
              ) : (
                "Volgen"
              )}
            </Button>
          )}
        </div>

        {!privacySettingsAvailable && !isOwnProfile && (
          <p className="mb-3 text-sm text-muted-foreground">
            Volgen is tijdelijk niet beschikbaar omdat de privacyinstellingen van dit account niet geladen kunnen worden.
          </p>
        )}

        {/* Follow stats */}
        <div className="flex items-center gap-4 mb-4 mt-4">
          <div className="flex items-center gap-1">
            <span className="font-semibold">{followerCount}</span>
            <span className="text-muted-foreground text-sm">volgers</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="font-semibold">{followingCount}</span>
            <span className="text-muted-foreground text-sm">volgend</span>
          </div>
        </div>

        {profile.bio && (
          <p className="text-foreground mb-6 whitespace-pre-wrap">
            <LinkifiedText text={profile.bio} />
          </p>
        )}

        {profile.is_private && user?.id !== profile.user_id && !canViewPublications && (
          <p className="mb-6 text-sm text-muted-foreground">
            Dit account is privé. Publicaties zijn zichtbaar zodra jullie elkaar volgen.
          </p>
        )}

        {profile.created_at && (
          <div className="flex items-center gap-4 text-sm text-muted-foreground mb-8">
            <div className="flex items-center gap-1">
              <Calendar className="w-4 h-4" />
              <span>
                Lid sinds {format(new Date(profile.created_at), "MMMM yyyy", { locale: nl })}
              </span>
            </div>
          </div>
        )}

        {/* Recent Publications - horizontally stacked */}
        {publications.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold mb-4">Recente publicaties</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {publications.slice(0, 3).map((pub) => (
                <Card key={pub.id} className="overflow-hidden">
                  <CardContent className="p-4">
                    {/* Channel indicator - Ontdekken posts */}
                    <div className="flex items-center gap-2 mb-2 pb-2 border-b">
                      <Avatar className="w-5 h-5 bg-primary/10">
                        <AvatarFallback className="text-[10px] text-primary">O</AvatarFallback>
                      </Avatar>
                      <span className="text-xs text-muted-foreground">Ontdekken</span>
                    </div>
                    
                    {pub.content && (
                      <p className="text-sm text-foreground line-clamp-3">
                        {pub.content.length > 100 ? `${pub.content.substring(0, 100)}...` : pub.content}
                      </p>
                    )}
                    {pub.image_url && !pub.content && (
                      <img
                        src={pub.image_url}
                        alt="Publication"
                        className="rounded-lg h-20 w-full object-cover"
                      />
                    )}
                    {pub.file_url && pub.file_name && !pub.content && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <FileText className="w-4 h-4" />
                        <span className="truncate">{pub.file_name}</span>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground mt-2">
                      {formatDate(pub.created_at)}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
