import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowUpRight, BarChart3, BookOpen, Calendar, Check, ClipboardCheck,
  CheckSquare, Compass, FileText, GraduationCap, Home, Layers,
  Loader2, Pin, Presentation, Sparkles, Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSidebarOrder } from "@/contexts/SidebarOrderContext";
import { PageTitle } from "@/components/PageTitle";
import { ExpandableSearch } from "@/components/ExpandableSearch";
import YouTubeLearningLibrary from "@/components/YouTubeLearningLibrary";

type DiscoverTab = "apps" | "materials";

export const APPS = [
  {
    id: "home",
    name: "Home",
    description: "Je persoonlijke startpagina met overzicht en snelle toegang.",
    path: "/dashboard",
    icon: Home,
    color: "from-slate-500/15 to-slate-400/5",
    pinned: true,
  },
  {
    id: "agenda",
    name: "Agenda",
    description: "Houd je planning, lessen en afspraken overzichtelijk bij.",
    path: "/agenda",
    icon: Calendar,
    color: "from-sky-500/15 to-blue-400/5",
    pinned: true,
  },
  {
    id: "study",
    name: "Studie",
    description: "Start studiesessies, gebruik timers en werk samen in studiegroepen.",
    path: "/studie",
    icon: GraduationCap,
    color: "from-emerald-500/15 to-teal-400/5",
    pinned: true,
  },
  {
    id: "grades",
    name: "Cijfers",
    description: "Bekijk je cijfers, gemiddelden en schoolvoortgang.",
    path: "/cijfers",
    icon: BarChart3,
    color: "from-violet-500/15 to-fuchsia-400/5",
    pinned: true,
  },
  {
    id: "tasks",
    name: "Taken",
    description: "Beheer opdrachten, deadlines en je dagelijkse taken.",
    path: "/taken",
    icon: CheckSquare,
    color: "from-orange-500/15 to-amber-400/5",
    pinned: true,
  },
  {
    id: "flashcards",
    name: "Flashcards",
    description: "Maak studiesets en oefen actief met je eigen kaarten.",
    path: "/studiesets",
    icon: Layers,
    color: "from-indigo-500/15 to-blue-400/5",
    pinned: true,
  },
  {
    id: "files",
    name: "Bestanden",
    description: "Bewaar, orden en open je schoolbestanden.",
    path: "/bestanden",
    icon: FileText,
    color: "from-cyan-500/15 to-sky-400/5",
    pinned: true,
  },
  {
    id: "notes",
    name: "Notities",
    description: "Leg uitleg, ideeën en aantekeningen vast.",
    path: "/notities",
    icon: BookOpen,
    color: "from-yellow-500/15 to-orange-400/5",
    pinned: true,
  },
  {
    id: "whiteboard",
    name: "Whiteboard",
    description: "Werk visueel met schema's, verbanden en ideeën.",
    path: "/whiteboard",
    icon: Presentation,
    color: "from-pink-500/15 to-rose-400/5",
    pinned: true,
  },
  {
    id: "discover",
    name: "Ontdekken",
    description: "Ontdek apps en nieuw lesmateriaal binnen Grutto.",
    path: "/ontdekken",
    icon: Compass,
    color: "from-teal-500/15 to-emerald-400/5",
    pinned: true,
  },
  {
    id: "examentrainer",
    name: "Examentrainer",
    description: "Bereid je voor met echte centrale examenopgaven en gerichte oefening.",
    path: "/examentraining",
    icon: ClipboardCheck,
    color: "from-primary/15 to-primary/5",
    pinned: false,
  },
  {
    id: "communities",
    name: "Communities",
    description: "Vind andere leerlingen en neem deel aan communities.",
    path: "/communities",
    icon: Users,
    color: "from-blue-500/15 to-indigo-400/5",
    pinned: true,
  },
  {
    id: "ai",
    name: "Grutto AI",
    description: "Krijg hulp bij leren, uitleg en onderzoek.",
    path: "/grutto-ai",
    icon: Sparkles,
    color: "from-fuchsia-500/15 to-violet-400/5",
    pinned: true,
  },
] as const;

