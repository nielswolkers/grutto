import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Loader2, Pin, PinOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSidebarOrder } from "@/contexts/SidebarOrderContext";

export default function Discover() {
  const navigate = useNavigate();
  const {
    orderLoaded,
    isExamentrainerPinned,
    pinSaving,
    setExamentrainerPinned,
  } = useSidebarOrder();
  const [pinError, setPinError] = useState(false);

  const togglePinned = async () => {
    setPinError(false);
    try {
      await setExamentrainerPinned(!isExamentrainerPinned);
      toast.success(isExamentrainerPinned
        ? "Examentrainer is losgemaakt van de menubalk"
        : "Examentrainer is vastgezet aan de menubalk");
    } catch (error) {
      console.error("Kon Examentrainer niet vastzetten:", error);
      setPinError(true);
      toast.error("Kon de menubalk niet bijwerken. Probeer het opnieuw.");
    }
  };

  return (
    <div className="ml-6 mt-6 w-[calc(100%-1.5rem)]">
      <h1 className="sr-only">Ontdekken</h1>
      <h2 className="mb-4 text-[0.8rem] font-semibold text-muted-foreground">Apps</h2>

      <div className="flex flex-wrap gap-6">
        <Card className="w-full max-w-[300px] rounded-xl border-2 border-dashed transition-shadow hover:shadow-md">
          <CardContent className="p-5">
            <div className="mb-3 flex h-24 items-center justify-center" aria-hidden="true">
              <span className="text-5xl">🎓</span>
            </div>
            <h3 className="text-base font-semibold">Examentrainer</h3>
            <p className="mt-1 text-xs text-muted-foreground">Jouw persoonlijke voorbereiding met echte centrale examenopgaven.</p>
            <Button type="button" className="mt-4 w-full rounded-full" onClick={() => navigate("/examentraining")}>
              Open examentrainer <ArrowUpRight className="ml-2 h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={isExamentrainerPinned ? "secondary" : "outline"}
              className="mt-5 w-full rounded-full"
              onClick={togglePinned}
              disabled={!orderLoaded || pinSaving}
              aria-pressed={isExamentrainerPinned}
            >
              {pinSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isExamentrainerPinned ? (
                <PinOff className="h-4 w-4" />
              ) : (
                <Pin className="h-4 w-4" />
              )}
              {isExamentrainerPinned ? "Losmaken van menubalk" : "Vastzetten aan menubalk"}
            </Button>
            {pinError && (
              <p className="mt-2 text-center text-xs text-destructive" role="alert">
                De wijziging is niet opgeslagen.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
