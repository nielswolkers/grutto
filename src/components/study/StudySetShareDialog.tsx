import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, Info, Link as LinkIcon, Share2, UserRound, UsersRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { UserPicker, PickedUser, rememberUsers } from "@/components/UserPicker";
import { studySetShareUrl } from "@/lib/studySets";
import { ensureStudyGroupPostNotifications } from "@/lib/studyGroupNotifications";

type ShareMode = "live" | "copy";
type ShareTarget = "user" | "group";

interface GroupOption {
  id: string;
  name: string;
  owner_id: string;
  is_public: boolean | null;
}

interface Props {
  setId: string;
  setTitle: string;
  open: boolean;
  onClose: () => void;
}

export default function StudySetShareDialog({ setId, setTitle, open, onClose }: Props) {
  const { user } = useAuth();
  const [target, setTarget] = useState<ShareTarget>("user");
  const [selected, setSelected] = useState<PickedUser[]>([]);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareMode, setShareMode] = useState<ShareMode>("live");
  const [allowEditing, setAllowEditing] = useState(true);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [loadingGroups, setLoadingGroups] = useState(false);
  const shareUrl = studySetShareUrl(setId);

  useEffect(() => {
    if (!open) {
      setTarget("user");
      setSelected([]);
      setCopied(false);
      setShareMode("live");
      setAllowEditing(true);
      setSelectedGroupId("");
    }
  }, [open]);

  useEffect(() => {
    if (!open || target !== "group" || !user) return;
    let active = true;

    const loadGroups = async () => {
      setLoadingGroups(true);
      try {
        const [ownedResult, membershipResult, adminResult] = await Promise.all([
          supabase.from("study_groups").select("id, name, owner_id, is_public").eq("owner_id", user.id),
          supabase.from("group_members").select("group_id").eq("user_id", user.id).eq("status", "accepted"),
          supabase.from("group_admins").select("group_id").eq("user_id", user.id),
        ]);
        if (ownedResult.error) throw ownedResult.error;
        if (membershipResult.error) throw membershipResult.error;
        if (adminResult.error) throw adminResult.error;

        const groupIds = [...new Set([
          ...(ownedResult.data || []).map((group) => group.id),
          ...(membershipResult.data || []).map((membership) => membership.group_id),
          ...(adminResult.data || []).map((admin) => admin.group_id),
        ])];
        const ownedIds = new Set((ownedResult.data || []).map((group) => group.id));
        const adminIds = new Set((adminResult.data || []).map((admin) => admin.group_id));

        const groupsResult = groupIds.length
          ? await supabase.from("study_groups").select("id, name, owner_id, is_public").in("id", groupIds)
          : { data: [], error: null };
        if (groupsResult.error) throw groupsResult.error;

        const available = (groupsResult.data || [])
          .filter((group) => !group.is_public || ownedIds.has(group.id) || adminIds.has(group.id))
          .sort((a, b) => a.name.localeCompare(b.name, "nl"));

        if (!active) return;
        setGroups(available);
        setSelectedGroupId((current) =>
          available.some((group) => group.id === current)
            ? current
            : available.length === 1 ? available[0].id : ""
        );
      } catch (error: any) {
        console.error("Could not load study groups for study-set sharing:", error);
        toast.error(error?.message || "Studiegroepen konden niet worden geladen");
      } finally {
        if (active) setLoadingGroups(false);
      }
    };

    void loadGroups();
    return () => { active = false; };
  }, [open, target, user?.id]);

  const handleShare = async () => {
    if (selected.length === 0 || !user || sharing) return;
    setSharing(true);
    try {
      let snapshot: Record<string, unknown> | null = null;
      if (shareMode === "copy") {
        const [{ data: source, error: sourceError }, { data: sourceCards, error: cardsError }] = await Promise.all([
          supabase.from("study_sets").select("title, description, emoji, color, subject_id").eq("id", setId).single(),
          supabase.from("study_cards").select("term, definition, position").eq("set_id", setId).order("position"),
        ]);
        if (sourceError) throw sourceError;
        if (cardsError) throw cardsError;

        let sourceSubject: { name: string; emoji: string | null } | null = null;
        if (source.subject_id) {
          const { data, error } = await supabase
            .from("subjects")
            .select("name, emoji")
            .eq("id", source.subject_id)
            .eq("user_id", user.id)
            .maybeSingle();
          if (error) throw error;
          sourceSubject = data;
        }

        snapshot = {
          title: source.title,
          description: source.description || "",
          emoji: source.emoji || "📚",
          color: source.color || "indigo",
          subject_name: sourceSubject?.name || "",
          subject_emoji: sourceSubject?.emoji || "📚",
          cards: (sourceCards || []).map((card) => ({
            term: card.term,
            definition: card.definition,
          })),
          captured_at: new Date().toISOString(),
        };
        if ((snapshot.cards as Array<unknown>).length < 2) {
          throw new Error("Deze studieset bevat niet genoeg kaarten om te delen.");
        }
      }

      const { data: existingShares, error: existingSharesError } = await supabase
        .from("study_set_shares")
        .select("id, shared_with_user_id")
        .eq("set_id", setId)
        .eq("shared_by_user_id", user.id)
        .in("shared_with_user_id", selected.map((recipient) => recipient.id));
      if (existingSharesError) throw existingSharesError;

      const existingByRecipient = new Map(
        (existingShares || []).map((share) => [share.shared_with_user_id, share.id]),
      );
      const notificationInserts: Array<{
        recipient_id: string;
        sender_id: string;
        type: string;
        message: string;
      }> = [];

      for (const recipient of selected) {
        const payload = {
          share_mode: shareMode,
          snapshot: shareMode === "copy" ? snapshot as any : null,
          can_edit: shareMode === "live" ? allowEditing : false,
        };
        const existingId = existingByRecipient.get(recipient.id);
        let shareId = existingId;
        if (existingId) {
          const { data, error } = await supabase
            .from("study_set_shares")
            .update(payload)
            .eq("id", existingId)
            .select("id")
            .single();
          if (error) throw error;
          shareId = data.id;
        } else {
          const { data, error } = await supabase
            .from("study_set_shares")
            .insert({
              set_id: setId,
              shared_by_user_id: user.id,
              shared_with_user_id: recipient.id,
              ...payload,
            })
            .select("id")
            .single();
          if (error) throw error;
          shareId = data.id;
        }

        const recipientUrl = shareMode === "live"
          ? shareUrl
          : window.location.origin + "/studieset-kopie/" + shareId;
        const kind = shareMode === "live" ? "live studieset" : "eenmalige kopie van de studieset";
        notificationInserts.push({
          recipient_id: recipient.id,
          sender_id: user.id,
          type: "studyset_share",
          message: "heeft een " + kind + " \"" + setTitle + "\" met je gedeeld: " + recipientUrl,
        });
      }

      const { error: notificationError } = await supabase.from("notifications").insert(notificationInserts);
      if (notificationError) throw notificationError;

      rememberUsers(selected);
      window.dispatchEvent(new Event("study-set-shares-updated"));
      toast.success(shareMode === "live"
        ? "Live gedeeld met " + selected.length + " gebruiker(s)"
        : "Kopie gedeeld met " + selected.length + " gebruiker(s)");
      onClose();
    } catch (error: any) {
      console.error("Study set share failed:", error);
      toast.error(error?.message || "Kon de studieset niet delen");
    } finally {
      setSharing(false);
    }
  };

  const shareToGroup = async () => {
    if (!user || !selectedGroupId || sharing) return;
    setSharing(true);
    try {
      const { data: postId, error } = await supabase.rpc("share_study_set_to_group", {
        p_set_id: setId,
        p_group_id: selectedGroupId,
      });
      if (error) throw error;

      if (typeof postId === "string" && postId) {
        await ensureStudyGroupPostNotifications({
          groupId: selectedGroupId,
          postId,
          senderId: user.id,
        });
      }

      const group = groups.find((item) => item.id === selectedGroupId);
      toast.success("Live-studieset gedeeld in " + (group?.name || "de studiegroep"));
      window.dispatchEvent(new Event("study-set-shares-updated"));
      window.dispatchEvent(new Event("study-set-group-shared"));
      onClose();
    } catch (error: any) {
      console.error("Group study-set share failed:", error);
      toast.error(error?.message || "Studieset delen in de groep is mislukt");
    } finally {
      setSharing(false);
    }
  };

  const handleCopyLink = async () => {
    if (target !== "user" || shareMode !== "live") return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Live-link gekopieerd");
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Kopiëren mislukt");
    }
  };

  const InfoButton = ({ children }: { children: string }) => (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Meer informatie"
          className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-muted-foreground/40 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
        >
          <Info className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" className="max-w-[240px] p-3 text-xs leading-relaxed">
        {children}
      </PopoverContent>
    </Popover>
  );

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Studieset delen</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          <button
            type="button"
            onClick={() => setTarget("user")}
            className={"inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors " + (target === "user" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <UserRound className="h-3.5 w-3.5" />
            Gebruiker
          </button>
          <button
            type="button"
            onClick={() => setTarget("group")}
            className={"inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors " + (target === "group" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <UsersRound className="h-3.5 w-3.5" />
            Studiegroep
          </button>
        </div>

        {target === "user" ? (
          <div className="space-y-4">
            <RadioGroup
              value={shareMode}
              onValueChange={(value) => setShareMode(value as ShareMode)}
              className="grid grid-cols-2 gap-2"
            >
              <div className={"rounded-xl border p-3 transition-colors " + (shareMode === "live" ? "border-primary bg-primary/5" : "border-border")}>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="live" id="share-mode-live" />
                    <Label htmlFor="share-mode-live" className="cursor-pointer text-sm font-semibold">Live delen</Label>
                  </div>
                  <InfoButton>Je deelt één gezamenlijke set. Wijzigingen zijn direct zichtbaar bij iedereen met toegang.</InfoButton>
                </div>
              </div>
              <div className={"rounded-xl border p-3 transition-colors " + (shareMode === "copy" ? "border-primary bg-primary/5" : "border-border")}>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="copy" id="share-mode-copy" />
                    <Label htmlFor="share-mode-copy" className="cursor-pointer text-sm font-semibold">Kopie delen</Label>
                  </div>
                  <InfoButton>Je stuurt een zelfstandige kopie. Aanpassingen blijven gescheiden van het origineel.</InfoButton>
                </div>
              </div>
            </RadioGroup>

            {shareMode === "live" && (
              <div className="flex items-center justify-between rounded-xl border bg-card px-3 py-2.5">
                <Label htmlFor="study-set-allow-editing" className="cursor-pointer text-sm font-medium">
                  Bewerken toestaan
                </Label>
                <Switch
                  id="study-set-allow-editing"
                  checked={allowEditing}
                  onCheckedChange={setAllowEditing}
                  aria-label="Bewerken toestaan"
                />
              </div>
            )}

            <UserPicker selected={selected} onChange={setSelected} />

            {shareMode === "live" && (
              <Button onClick={handleCopyLink} variant="outline" className="w-full gap-2">
                {copied ? <Check className="h-4 w-4" /> : <LinkIcon className="h-4 w-4" />}
                {copied ? "Gekopieerd!" : "Kopieer live-link"}
              </Button>
            )}

            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} className="flex-1">Annuleren</Button>
              <Button onClick={handleShare} disabled={selected.length === 0 || sharing} className="flex-1">
                <Share2 className="mr-2 h-4 w-4" />
                {sharing ? "Delen..." : shareMode === "live" ? "Live delen met " + selected.length : "Kopie delen met " + selected.length}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {loadingGroups ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : groups.length === 0 ? (
              <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">
                Je hebt nog geen studiegroep waarin je kunt posten.
              </p>
            ) : (
              <div className="space-y-2">
                <Label className="text-sm">Studiegroep</Label>
                <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
                  <SelectTrigger className="rounded-xl">
                    <SelectValue placeholder="Kies een studiegroep" />
                  </SelectTrigger>
                  <SelectContent>
                    {groups.map((group) => (
                      <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} className="flex-1">Annuleren</Button>
              <Button
                type="button"
                onClick={shareToGroup}
                disabled={loadingGroups || groups.length === 0 || !selectedGroupId || sharing}
                className="flex-1 gap-2"
              >
                {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <UsersRound className="h-4 w-4" />}
                {sharing ? "Delen..." : "Live delen"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
