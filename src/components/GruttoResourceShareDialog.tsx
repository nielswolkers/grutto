import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { UserPicker, type PickedUser, rememberUsers } from "@/components/UserPicker";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Share2, UserRound, UsersRound } from "lucide-react";
import { toast } from "sonner";

type ResourceType = "youtube_video" | "scholar_thread";
type GroupOption = { id: string; name: string; owner_id: string; is_public: boolean | null };

interface Props {
  open: boolean;
  onClose: () => void;
  resourceType: ResourceType;
  title: string;
  payload: Record<string, unknown>;
  resourceId?: string | null;
}

export default function GruttoResourceShareDialog({
  open, onClose, resourceType, title, payload, resourceId,
}: Props) {
  const { user } = useAuth();
  const [target, setTarget] = useState<"user" | "group">("user");
  const [selectedUsers, setSelectedUsers] = useState<PickedUser[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [groupId, setGroupId] = useState("");
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) {
      setTarget("user");
      setSelectedUsers([]);
      setGroupId("");
    }
  }, [open]);

  useEffect(() => {
    if (!open || target !== "group" || !user) return;
    let active = true;
    const loadGroups = async () => {
      setLoadingGroups(true);
      try {
        const [owned, memberships, admins] = await Promise.all([
          supabase.from("study_groups").select("id,name,owner_id,is_public").eq("owner_id", user.id),
          supabase.from("group_members").select("group_id").eq("user_id", user.id).eq("status", "accepted"),
          supabase.from("group_admins").select("group_id").eq("user_id", user.id),
        ]);
        if (owned.error) throw owned.error;
        if (memberships.error) throw memberships.error;
        if (admins.error) throw admins.error;
        const ids = [...new Set([
          ...(owned.data || []).map((row) => row.id),
          ...(memberships.data || []).map((row) => row.group_id),
          ...(admins.data || []).map((row) => row.group_id),
        ])];
        const result = ids.length
          ? await supabase.from("study_groups").select("id,name,owner_id,is_public").in("id", ids)
          : { data: [], error: null };
        if (result.error) throw result.error;
        // The ids above are already restricted to groups the user owns,
        // accepted memberships, or admin assignments. Public/private status
        // does not change a member's ability to share into their own group.
        const available = (result.data || [])
          .sort((a, b) => a.name.localeCompare(b.name, "nl"));
        if (!active) return;
        setGroups(available);
        setGroupId((current) => available.some((group) => group.id === current)
          ? current : available.length === 1 ? available[0].id : "");
      } catch (error) {
        console.error("Could not load Grutto share groups:", error);
        toast.error("Je studiegroepen konden niet worden geladen.");
      } finally {
        if (active) setLoadingGroups(false);
      }
    };
    void loadGroups();
    return () => { active = false; };
  }, [open, target, user?.id]);

  const share = async () => {
    if (!user || sharing) return;
    if (target === "user" && selectedUsers.length === 0) return;
    if (target === "group" && !groupId) return;
    setSharing(true);
    try {
      const kind = resourceType === "youtube_video" ? "een YouTube-video" : "een Grutto AI-gesprek";
      let recipients: string[] = [];
      let shareRows: any[];

      if (target === "user") {
        recipients = [...new Set(selectedUsers.map((selected) => selected.id))];
        shareRows = recipients.map((recipientId) => ({
          resource_type: resourceType,
          resource_id: resourceId || null,
          owner_id: user.id,
          recipient_id: recipientId,
          group_id: null,
          title: title.slice(0, 180),
          payload,
        }));
      } else {
        const [group, members, admins] = await Promise.all([
          supabase.from("study_groups").select("owner_id").eq("id", groupId).single(),
          supabase.from("group_members").select("user_id").eq("group_id", groupId).eq("status", "accepted"),
          supabase.from("group_admins").select("user_id").eq("group_id", groupId),
        ]);
        if (group.error) throw group.error;
        if (members.error) throw members.error;
        if (admins.error) throw admins.error;
        recipients = [...new Set([
          group.data.owner_id,
          ...(members.data || []).map((member) => member.user_id),
          ...(admins.data || []).map((admin) => admin.user_id),
        ])].filter((id) => id !== user.id);
        shareRows = [{
          resource_type: resourceType,
          resource_id: resourceId || null,
          owner_id: user.id,
          recipient_id: null,
          group_id: groupId,
          title: title.slice(0, 180),
          payload,
        }];
      }

      const { data: savedRows, error } = await (supabase as any)
        .from("grutto_resource_shares")
        .insert(shareRows)
        .select("id,recipient_id");
      if (error) throw error;

      // A group share must also become a normal timeline post. The shared
      // resource remains in grutto_resource_shares; the post links to its
      // in-app viewer so group members can open the complete shared item.
      if (target === "group" && savedRows?.[0]?.id) {
        const shareId = savedRows[0].id;
        const video = (payload as any)?.video || (payload as any)?.youtube_video || {};
        const rawChannelUrl = typeof video?.channel_url === "string" ? video.channel_url : "";
        // Prefer the exact slug generated by the learning-library router.
        // Deriving it from YouTube URLs is unreliable for legacy /user/ URLs.
        let channelSlug = typeof video?.channel_slug === "string" ? video.channel_slug : "";
        if (!channelSlug && rawChannelUrl) {
          try {
            const channelPath = new URL(rawChannelUrl).pathname.split("/").filter(Boolean).pop() || "";
            channelSlug = channelPath
              .replace(/^@/, "")
              .toLowerCase()
              .normalize("NFD")
              .replace(/[\\u0300-\\u036f]/g, "")
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "");
          } catch {
            channelSlug = "";
          }
        }
        // Videos use the exact same /video/:videoId/:channelSlug route as
        // opening a video from Lesmateriaal. Non-video AI shares retain their
        // existing in-app shared-resource page.
        const shareUrl = video?.video_id && channelSlug
          ? `${window.location.origin}/video/${encodeURIComponent(video.video_id)}/${channelSlug}`
          : `${window.location.origin}/delen/${shareId}`;
        const messagePreview = Array.isArray((payload as any)?.messages)
          ? (payload as any).messages
              .filter((message: any) => message?.role === "assistant" && typeof message?.content === "string")
              .map((message: any) => message.content.trim())
              .filter(Boolean)
              .join("\n\n")
              .slice(0, 900)
          : "";
        const description = resourceType === "youtube_video"
          ? "heeft een YouTube-video gedeeld"
          : "heeft een gesprek met Grutto AI gedeeld";
        const postContent = [
          `📤 ${description}: “${title.slice(0, 180)}”`,
          video?.channel_name ? `Kanaal: ${video.channel_name}` : "",
          messagePreview ? messagePreview : "",
          shareUrl,
        ].filter(Boolean).join("\n\n");

        const { error: postError } = await supabase.from("group_messages").insert({
          group_id: groupId,
          sender_id: user.id,
          content: postContent,
        });
        if (postError) {
          // Avoid leaving a share that looks successful but is missing from
          // the group's Posts timeline.
          await (supabase as any).from("grutto_resource_shares").delete().eq("id", shareId);
          throw postError;
        }
      }

      if (recipients.length) {
        const notificationRows = target === "user"
          ? (savedRows || []).map((saved: any) => ({
              recipient_id: saved.recipient_id,
              sender_id: user.id,
              type: "grutto_resource_share",
              resource_share_id: saved.id,
              message: "heeft " + kind + " \"" + title + "\" met je gedeeld. [grutto_share:" + saved.id + "]",
            }))
          : recipients.map((recipientId) => ({
              recipient_id: recipientId,
              sender_id: user.id,
              type: "grutto_resource_share",
              resource_share_id: savedRows?.[0]?.id,
              message: "heeft " + kind + " \"" + title + "\" met je gedeeld. [grutto_share:" + savedRows?.[0]?.id + "]",
            }));
        const { error: notificationError } = await (supabase as any).from("notifications").insert(notificationRows);
        if (notificationError) throw notificationError;
      }

      if (target === "user") rememberUsers(selectedUsers);
      toast.success(target === "user" ? "Binnen Grutto gedeeld met je vriend." : "Binnen Grutto gedeeld met de studiegroep.");
      onClose();
    } catch (error: any) {
      console.error("Grutto resource sharing failed:", error);
      toast.error(error?.message || "Delen binnen Grutto is mislukt.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="z-[81] sm:max-w-md" overlayClassName="z-[80]">
        <DialogHeader>
          <DialogTitle>Binnen Grutto delen</DialogTitle>
          <DialogDescription className="line-clamp-2">{title}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          <button type="button" onClick={() => setTarget("user")} className={"inline-flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition " + (target === "user" ? "bg-background shadow-sm" : "text-muted-foreground")}>
            <UserRound className="h-4 w-4" /> Vriend
          </button>
          <button type="button" onClick={() => setTarget("group")} className={"inline-flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition " + (target === "group" ? "bg-background shadow-sm" : "text-muted-foreground")}>
            <UsersRound className="h-4 w-4" /> Studiegroep
          </button>
        </div>
        {target === "user" ? (
          <UserPicker selected={selectedUsers} onChange={setSelectedUsers} />
        ) : loadingGroups ? (
          <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : groups.length === 0 ? (
          <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">Je hebt nog geen studiegroep waarin je kunt delen.</p>
        ) : (
          <div className="space-y-2">
            <label className="text-sm font-medium">Kies een studiegroep</label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger><SelectValue placeholder="Selecteer studiegroep" /></SelectTrigger>
              <SelectContent className="z-[82]">{groups.map((group) => <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="flex gap-2 pt-2">
          <Button type="button" variant="outline" className="flex-1 rounded-full" onClick={onClose}>Annuleren</Button>
          <Button type="button" className="flex-1 rounded-full" disabled={sharing || (target === "user" ? selectedUsers.length === 0 : !groupId)} onClick={() => void share()}>
            {sharing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Share2 className="mr-2 h-4 w-4" />}
            {sharing ? "Delen…" : "Delen"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