export default function Discover() {
  const navigate = useNavigate();
  const location = useLocation();
  const { orderLoaded, itemOrder, saveSidebarSettings } = useSidebarOrder();
  const [activeTab, setActiveTab] = useState<DiscoverTab>(() =>
    location.state?.activeTab === "materials" ? "materials" : "apps"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [pinningAppId, setPinningAppId] = useState<string | null>(null);
  const [isInChannel, setIsInChannel] = useState(false);

  const togglePinned = async (appId: string) => {
    if (!orderLoaded || pinningAppId) return;
    const currentlyPinned = itemOrder.includes(appId);
    if (currentlyPinned) return;

    setPinningAppId(appId);
    try {
      const saveResult = await saveSidebarSettings([...itemOrder, appId], []);
      if (saveResult.cloudSynced) {
        toast.success(`${APPS.find((app) => app.id === appId)?.name || "App"} is vastgezet aan de menubalk`);
      } else {
        toast.success("Menubalk lokaal bijgewerkt", {
          description: `Account-synchronisatie mislukt: ${saveResult.syncError || 'onbekende fout'}`,
          duration: 6000,
        });
      }
    } catch (error) {
      console.error("Kon app niet vastzetten:", error);
      toast.error(error instanceof Error ? error.message : "Kon de menubalk niet bijwerken.");
    } finally {
      setPinningAppId(null);
    }
  };

  return (
    <div className="w-full">
      {!isInChannel && (
      <div className="mb-6 grid grid-cols-1 items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <PageTitle className="whitespace-nowrap">Ontdekken</PageTitle>

        {/* The search stays separate from the Apps / Lesmateriaal selector. */}
        <div className="relative flex flex-wrap items-center justify-center gap-3 lg:col-start-2">
          <div className="relative inline-flex h-[46px] w-[400px] max-w-full flex-1 items-center overflow-hidden rounded-full border bg-muted p-1">
            <div
              className="absolute bottom-1 top-1 rounded-full bg-background shadow-sm transition-all duration-300 ease-out"
              style={{
                width: "calc(50% - 4px)",
                left: activeTab === "apps" ? "4px" : "calc(50% + 0px)",
              }}
            />
            <button
              type="button"
              onClick={() => setActiveTab("apps")}
              aria-pressed={activeTab === "apps"}
              className={"relative z-10 flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors " + (activeTab === "apps" ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Apps
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("materials")}
              aria-pressed={activeTab === "materials"}
              className={"relative z-10 flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors " + (activeTab === "materials" ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Lesmateriaal
            </button>
          </div>
          <ExpandableSearch
            value={searchQuery}
            onChange={setSearchQuery}
            expanded={searchExpanded}
            onExpandedChange={setSearchExpanded}
            onSubmit={(query) => navigate("/zoeken?q=" + encodeURIComponent(query))}
            placeholder="Zoek gebruikers, communities, posts en apps..."
            expandedWidth="min(500px, calc(100vw - 48px))"
          />
        </div>
      </div>
      )}

      {activeTab === "apps" && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {APPS.map((app) => {
            const Icon = app.icon;
            const isExamTrainer = app.id === "examentrainer";
            const isPinned = itemOrder.includes(app.id);

            return (
              <Card
                key={app.id}
                className="overflow-hidden rounded-2xl border transition-shadow hover:shadow-md"
              >
                <div className={`flex h-28 items-center justify-center bg-gradient-to-br ${app.color}`}>
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-background/70 bg-background/80 shadow-sm">
                    <Icon className="h-8 w-8 text-foreground" strokeWidth={1.7} />
                  </div>
                </div>
                <CardContent className="p-5">
                  <h2 className="text-base font-semibold">{app.name}</h2>
                  <p className="mt-1 min-h-[40px] text-sm leading-5 text-muted-foreground">
                    {app.description}
                  </p>

                  <>
                    {isExamTrainer && (
                      <Button
                        type="button"
                        className="mt-4 w-full rounded-full"
                        onClick={() => navigate(app.path)}
                      >
                        Open Examentrainer <ArrowUpRight className="ml-2 h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant={isPinned ? "secondary" : "outline"}
                      className={`${isExamTrainer ? "mt-2" : "mt-4"} w-full rounded-full`}
                      onClick={() => void togglePinned(app.id)}
                      disabled={!orderLoaded || pinningAppId !== null || isPinned}
                      aria-pressed={isPinned}
                    >
                      {pinningAppId === app.id ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : isPinned ? (
                        <Check className="mr-2 h-4 w-4" />
                      ) : (
                        <Pin className="mr-2 h-4 w-4" />
                      )}
                      {isPinned ? "AL VASTGEMAAKT" : "Vastzetten aan menubalk"}
                    </Button>
                  </>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {activeTab === "materials" && <YouTubeLearningLibrary embedded onDetailViewChange={setIsInChannel} />}


      
    </div>
  );
}
