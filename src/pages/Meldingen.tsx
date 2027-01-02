import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FileIcon, Undo2, Trash2, Bell, Calendar, Users, Check, X, BookOpen, ChevronRight, MessageCircle } from "lucide-react";
import { notificationDestination, youtubeVideoDestination } from "@/lib/notificationLinks";
import YouTubeLogo from "@/components/YouTubeLogo";
import { toast } from "sonner";
import { formatRelativeDate } from "@/lib/dateUtils";
import { useAuth } from "@/hooks/useAuth";
import { format, parseISO } from "date-fns";
import { nl } from "date-fns/locale";
import GradeSharePreview from "@/components/GradeSharePreview";
import { parseGradeShareMessage, stripGradeShareMetadata } from "@/lib/gradeShare";
import { PageTitle } from "@/components/PageTitle";

interface Notification {
  id: string;
  message: string;
  type: string;
  read_status: boolean;
  created_at: string;
  sender_id: string;
  file_id: string | null;
  profiles?: { username: string; display_name: string | null; full_name: string };
  files?: { id: string; filename: string; file_size: number; deleted_at: string | null };
  group_id?: string | null;
  group_message_id?: string | null;
  resource_share_id?: string | null;
  sharedVideoDestination?: string | null;
  groupPost?: {
    id: string;
    group_id: string;
    group_name: string;
    content: string | null;
    image_url: string | null;
    video_url: string | null;
    file_name: string | null;
    study_set?: { title: string; emoji: string | null };
  };
}

interface FollowRequest {
  id: string;
  requester_id: string;
  created_at: string;
  requester?: {
    username: string;
    display_name: string | null;
    full_name: string;
    avatar_url: string | null;
  };
}

interface EventInvitation {
  id: string;
  event_id: string;
  inviter_id: string;
  status: string;
  event?: {
    id: string;
    title: string;
    start_time: string;
    end_time: string;
    color: string;
    description: string | null;
    location: string | null;
    all_day: boolean;
  };
  inviter?: {
    full_name: string;
    display_name: string | null;
  };
}

interface GroupInvitation {
  id: string;
  group_id: string;
  status: string;
  invited_by: string;
  request_type?: string | null;
  group?: {
    id: string;
    name: string;
    avatar_url: string | null;
  };
  inviter?: {
    full_name: string;
    display_name: string | null;
    username?: string;
  };
}

interface GroupJoinRequest {
  id: string;
  group_id: string;
  user_id: string;
  status: string;
  request_type: string | null;
  group?: {
    id: string;
    name: string;
  };
  requester?: {
    full_name: string;
    display_name: string | null;
    username: string;
    avatar_url: string | null;
  };
}

interface AdminRequest {
  id: string;
  group_id: string;
  requester_id: string;
  status: string;
  group?: { id: string; name: string };
  requester?: { full_name: string; display_name: string | null; username: string };
}

const getGroupPostReference = (notification: { group_id?: string | null; group_message_id?: string | null; message: string }) => ({
  groupId: notification.group_id || notification.message.match(/\[group_id:([0-9a-f-]{36})\]/i)?.[1] || null,
  postId: notification.group_message_id || notification.message.match(/\[post_id:([0-9a-f-]{36})\]/i)?.[1] || null,
});

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
};

