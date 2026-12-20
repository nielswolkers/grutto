import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { UserPicker, PickedUser, rememberUsers } from "@/components/UserPicker";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { GradeRow } from "@/lib/magister";
import { serializeGradeShare } from "@/lib/gradeShare";
import { toast } from "sonner";

interface Props {
  grade: GradeRow | null;
  open: boolean;
  onClose: () => void;
}

interface StudyGroupOption {
  id: string;
  name: string;
}

export default function GradeShareDialog({ grade, open, onClose }: Props) {
  const { user } = useAuth();
  const [destination, setDestination] = useState<"person" | "group">("person");
  const [selectedUsers, setSelectedUsers] = useState<PickedUser[]>([]);
  const [groups, setGroups] = useState<StudyGroupOption[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;

    const loadGroups = async () => {
      setLoadingGroups(true);
      try {
        const [membershipResult, ownedResult] = await Promise.all([
          supabase.from("group_members").select("group_id").eq("user_id", user.id).eq("status", "accepted"),
          supabase.from("study_groups").select("id").eq("owner_id", user.id),
        ]);
        const ids = [...new Set([
          ...(membershipResult.data || []).map(item => item.group_id),
          ...(ownedResult.data || []).map(item => item.id),
        ])];

        if (ids.length === 0) {
          if (!cancelled) setGroups([]);
          return;
        }

        const { data, error } = await supabase
          .from("study_groups")
          .select("id, name")
          .in("id", ids)
          .order("name", { ascending: true });
        if (error) throw error;
        if (!cancelled) setGroups(data || []);
      } catch (error) {
        console.error("Could not load study groups:", error);
        if (!cancelled) setGroups([]);
      } finally {
        if (!cancelled) setLoadingGroups(false);
      }
    };

    loadGroups();
    return () => { cancelled = true; };
  }, [open, user]);

  useEffect(() => {
    if (!open) {
      setDestination("person");
      setSelectedUsers([]);
      setSelectedGroupId("");
    }
  }, [open]);

  const gradeDetails = () => {
    if (!grade) return "";
    const date = grade.date && !Number.isNaN(new Date(grade.date).getTime())
      ? new Date(grade.date).toLocaleDateString("nl-NL")
      : grade.date;
    return [
      "📊 Gedeeld cijfer",
      `Vak: ${grade.course || "Overig"}`,
      `Cijfer: ${grade.grade || "Feedback"}`,
      grade.subtitle || grade.title ? `Onderdeel: ${grade.subtitle || grade.title}` : null,
      date ? `Datum: ${date}` : null,
      grade.weight ? `Weging: ${grade.weight}x` : null,
      grade.pta ? "PTA" : null,
    ].filter(Boolean).join("\n");
  };

  const handleShare = async () => {
    if (!user || !grade) return;
    setSharing(true);
    try {
      if (destination === "person") {
        if (selectedUsers.length === 0) return;
        const course = grade.course || "een vak";
        const value = grade.grade || "feedback";
        const { error } = await supabase.from("notifications").insert(
          selectedUsers.map(recipient => ({
            recipient_id: recipient.id,
            sender_id: user.id,
            type: "grade_share",
            message: `heeft het cijfer ${value} voor ${course} met je gedeeld.${serializeGradeShare(grade)}`,
          }))
        );
        if (error) throw error;
        rememberUsers(selectedUsers);
        toast.success(`Cijfer gedeeld met ${selectedUsers.length} gebruiker(s)`);
      } else {
        if (!selectedGroupId) return;
        const { error } = await supabase.from("group_messages").insert({
          group_id: selectedGroupId,
          sender_id: user.id,
          content: `${gradeDetails()}${serializeGradeShare(grade)}`,
        });
        if (error) throw error;
        toast.success("Cijfer geplaatst in Posts");
      }
      onClose();
    } catch (error) {
      console.error("Grade share error:", error);
      toast.error("Kon het cijfer niet delen");
    } finally {
      setSharing(false);
    }
  };

  const canShare = destination === "person" ? selectedUsers.length > 0 : !!selectedGroupId;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cijfer delen</DialogTitle>
          <DialogDescription>
            Deel {grade?.grade || "feedback"} voor {grade?.course || "dit vak"} met een wederzijdse volger of een studiegroep waarvan je lid bent.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2 rounded-full bg-muted p-1">
          <Button
            type="button"
            variant={destination === "person" ? "secondary" : "ghost"}
            className="flex-1 rounded-full"
            onClick={() => setDestination("person")}
          >
            Persoon
          </Button>
          <Button
            type="button"
            variant={destination === "group" ? "secondary" : "ghost"}
            className="flex-1 rounded-full"
            onClick={() => setDestination("group")}
          >
            Studiegroep
          </Button>
        </div>

        {destination === "person" ? (
          <UserPicker selected={selectedUsers} onChange={setSelectedUsers} />
        ) : (
          <div className="space-y-2">
            <label htmlFor="grade-share-group" className="text-sm font-medium">Studiegroep</label>
            {loadingGroups ? (
              <p className="text-sm text-muted-foreground">Studiegroepen laden…</p>
            ) : groups.length > 0 ? (
              <select
                id="grade-share-group"
                value={selectedGroupId}
                onChange={(event) => setSelectedGroupId(event.target.value)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">Selecteer een studiegroep</option>
                {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            ) : (
              <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
                Je bent nog geen lid van een studiegroep.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="flex gap-2 sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>Annuleren</Button>
          <Button type="button" onClick={handleShare} disabled={!canShare || sharing || !grade}>
            {sharing ? "Delen…" : "Delen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
