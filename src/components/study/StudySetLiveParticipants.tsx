import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StudySetLiveParticipant } from "@/types/study";

interface Props {
  participants: StudySetLiveParticipant[];
}

const displayName = (participant: StudySetLiveParticipant) =>
  participant.display_name || participant.full_name || participant.username;

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

export default function StudySetLiveParticipants({ participants }: Props) {
  if (!participants.length) return null;

  const overflow = participants.length > 3;
  const visible = overflow ? participants.slice(0, 2) : participants.slice(0, 3);

  return (
    <div className="absolute right-3 top-3 z-20 flex items-center -space-x-2">
      {visible.map((participant) => {
        const name = displayName(participant);
        return (
          <Popover key={participant.user_id}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Profiel van ${name}`}
                onClick={(event) => event.stopPropagation()}
                className="rounded-full transition-transform hover:z-30 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Avatar className="h-7 w-7 border-2 border-background shadow-sm">
                  {participant.avatar_url && <AvatarImage src={participant.avatar_url} alt={name} className="object-cover" />}
                  <AvatarFallback className="text-[9px] font-semibold">{initials(name)}</AvatarFallback>
                </Avatar>
              </button>
            </PopoverTrigger>
            <PopoverContent side="bottom" align="end" className="w-auto min-w-[180px] p-3">
              <p className="text-sm font-semibold">{name}</p>
              <p className="text-xs text-muted-foreground">@{participant.username}</p>
            </PopoverContent>
          </Popover>
        );
      })}

      {overflow && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Toon ${participants.length - 2} overige deelnemers`}
              onClick={(event) => event.stopPropagation()}
              className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-muted text-[11px] font-bold tracking-[1px] text-foreground shadow-sm transition-transform hover:z-30 hover:scale-110"
            >
              •••
            </button>
          </PopoverTrigger>
          <PopoverContent side="bottom" align="end" className="w-64 p-2">
            <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Live deelnemers</p>
            <div className="max-h-60 space-y-1 overflow-y-auto">
              {participants.slice(2).map((participant) => {
                const name = displayName(participant);
                return (
                  <div key={participant.user_id} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                    <Avatar className="h-7 w-7">
                      {participant.avatar_url && <AvatarImage src={participant.avatar_url} alt={name} className="object-cover" />}
                      <AvatarFallback className="text-[9px]">{initials(name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <p className="truncate text-xs text-muted-foreground">@{participant.username}</p>
                    </div>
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
