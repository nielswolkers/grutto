import { Workspace } from "@/components/notities/whiteboard/Workspace";
import { PageTitle } from "@/components/PageTitle";

export default function Whiteboard() {
  return (
    <div className="relative -mx-6 -mt-6 flex h-[calc(100vh-6rem)] flex-col">
      <div className="shrink-0 px-8 pb-4 pt-6">
        <PageTitle>Whiteboard</PageTitle>
      </div>
      <div className="min-h-0 flex-1">
        <Workspace />
      </div>
    </div>
  );
}
