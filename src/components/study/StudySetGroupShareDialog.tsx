import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UsersRound, Loader2 } from "lucide-react";
import { toast } from "sonner";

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

export default function StudySetGroupShareDialog({ setId, setTitle, open, onClose }: Props) {
  const { user } = useAuth();
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    let active = true;
    const loadGroups = async () => {
      setLoading(true);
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
        ])];
        const ownedIds = new Set((ownedResult.data || []).map((group) => group.id));
        const adminIds = new Set((adminResult.data || []).map((admin) => admin.group_id));
        let memberGroups: GroupOption[] = [];
        if (groupIds.length) {
          const result = await supabase
            .from("study_groups")
            .select("id, name, owner_id, is_public")
            .in("id", groupIds);
          if (result.error) throw result.error;
          memberGroups = result.data || [];
        }

        const allowed = memberGroups
          .filter((group) => !group.is_public || ownedIds.has(group.id) || adminIds.has(group.id))
          .sort((a, b) => a.name.localeCompare(b.name, "nl"));
        if (!active) return;
        setGroups(allowed);
        setSelectedGroupId(allowed.length === 1 ? allowed[0].id : "");
      } catch (error: any) {
        console.error("Could not load study groups for study-set sharing:", error);
        toast.error(error?.message || "Studiegroepen konden niet worden geladen");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadGroups();
    return () => { active = false; };
  }, [open, user?.id]);

  const shareToGroup = async () => {
    if (!selectedGroupId || sharing) return;
    setSharing(true);
    try {
      const { error } = await supabase.rpc("share_study_set_to_group", {
        p_set_id: setId,
        p_group_id: selectedGroupId,
      });
      if (error) throw error;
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

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Deel in studiegroep</DialogTitle>
          <DialogDescription>
            Deel “{setTitle}” als Live-studieset. De set verschijnt als klikbare post en wordt automatisch toegevoegd aan de studiesets van groepsleden.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : groups.length === 0 ? (
          <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">
            Je hebt nog geen studiegroep waarin je kunt posten. In openbare groepen kunnen alleen beheerders delen.
          </p>
        ) : (
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">Studiegroep</label>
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
          <Button type="button" variant="outline" onClick={onClose} className="flex-1 rounded-full">Annuleren</Button>
          <Button
            type="button"
            onClick={shareToGroup}
            disabled={loading || groups.length === 0 || !selectedGroupId || sharing}
            className="flex-1 rounded-full gap-2"
          >
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <UsersRound className="h-4 w-4" />}
            {sharing ? "Delen..." : "Live delen"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
