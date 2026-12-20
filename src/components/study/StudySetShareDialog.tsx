import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Check, Link as LinkIcon, Share2 } from "lucide-react";
import { toast } from "sonner";
import { UserPicker, PickedUser, rememberUsers } from "@/components/UserPicker";
import { studySetShareUrl } from "@/lib/studySets";

type ShareMode = "live" | "copy";

interface Props {
  setId: string;
  setTitle: string;
  open: boolean;
  onClose: () => void;
}

export default function StudySetShareDialog({ setId, setTitle, open, onClose }: Props) {
  const [selected, setSelected] = useState<PickedUser[]>([]);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareMode, setShareMode] = useState<ShareMode>("live");
  const [allowEditing, setAllowEditing] = useState(true);
  const shareUrl = studySetShareUrl(setId);

  useEffect(() => {
    if (!open) {
      setSelected([]);
      setCopied(false);
      setShareMode("live");
      setAllowEditing(true);
    }
  }, [open]);

  const handleShare = async () => {
    if (selected.length === 0) return;
    setSharing(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const uid = sessionData.session?.user.id;
      if (!uid) throw new Error("Je moet ingelogd zijn om een studieset te delen.");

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
            .eq("user_id", uid)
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
        .eq("shared_by_user_id", uid)
        .in("shared_with_user_id", selected.map((user) => user.id));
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
        let shareId: string;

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
              shared_by_user_id: uid,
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
          : `${window.location.origin}/studieset-kopie/${shareId}`;
        const kind = shareMode === "live" ? "live studieset" : "eenmalige kopie van de studieset";
        notificationInserts.push({
          recipient_id: recipient.id,
          sender_id: uid,
          type: "studyset_share",
          message: `heeft een ${kind} "${setTitle}" met je gedeeld: ${recipientUrl}`,
        });
      }

      const { error: notificationError } = await supabase.from("notifications").insert(notificationInserts);
      if (notificationError) throw notificationError;
      rememberUsers(selected);
      window.dispatchEvent(new Event("study-set-shares-updated"));
      toast.success(shareMode === "live"
        ? `Live gedeeld met ${selected.length} gebruiker(s)`
        : `Kopie gedeeld met ${selected.length} gebruiker(s)`);
      onClose();
    } catch (error: any) {
      console.error("Study set share failed:", error);
      toast.error(error?.message || "Kon de studieset niet delen");
    } finally {
      setSharing(false);
    }
  };

  const handleCopyLink = async () => {
    if (shareMode !== "live") return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Live-link gekopieerd");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Kopiëren mislukt");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Studieset delen</DialogTitle>
          <DialogDescription>
            Kies hoe de ontvanger deze set krijgt. Alleen geselecteerde wederzijdse volgers kunnen de uitnodiging openen.
          </DialogDescription>
        </DialogHeader>

        <RadioGroup
          value={shareMode}
          onValueChange={(value) => setShareMode(value as ShareMode)}
          className="grid grid-cols-2 gap-3"
        >
          <div className={`rounded-2xl border p-3 transition-colors ${shareMode === "live" ? "border-primary bg-primary/5" : "border-border"}`}>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="live" id="share-mode-live" />
              <Label htmlFor="share-mode-live" className="cursor-pointer font-semibold">Live delen</Label>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Eén gedeelde set. Wijzigingen van jou verschijnen ook bij de ontvanger.
            </p>
          </div>
          <div className={`rounded-2xl border p-3 transition-colors ${shareMode === "copy" ? "border-primary bg-primary/5" : "border-border"}`}>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="copy" id="share-mode-copy" />
              <Label htmlFor="share-mode-copy" className="cursor-pointer font-semibold">Kopie delen</Label>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Een momentopname. De ontvanger krijgt een eigen set en kan die zelfstandig aanpassen.
            </p>
          </div>
        </RadioGroup>

        <p className="text-xs text-muted-foreground">
          {shareMode === "live"
            ? "De Live-set verschijnt automatisch in de eigen bibliotheek en wordt aan het best passende vak gekoppeld."
            : "Iedere ontvanger krijgt een persoonlijke kopie-uitnodiging. Wijzigingen aan de kopie komen nooit bij jou terug."}
        </p>

        {shareMode === "live" && (
          <div className="flex items-center justify-between gap-4 rounded-xl border bg-card px-3 py-3">
            <div className="min-w-0">
              <Label htmlFor="study-set-allow-editing" className="cursor-pointer text-sm font-semibold">
                Bewerken toestaan
              </Label>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Staat standaard aan. Ontvangers mogen de set en flashcards aanpassen; alleen jij kunt de volledige set verwijderen.
              </p>
            </div>
            <Switch
              id="study-set-allow-editing"
              checked={allowEditing}
              onCheckedChange={setAllowEditing}
              aria-label="Bewerken toestaan"
            />
          </div>
        )}

        <UserPicker selected={selected} onChange={setSelected} />

        {shareMode === "live" ? (
          <Button onClick={handleCopyLink} variant="outline" className="w-full gap-2">
            {copied ? <Check className="w-4 h-4" /> : <LinkIcon className="w-4 h-4" />}
            {copied ? "Gekopieerd!" : "Kopieer live-link"}
          </Button>
        ) : (
          <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            De kopie-link wordt persoonlijk naar iedere geselecteerde ontvanger verstuurd.
          </p>
        )}

        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} className="flex-1">Annuleren</Button>
          <Button onClick={handleShare} disabled={selected.length === 0 || sharing} className="flex-1">
            <Share2 className="mr-2 h-4 w-4" />
            {sharing
              ? "Delen..."
              : shareMode === "live"
                ? `Live delen met ${selected.length}`
                : `Kopie delen met ${selected.length}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