const Meldingen = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);
  const [respondingFollowRequest, setRespondingFollowRequest] = useState<string | null>(null);
  const [eventInvitations, setEventInvitations] = useState<EventInvitation[]>([]);
  const [groupInvitations, setGroupInvitations] = useState<GroupInvitation[]>([]);
  const [groupJoinRequests, setGroupJoinRequests] = useState<GroupJoinRequest[]>([]);
  const [adminRequests, setAdminRequests] = useState<AdminRequest[]>([]);
  const [groupInvitationError, setGroupInvitationError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    void loadNotifications();
    void loadFollowRequests();
    void loadEventInvitations();
    void loadGroupInvitations();
    void loadGroupJoinRequests();
    void loadAdminRequests();
    void markAllAsReadOnOpen();

    const channel = supabase
      .channel("notifications-page-" + user.id)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: "recipient_id=eq." + user.id,
      }, (payload) => {
        void loadNotifications();
        if (payload.new && (payload.new as { type?: string }).type === "group_invite") {
          void loadGroupInvitations();
        }
      })
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [user]);

  const loadAdminRequests = async () => {
    if (!user) return;
    try {
      const { data } = await supabase
        .from("group_admin_requests")
        .select("id, group_id, requester_id, status")
        .eq("target_admin_id", user.id)
        .eq("status", "pending");

      if (!data || data.length === 0) { setAdminRequests([]); return; }

      const groupIds = data.map(r => r.group_id);
      const requesterIds = data.map(r => r.requester_id);
      const { data: groups } = await supabase.from("study_groups").select("id, name").in("id", groupIds);
      const { data: profiles } = await supabase.from("profiles").select("user_id, full_name, display_name, username").in("user_id", requesterIds);

      setAdminRequests(data.map(req => ({
        ...req,
        group: groups?.find(g => g.id === req.group_id),
        requester: profiles?.find(p => p.user_id === req.requester_id)
      })));
    } catch (error) { console.error("Load admin requests error:", error); }
  };

  const respondToAdminRequest = async (request: AdminRequest, accept: boolean) => {
    if (!user) return;
    try {
      await supabase.from("group_admin_requests").update({ status: accept ? "accepted" : "declined", responded_at: new Date().toISOString() }).eq("id", request.id);
      if (accept) {
        await supabase.from("group_admins").insert({ group_id: request.group_id, user_id: request.requester_id });
        await supabase.from("notifications").insert({ recipient_id: request.requester_id, sender_id: user.id, type: "admin_accepted", message: `Je bent nu beheerder van "${request.group?.name}"` });
      } else {
        await supabase.from("notifications").insert({ recipient_id: request.requester_id, sender_id: user.id, type: "admin_declined", message: `Je verzoek om beheerder te worden van "${request.group?.name}" is afgewezen` });
      }
      toast.success(accept ? "Beheerder toegevoegd" : "Verzoek afgewezen");
      loadAdminRequests();
    } catch (error) { toast.error("Kon niet reageren"); }
  };

  const markAllAsReadOnOpen = async () => {
    if (!user) return;
    
    await supabase
      .from('notifications')
      .update({ read_status: true })
      .eq('recipient_id', user.id)
      .eq('read_status', false);
  };

  const loadEventInvitations = async () => {
    if (!user) return;

    try {
      const { data: invitations } = await supabase
        .from("event_invitations")
        .select("id, event_id, inviter_id, status")
        .eq("invitee_id", user.id)
        .eq("status", "pending");

      if (!invitations || invitations.length === 0) {
        setEventInvitations([]);
        return;
      }

      // Load event details
      const eventIds = invitations.map(i => i.event_id);
      const { data: events } = await supabase
        .from("calendar_events")
        .select("id, title, start_time, end_time, color, description, location, all_day, user_id")
        .in("id", eventIds);

      // Load inviter profiles
      const inviterIds = invitations.map(i => i.inviter_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, full_name, display_name")
        .in("user_id", inviterIds);

      const enrichedInvitations = invitations.map(inv => ({
        ...inv,
        event: events?.find(e => e.id === inv.event_id),
        inviter: profiles?.find(p => p.user_id === inv.inviter_id)
      }));

      setEventInvitations(enrichedInvitations);
    } catch (error) {
      console.error("Failed to load event invitations:", error);
    }
  };

  const loadGroupInvitations = async () => {
    if (!user) return;

    try {
      // A single authenticated RPC joins pending invites with group and inviter
      // details, even before the invitee is an accepted group member.
      const { data, error } = await supabase.rpc("get_my_pending_study_group_invites");
      if (error) throw error;

      const invitations: GroupInvitation[] = (data || []).map((row) => ({
        id: row.invitation_id,
        group_id: row.group_id,
        status: "pending",
        invited_by: row.invited_by,
        request_type: row.request_type,
        group: {
          id: row.group_id,
          name: row.group_name,
          avatar_url: row.group_avatar_url,
        },
        inviter: {
          full_name: row.inviter_full_name || "",
          display_name: row.inviter_display_name,
          username: row.inviter_username || undefined,
        },
      }));

      setGroupInvitations(invitations);
      setGroupInvitationError(null);
    } catch (error) {
      console.error("Failed to load group invitations:", error);
      setGroupInvitationError("Studiegroepuitnodigingen konden niet worden geladen. Probeer het opnieuw.");
    }
  };

  const loadGroupJoinRequests = async () => {
    if (!user) return;

    try {
      // Get groups where I am the owner
      const { data: myGroups } = await supabase
        .from("study_groups")
        .select("id, name")
        .eq("owner_id", user.id);

      if (!myGroups || myGroups.length === 0) {
        setGroupJoinRequests([]);
        return;
      }

      const myGroupIds = myGroups.map(g => g.id);

      // Get pending join requests for my groups
      const { data: requests } = await supabase
        .from("group_members")
        .select("id, group_id, user_id, status, request_type")
        .in("group_id", myGroupIds)
        .eq("status", "pending")
        .eq("request_type", "request");

      if (!requests || requests.length === 0) {
        setGroupJoinRequests([]);
        return;
      }

      // Load requester profiles
      const requesterIds = requests.map(r => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, full_name, display_name, username, avatar_url")
        .in("user_id", requesterIds);

      const enrichedRequests = requests.map(req => ({
        ...req,
        group: myGroups.find(g => g.id === req.group_id),
        requester: profiles?.find(p => p.user_id === req.user_id)
      }));

      setGroupJoinRequests(enrichedRequests);
    } catch (error) {
      console.error("Failed to load group join requests:", error);
    }
  };

  const respondToJoinRequest = async (request: GroupJoinRequest, accept: boolean) => {
    if (!user) return;

    try {
      if (accept) {
        // Accept - update status to accepted
        await supabase
          .from("group_members")
          .update({ 
            status: "accepted",
            responded_at: new Date().toISOString()
          })
          .eq("id", request.id);

        // Notify the requester
        await supabase.from("notifications").insert({
          recipient_id: request.user_id,
          sender_id: user.id,
          type: "group_request_accepted",
          message: `Je verzoek om lid te worden van "${request.group?.name}" is geaccepteerd!`,
        });

        toast.success("Verzoek geaccepteerd");
      } else {
        // Decline - delete the request
        await supabase
          .from("group_members")
          .delete()
          .eq("id", request.id);

        // Notify the requester
        await supabase.from("notifications").insert({
          recipient_id: request.user_id,
          sender_id: user.id,
          type: "group_request_declined",
          message: `Je verzoek om lid te worden van "${request.group?.name}" is afgewezen.`,
        });

        toast.success("Verzoek afgewezen");
      }

      loadGroupJoinRequests();
    } catch (error) {
      console.error("Error responding to join request:", error);
      toast.error("Kon niet reageren op verzoek");
    }
  };

  const loadNotifications = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      await supabase
        .from("notifications")
        .delete()
        .eq("recipient_id", user.id)
        .lt("created_at", thirtyDaysAgo.toISOString());

      const { data: notifData, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("recipient_id", user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;

      const rows = notifData || [];
      const senderIds = [...new Set(rows.map((notification) => notification.sender_id))];
      const fileIds = [...new Set(rows.map((notification) => notification.file_id).filter((id): id is string => !!id))];
      const resourceShareIds = [...new Set(rows
        .filter((notification) => notification.type === "grutto_resource_share")
        .map((notification) => (notification as any).resource_share_id
          || notification.message.match(/\\[grutto_share:([0-9a-f-]{36})\\]/i)?.[1])
        .filter((id): id is string => !!id))];
      const groupPostRefs = rows
        .filter((notification) => notification.type === "group_post")
        .map((notification) => getGroupPostReference(notification));
      const groupPostIds = [...new Set(groupPostRefs
        .map((reference) => reference.postId)
        .filter((id): id is string => !!id))];

      const [profilesResult, filesResult, groupPostsResult, resourceSharesResult] = await Promise.all([
        senderIds.length > 0
          ? supabase.from("profiles").select("user_id, username, display_name, full_name").in("user_id", senderIds)
          : Promise.resolve({ data: [], error: null }),
        fileIds.length > 0
          ? supabase.from("files").select("id, filename, file_size, deleted_at").in("id", fileIds)
          : Promise.resolve({ data: [], error: null }),
        groupPostIds.length > 0
          ? supabase
              .from("group_messages")
              .select("id, group_id, content, image_url, video_url, file_name, study_set_id")
              .in("id", groupPostIds)
          : Promise.resolve({ data: [], error: null }),
        resourceShareIds.length > 0
          ? (supabase as any).from("grutto_resource_shares").select("id, resource_type, payload").in("id", resourceShareIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (profilesResult.error) throw profilesResult.error;
      if (filesResult.error) throw filesResult.error;
      if (groupPostsResult.error) {
        console.warn("Kon groepspost-previews niet laden:", groupPostsResult.error);
      }

      const postRows = groupPostsResult.data || [];
      const groupIds = [...new Set([
        ...rows.map((notification) => getGroupPostReference(notification).groupId).filter((id): id is string => !!id),
        ...postRows.map((post) => post.group_id),
      ])];
      const sharedSetIds = [...new Set(postRows
        .map((post) => post.study_set_id)
        .filter((id): id is string => !!id))];

      const [groupsResult, sharedSetsResult] = await Promise.all([
        groupIds.length > 0
          ? supabase.from("study_groups").select("id, name").in("id", groupIds)
          : Promise.resolve({ data: [], error: null }),
        sharedSetIds.length > 0
          ? supabase.from("study_sets").select("id, title, emoji").in("id", sharedSetIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (resourceSharesResult.error) {
        console.warn("Gedeelde videogegevens voor meldingen konden niet worden geladen:", resourceSharesResult.error);
      }
      const profileMap = new Map((profilesResult.data || []).map((profile) => [profile.user_id, profile]));
      const fileMap = new Map((filesResult.data || []).map((file) => [file.id, file]));
      const resourceShareMap = new Map((resourceSharesResult.data || []).map((share: any) => [share.id, share]));
      const groupMap = new Map((groupsResult.data || []).map((group) => [group.id, group]));
      const sharedSetMap = new Map((sharedSetsResult.data || []).map((set) => [set.id, set]));
      const postMap = new Map(postRows.map((post) => [post.id, {
        id: post.id,
        group_id: post.group_id,
        group_name: groupMap.get(post.group_id)?.name || "Studiegroep",
        content: post.content,
        image_url: post.image_url,
        video_url: post.video_url,
        file_name: post.file_name,
        study_set: post.study_set_id ? sharedSetMap.get(post.study_set_id) : undefined,
      }]));

      const enrichedNotifications = rows.map((notification) => {
        const postReference = getGroupPostReference(notification);
        const groupPost = postReference.postId
          ? postMap.get(postReference.postId) || (postReference.groupId ? {
              id: postReference.postId,
              group_id: postReference.groupId,
              group_name: groupMap.get(postReference.groupId)?.name || "Studiegroep",
              content: null,
              image_url: null,
              video_url: null,
              file_name: null,
              study_set: undefined,
            } : undefined)
          : undefined;
        const sharedResourceId = (notification as any).resource_share_id
          || notification.message.match(/\\[grutto_share:([0-9a-f-]{36})\\]/i)?.[1]
          || null;
        const sharedResource = sharedResourceId ? resourceShareMap.get(sharedResourceId) as any : null;
        const sharedVideo = sharedResource?.resource_type === "youtube_video"
          ? sharedResource.payload?.video || sharedResource.payload?.youtube_video || {}
          : null;
        return {
          ...notification,
          profiles: profileMap.get(notification.sender_id),
          files: notification.file_id ? fileMap.get(notification.file_id) : undefined,
          groupPost,
          sharedVideoDestination: sharedVideo ? youtubeVideoDestination(sharedVideo) : null,
        };
      });

      setNotifications(enrichedNotifications as Notification[]);
    } catch (error) {
      console.error("Kon meldingen niet laden:", error);
      toast.error("Kon meldingen niet laden");
    } finally {
      setLoading(false);
    }
  };

  const loadFollowRequests = async () => {
    if (!user) return;
    try {
      const { data: requests, error } = await supabase
        .from("follow_requests")
        .select("id, requester_id, created_at")
        .eq("target_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;

      if (!requests || requests.length === 0) {
        setFollowRequests([]);
        return;
      }

      const requesterIds = requests.map(request => request.requester_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, username, display_name, full_name, avatar_url")
        .in("user_id", requesterIds);

      setFollowRequests(requests.map(request => ({
        ...request,
        requester: profiles?.find(profile => profile.user_id === request.requester_id),
      })));
    } catch (error) {
      console.error("Load follow requests error:", error);
    }
  };

  const respondToFollowRequest = async (request: FollowRequest, accept: boolean) => {
    if (!user) return;
    setRespondingFollowRequest(request.id);
    try {
      const { error } = await (supabase as any).rpc("respond_to_follow_request", {
        p_request_id: request.id,
        p_accept: accept,
      });
      if (error) throw error;

      setFollowRequests(previous => previous.filter(item => item.id !== request.id));
      toast.success(accept ? "Volgverzoek geaccepteerd. Jullie volgen elkaar nu." : "Volgverzoek geweigerd");
      loadNotifications();
    } catch (error) {
      console.error("Respond to follow request error:", error);
      toast.error("Kon niet reageren op het volgverzoek");
    } finally {
      setRespondingFollowRequest(null);
    }
  };

  const respondToEventInvitation = async (invitation: EventInvitation, accept: boolean) => {
    if (!user) return;

    try {
      // Update the invitation status
      await supabase
        .from("event_invitations")
        .update({ 
          status: accept ? "accepted" : "declined",
          responded_at: new Date().toISOString()
        })
        .eq("id", invitation.id);

      // If accepted, copy the event to BOTH the invitee's calendar
      if (accept && invitation.event) {
        // Insert the event into the invitee's (current user's) calendar
        const { error: insertError } = await supabase.from("calendar_events").insert({
          user_id: user.id,
          title: invitation.event.title,
          start_time: invitation.event.start_time,
          end_time: invitation.event.end_time,
          all_day: invitation.event.all_day,
          color: invitation.event.color,
          event_type: 'meeting',
          description: invitation.event.description,
          location: invitation.event.location,
        });

        if (insertError) {
          console.error("Failed to insert event for invitee:", insertError);
        }
      }

      // Send notification to the original inviter about the response
      const { data: responderProfile } = await supabase
        .from("profiles")
        .select("full_name, display_name")
        .eq("user_id", user.id)
        .single();

      const responderName = responderProfile?.display_name || responderProfile?.full_name || "Iemand";
      const statusMessage = accept ? "geaccepteerd" : "afgewezen";

      await supabase.from("notifications").insert({
        recipient_id: invitation.inviter_id,
        sender_id: user.id,
        type: 'meeting_response',
        message: `${responderName} heeft je uitnodiging voor "${invitation.event?.title}" ${statusMessage}.`,
      });

      toast.success(accept ? "Uitnodiging geaccepteerd - afspraak toegevoegd aan je agenda" : "Uitnodiging afgewezen");
      loadEventInvitations();
    } catch (error) {
      console.error("Error responding to invitation:", error);
      toast.error("Kon niet reageren op uitnodiging");
    }
  };

  const respondToGroupInvitation = async (invitation: GroupInvitation, accept: boolean) => {
    if (!user) return;

    try {
      // The database function verifies ownership and updates the invitation
      // atomically, independently of client-side table update policies.
      const { data, error } = await supabase.rpc("respond_to_study_group_invite", {
        p_invitation_id: invitation.id,
        p_accept: accept,
      });
      if (error) throw error;

      const response = Array.isArray(data) ? data[0] : data;
      if (!response) {
        throw new Error("De uitnodiging is niet meer beschikbaar.");
      }

      toast.success(accept ? "Uitnodiging geaccepteerd" : "Uitnodiging afgewezen");
      await loadGroupInvitations();

      if (accept) {
        window.dispatchEvent(new Event("study-group-invitation-accepted"));
      }
    } catch (error) {
      console.error("Error responding to group invitation:", error);
      toast.error(error instanceof Error ? error.message : "Kon niet reageren op uitnodiging");
    }
  };

  const dismissEventInvitation = async (invitationId: string) => {
    try {
      await supabase.from("event_invitations").delete().eq("id", invitationId);
      loadEventInvitations();
      toast.success("Melding verwijderd");
    } catch (error) {
      toast.error("Kon melding niet verwijderen");
    }
  };

  const markAsRead = async (notificationId: string) => {
    await supabase.from('notifications').delete().eq('id', notificationId);
    setNotifications(prev => prev.filter(n => n.id !== notificationId));
    toast.success("Melding verwijderd");
  };

  const markAllAsRead = async () => {
    if (notifications.length === 0) return;
    await supabase.from('notifications').delete().eq('recipient_id', user?.id);
    setNotifications([]);
    toast.success("Alle meldingen verwijderd");
  };

  const handleRecoverFile = async (notification: Notification) => {
    if (!notification.file_id) return;
    try {
      await supabase.from('files').update({ deleted_at: null, deleted_by: null }).eq('id', notification.file_id);
      await supabase.from('notifications').delete().eq('id', notification.id);
      toast.success('Bestand hersteld');
      loadNotifications();
    } catch (error) {
      toast.error('Kon bestand niet herstellen');
    }
  };

  const handlePermanentDelete = async (notification: Notification) => {
    if (!notification.file_id) return;
    try {
      const { data: file } = await supabase.from('files').select('storage_url').eq('id', notification.file_id).maybeSingle();
      if (file) await supabase.storage.from('user-files').remove([file.storage_url]);
      await supabase.from('files').delete().eq('id', notification.file_id);
      await supabase.from('notifications').delete().eq('id', notification.id);
      toast.success('Bestand permanent verwijderd');
      loadNotifications();
    } catch (error) {
      toast.error('Kon bestand niet verwijderen');
    }
  };

  const handleFileClick = (notification: Notification) => {
    if (notification.file_id && notification.files && !notification.files.deleted_at) {
      navigate(`/materialen/preview/${notification.file_id}`);
    }
  };

  if (!user) return null;

  const hasAnyContent = notifications.length > 0 || followRequests.length > 0 || eventInvitations.length > 0 || groupInvitations.length > 0 || groupJoinRequests.length > 0 || adminRequests.length > 0 || !!groupInvitationError;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-6 flex-shrink-0">
        <PageTitle>Meldingen</PageTitle>
        {notifications.length > 0 && (
          <Button 
            size="sm" 
            variant="secondary" 
            onClick={markAllAsRead}
            className="mr-20 rounded-full px-4 h-9 bg-muted hover:bg-muted/80"
          >
            Wis alles
          </Button>
        )}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      )}

      {!loading && !hasAnyContent && (
        <div className="text-center py-12">
          <Bell className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
          <p className="text-muted-foreground">Geen meldingen</p>
        </div>
      )}

      {!loading && (
        <div className="space-y-4">
          {groupInvitationError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <p className="text-destructive">{groupInvitationError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 rounded-full"
                onClick={() => void loadGroupInvitations()}
              >
                Opnieuw proberen
              </Button>
            </div>
          )}

          {/* Event Invitations */}
          {eventInvitations.map((invitation) => (
            <div key={invitation.id} className="rounded-2xl border bg-card border-border p-5">
              <div className="flex items-start justify-between gap-4 mb-3">
                <p className="text-[15px] flex-1">
                  <span className="font-semibold">
                    {invitation.inviter?.display_name || invitation.inviter?.full_name}
                  </span>
                  {' '}heeft u uitgenodigd voor een agenda activiteit.
                </p>
                <Button 
                  size="sm" 
                  variant="secondary" 
                  className="rounded-full px-4 h-8 text-xs bg-muted hover:bg-muted/80 shrink-0"
                  onClick={() => dismissEventInvitation(invitation.id)}
                >
                  Wis
                </Button>
              </div>

              {invitation.event && (
                <div className="bg-secondary/50 rounded-xl p-4 mb-3">
                  <div className="flex items-center gap-3">
                    <Calendar className="w-5 h-5 text-muted-foreground shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm">
                        {invitation.event.title === 'Nieuwe Afspraak' || !invitation.event.title.trim()
                          ? `Nieuwe Afspraak (${invitation.inviter?.display_name || invitation.inviter?.full_name})`
                          : invitation.event.title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format(parseISO(invitation.event.start_time), "d MMMM HH:mm", { locale: nl })}
                        {" - "}
                        {format(parseISO(invitation.event.end_time), "HH:mm", { locale: nl })}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-2 mb-3">
                <Button 
                  size="sm" 
                  variant="outline" 
                  className="rounded-full h-9"
                  onClick={() => respondToEventInvitation(invitation, true)}
                >
                  <Check className="w-4 h-4 mr-2" />
                  Bevestig
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  className="rounded-full h-9 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => respondToEventInvitation(invitation, false)}
                >
                  <X className="w-4 h-4 mr-2" />
                  Weiger
                </Button>
              </div>
            </div>
          ))}

          {/* Group Invitations */}
          {groupInvitations.map((invitation) => {
            const inviterName = invitation.inviter?.display_name
              || invitation.inviter?.full_name
              || invitation.inviter?.username
              || "Iemand";
            return (
              <div key={invitation.id} className="rounded-2xl border bg-card border-border p-5">
                <p className="text-[15px] mb-3">
                  {invitation.inviter?.username ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/profiel/${invitation.inviter!.username}`)}
                      className="font-semibold hover:underline"
                    >
                      {inviterName}
                    </button>
                  ) : (
                    <span className="font-semibold">{inviterName}</span>
                  )}
                  {" "}heeft je uitgenodigd voor dit studiegroepje.
                </p>

                <div className="w-full rounded-xl bg-secondary/50 p-4 mb-4">
                  <div className="flex items-center gap-3">
                    {invitation.group?.avatar_url ? (
                      <img
                        src={invitation.group.avatar_url}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Users className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{invitation.group?.name || "Studiegroepje"}</p>
                      <p className="text-xs text-muted-foreground">Studiegroepje · Uitnodiging</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="rounded-full h-9"
                    onClick={() => respondToGroupInvitation(invitation, true)}
                  >
                    <Check className="w-4 h-4 mr-2" />
                    Accepteren
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full h-9 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10"
                    onClick={() => respondToGroupInvitation(invitation, false)}
                  >
                    <X className="w-4 h-4 mr-2" />
                    Weigeren
                  </Button>
                </div>
              </div>
            );
          })}

          {/* Group Join Requests (for group owners) */}
          {groupJoinRequests.map((request) => (
            <div key={request.id} className="rounded-2xl border bg-card border-border p-5">
              <div className="flex items-start justify-between gap-4 mb-3">
                <p className="text-[15px] flex-1">
                  <span className="font-semibold">
                    {request.requester?.display_name || request.requester?.full_name}
                  </span>
                  {' '}wil lid worden van "{request.group?.name}".
                </p>
              </div>

              <div className="bg-secondary/50 rounded-xl p-4 mb-3">
                <div className="flex items-center gap-3">
                  <Users className="w-5 h-5 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm">{request.requester?.display_name || request.requester?.full_name}</p>
                    <p className="text-xs text-muted-foreground">@{request.requester?.username}</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-2 mb-3">
                <Button 
                  size="sm" 
                  variant="outline" 
                  className="rounded-full h-9"
                  onClick={() => respondToJoinRequest(request, true)}
                >
                  <Check className="w-4 h-4 mr-2" />
                  Bevestig
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  className="rounded-full h-9 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => respondToJoinRequest(request, false)}
                >
                  <X className="w-4 h-4 mr-2" />
                  Weiger
                </Button>
              </div>
            </div>
          ))}

          {/* Follow Requests */}
          {followRequests.map((request) => {
            const requesterName = request.requester?.display_name || request.requester?.full_name || request.requester?.username || "Onbekende gebruiker";
            const busy = respondingFollowRequest === request.id;
            return (
              <div key={request.id} className="rounded-2xl border border-border bg-card p-5">
                <p className="text-[15px]">
                  <button
                    type="button"
                    onClick={() => request.requester?.username && navigate(`/profiel/${request.requester.username}`)}
                    className="font-semibold hover:underline"
                  >
                    {requesterName}
                  </button>
                  {" "}heeft je een volgverzoek gestuurd.
                </p>
                <div className="mt-4 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => respondToFollowRequest(request, true)}
                    disabled={busy}
                    className="rounded-full"
                  >
                    {busy ? "Bezig..." : "Accepteer"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => respondToFollowRequest(request, false)}
                    disabled={busy}
                    className="rounded-full"
                  >
                    Weiger
                  </Button>
                </div>
              </div>
            );
          })}

          {/* Regular Notifications */}
          {notifications.filter((notification) => !['follow_request', 'group_invite'].includes(notification.type)).map((notification) => {
            const isDeleteNotification = notification.type === 'file_deleted' || notification.type === 'folder_deleted';
            const isShareNotification = ['file_share', 'file_shared', 'studyset_share', 'grade_share', 'grutto_resource_share'].includes(notification.type);
            const senderFullName =
              notification.profiles?.full_name?.trim() ||
              notification.profiles?.display_name?.trim() ||
              notification.profiles?.username ||
              'Onbekende afzender';
            const shareMessage = stripGradeShareMetadata(notification.message?.trim());
            const sharedGrade = notification.type === "grade_share" ? parseGradeShareMessage(notification.message) : null;
            const canOpenFile = notification.file_id && notification.files && !notification.files.deleted_at;
            const sharedResourceId = notification.type === "grutto_resource_share"
              ? notification.message.match(/\[grutto_share:([0-9a-f-]{36})\]/i)?.[1] || null
              : null;
            const sharedResourceIsVideo = notification.message.includes("YouTube-video");
            const studySetDestination = notification.type === 'studyset_share'
              ? notificationDestination(notification)
              : null;
            const groupPostDestination = notification.type === "group_post"
              ? notificationDestination(notification)
              : null;
            const isStudySetCopy = notification.type === "studyset_share"
              && notification.message.includes("/studieset-kopie/");
            const studySetTitle = shareMessage?.match(/studieset "([\s\S]*?)" met je gedeeld/i)?.[1]
              || "Gedeelde studieset";

            return (
              <div 
                key={notification.id} 
                className="rounded-2xl border bg-card border-border p-5"
              >
                <div className="flex items-start justify-between gap-4 mb-3">
                  <p className="text-[15px] flex-1">
                    {isShareNotification ? (
                      <>
                        <span className="font-semibold">{senderFullName}</span>
                        {' '}
                        {notification.type === 'studyset_share'
                          ? (isStudySetCopy
                              ? 'heeft een kopie van een studieset met je gedeeld.'
                              : 'heeft een Live-studieset met je gedeeld.')
                          : notification.type === "grutto_resource_share"
                            ? (sharedResourceIsVideo ? "heeft een YouTube-video met je gedeeld." : "heeft een Grutto AI-gesprek met je gedeeld.")
                            : shareMessage?.match(/^heeft\b/i)
                              ? shareMessage
                              : notification.type === 'file_shared'
                                ? 'heeft een bestand met je gedeeld.'
                                : shareMessage}
                      </>
                    ) : notification.type === "group_post" ? (
                      <>
                        <span className="font-semibold">{senderFullName}</span>
                        {" "}{notification.message
                          .replace(/\s*\[group_id:[^\]]+\]/gi, "")
                          .replace(/\s*\[post_id:[^\]]+\]/gi, "")
                          .trim()}
                      </>
                    ) : (
                      notification.message
                    )}
                  </p>
                  <Button 
                    size="sm" 
                    variant="secondary" 
                    className="rounded-full px-4 h-8 text-xs bg-muted hover:bg-muted/80 shrink-0" 
                    onClick={() => markAsRead(notification.id)}
                  >
                    Wis
                  </Button>
                </div>

                {sharedGrade && <GradeSharePreview grade={sharedGrade} tone="notification" className="mb-3" />}

                {sharedResourceId && (
                  <button
                    type="button"
                    onClick={() => navigate(
                      sharedResourceIsVideo
                        ? notification.sharedVideoDestination || `/delen/${sharedResourceId}`
                        : `/delen/${sharedResourceId}`
                    )}
                    className="mb-3 flex w-full items-center gap-3 rounded-xl border bg-secondary/40 p-3 text-left transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={sharedResourceIsVideo ? "Open gedeelde YouTube-video" : "Open gedeeld Grutto AI-gesprek"}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      {sharedResourceIsVideo ? <YouTubeLogo className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{notification.message.replace(/\s*\[grutto_share:[0-9a-f-]{36}\]/i, "").replace(/^heeft\s+/i, "").replace(/\s+met je gedeeld\.?$/i, "")}</span>
                      <span className="block text-xs text-muted-foreground">Open binnen Grutto</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                  </button>
                )}

                {notification.groupPost && groupPostDestination && (
                  <button
                    type="button"
                    onClick={() => navigate(groupPostDestination)}
                    className="mb-3 w-full rounded-xl border bg-secondary/40 p-3 text-left transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Open post in ${notification.groupPost.group_name}`}
                  >
                    <div className="flex items-start gap-3">
                      {notification.groupPost.image_url ? (
                        <img
                          src={notification.groupPost.image_url}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <MessageCircle className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-primary">
                          {notification.groupPost.group_name}
                        </p>
                        {notification.groupPost.content && (
                          <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-foreground">
                            {notification.groupPost.content}
                          </p>
                        )}
                        {notification.groupPost.study_set && (
                          <p className="mt-1 truncate text-sm font-medium">
                            {notification.groupPost.study_set.emoji || "📚"} {notification.groupPost.study_set.title}
                          </p>
                        )}
                        {notification.groupPost.video_url && (
                          <p className="mt-1 text-xs text-muted-foreground">Video toegevoegd</p>
                        )}
                        {notification.groupPost.file_name && (
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            Bestand: {notification.groupPost.file_name}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" />
                    </div>
                    <p className="mt-2 text-xs font-medium text-muted-foreground">
                      Bekijk bericht in studiegroep
                    </p>
                  </button>
                )}

                {studySetDestination && (
                  <button
                    type="button"
                    onClick={() => navigate(studySetDestination)}
                    className="w-full text-left bg-secondary/50 rounded-xl p-4 mb-3 hover:bg-secondary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Open ${isStudySetCopy ? "kopie" : "Live-studieset"} ${studySetTitle}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">{studySetTitle}</p>
                        <p className="text-xs text-muted-foreground">{isStudySetCopy ? "Kopie · Openen in Grutto" : "Live-studieset · Openen in Grutto"}</p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" />
                    </div>
                  </button>
                )}

                {notification.files && (
                  <div 
                    className={`bg-secondary/50 rounded-xl p-4 mb-3 ${canOpenFile ? 'cursor-pointer hover:bg-secondary/70 transition-colors' : ''}`}
                    onClick={() => canOpenFile && handleFileClick(notification)}
                  >
                    <div className="flex items-center gap-3">
                      <FileIcon className="w-5 h-5 text-muted-foreground shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">
                          {notification.files?.filename}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatFileSize(notification.files?.file_size || 0)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {isDeleteNotification && notification.file_id && (
                  <div className="flex gap-2 mb-3">
                    <Button 
                      size="sm" 
                      variant="outline" 
                      className="rounded-full h-9"
                      onClick={() => handleRecoverFile(notification)}
                    >
                      <Undo2 className="w-4 h-4 mr-2" />
                      Zet terug
                    </Button>
                    <Button 
                      size="sm" 
                      variant="outline" 
                      className="rounded-full h-9 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10"
                      onClick={() => handlePermanentDelete(notification)}
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Verwijder permanent
                    </Button>
                  </div>
                )}

                <p className="text-xs text-muted-foreground text-right">
                  {formatRelativeDate(notification.created_at)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Meldingen;
