import { Workspace } from "@/components/notities/whiteboard/Workspace";
import { PageTitle } from "@/components/PageTitle";

export default function Whiteboard() {
  return (
    <div className="relative -mx-3 -mt-4 flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] min-h-0 flex-col md:-mx-6 md:-mt-6 md:h-[calc(100vh-6rem)]">
      <div className="shrink-0 px-3 pb-3 pt-4 md:px-6 md:pb-6 md:pt-6">
        <PageTitle>Whiteboard</PageTitle>
      </div>
      <div className="min-h-0 flex-1">
        <Workspace />
      </div>
    </div>
  );
}
