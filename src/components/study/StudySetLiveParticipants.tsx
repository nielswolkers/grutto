import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Loader2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { StudySetLiveParticipant } from "@/types/study";

interface Props {
  participants: StudySetLiveParticipant[];
  size?: "card" | "detail";
  canManage?: boolean;
  onPermissionRevoked?: (userId: string) => Promise<void> | void;
}

const displayName = (participant: StudySetLiveParticipant) =>
  participant.display_name || participant.full_name || participant.username;

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

export default function StudySetLiveParticipants({
  participants,
  size = "card",
  canManage = false,
  onPermissionRevoked,
}: Props) {
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null);
  const [revokedUserIds, setRevokedUserIds] = useState<Set<string>>(new Set());

  if (!participants.length) return null;

  const detail = size === "detail";
  const limit = detail ? 5 : 3;
  const overflow = participants.length > limit;
  const visible = overflow ? participants.slice(0, limit - 1) : participants.slice(0, limit);

  const revokeEdit = async (participant: StudySetLiveParticipant) => {
    if (!onPermissionRevoked || revokingUserId) return;
    setRevokingUserId(participant.user_id);
    try {
      await onPermissionRevoked(participant.user_id);
      setRevokedUserIds((current) => new Set(current).add(participant.user_id));
      toast.success("Bewerkrechten van " + displayName(participant) + " ingetrokken");
    } catch (error: any) {
      toast.error(error?.message || "Bewerkrechten konden niet worden ingetrokken");
    } finally {
      setRevokingUserId(null);
    }
  };

  const renderParticipant = (participant: StudySetLiveParticipant, avatarSize: string) => {
    const name = displayName(participant);
    const canEdit = !!participant.can_edit && !revokedUserIds.has(participant.user_id);
    return (
      <Popover key={participant.user_id}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={"Gedeeld met " + name}
            onClick={(event) => event.stopPropagation()}
            className="rounded-full transition-transform hover:z-30 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Avatar className={avatarSize + " border-2 border-background shadow-sm"}>
              {participant.avatar_url && <AvatarImage src={participant.avatar_url} alt={name} className="object-cover" />}
              <AvatarFallback className={detail ? "text-xs font-semibold" : "text-[9px] font-semibold"}>{initials(name)}</AvatarFallback>
            </Avatar>
          </button>
        </PopoverTrigger>
        <PopoverContent side="bottom" align="end" className="w-auto min-w-[210px] p-3" onClick={(event) => event.stopPropagation()}>
          <p className="text-xs text-muted-foreground">Gedeeld met</p>
          <p className="text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">
            @{participant.username} ({canEdit ? "kan bewerken" : "kan niet bewerken"})
          </p>
          {canManage && canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3 h-8 w-full justify-start gap-2 rounded-lg text-xs text-destructive hover:text-destructive"
              disabled={revokingUserId === participant.user_id}
              onClick={() => void revokeEdit(participant)}
            >
              {revokingUserId === participant.user_id
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <ShieldOff className="h-3.5 w-3.5" />}
              Bewerkrechten intrekken
            </Button>
          )}
        </PopoverContent>
      </Popover>
    );
  };

  const avatarSize = detail ? "h-11 w-11" : "h-7 w-7";
  const overflowSize = detail ? "h-11 w-11" : "h-7 w-7";

  return (
    <div className={detail
      ? "absolute right-0 top-0 z-20 flex items-center -space-x-3"
      : "absolute right-3 top-3 z-20 flex items-center -space-x-2"
    }>
      {visible.map((participant) => renderParticipant(participant, avatarSize))}

      {overflow && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={"Toon " + (participants.length - visible.length) + " overige deelnemers"}
              onClick={(event) => event.stopPropagation()}
              className={"flex " + overflowSize + " items-center justify-center rounded-full border-2 border-background bg-muted text-[11px] font-bold tracking-[1px] text-black shadow-sm transition-transform hover:z-30 hover:scale-110"}
            >
              •••
            </button>
          </PopoverTrigger>
          <PopoverContent side="bottom" align="end" className="w-64 p-2" onClick={(event) => event.stopPropagation()}>
            <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Live gedeeld met</p>
            <div className="max-h-60 space-y-1 overflow-y-auto">
              {participants.slice(visible.length).map((participant) => {
                const name = displayName(participant);
                const canEdit = !!participant.can_edit && !revokedUserIds.has(participant.user_id);
                return (
                  <div key={participant.user_id} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                    <Avatar className="h-7 w-7 shrink-0">
                      {participant.avatar_url && <AvatarImage src={participant.avatar_url} alt={name} className="object-cover" />}
                      <AvatarFallback className="text-[9px]">{initials(name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <p className="truncate text-xs text-muted-foreground">@{participant.username} ({canEdit ? "kan bewerken" : "kan niet bewerken"})</p>
                    </div>
                    {canManage && canEdit && (
                      <button
                        type="button"
                        title="Bewerkrechten intrekken"
                        aria-label={"Bewerkrechten intrekken voor " + name}
                        className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                        onClick={() => void revokeEdit(participant)}
                      >
                        {revokingUserId === participant.user_id
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <ShieldOff className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
