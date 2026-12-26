import { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from "react";
import { toast as sonnerToast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  APP_ERROR_EVENT,
  getAppErrorMessage,
  isAiCreditError,
  reportAppError,
  type AppErrorReport,
} from "@/lib/appErrorReporter";

type StoredIssue = AppErrorReport & {
  occurredAt: string;
  occurrences: number;
};

export function GlobalAppErrorDialog() {
  const [issue, setIssue] = useState<StoredIssue | null>(null);
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const [reportFailure, setReportFailure] = useState("");
  const lastFingerprint = useRef("");
  const lastFingerprintAt = useRef(0);

  useEffect(() => {
    const receive = (detail: AppErrorReport) => {
      if (!detail || isAiCreditError({ message: detail.message, code: detail.code })) return;
      const fingerprint = detail.source + ":" + detail.message;
      const now = Date.now();
      if (fingerprint === lastFingerprint.current && now - lastFingerprintAt.current < 3500) return;
      lastFingerprint.current = fingerprint;
      lastFingerprintAt.current = now;

      setIssue((current) => ({
        ...detail,
        occurredAt: new Date().toISOString(),
        occurrences: current && current.message === detail.message ? current.occurrences + 1 : 1,
      }));
      setReported(false);
      setReportFailure("");
      setOpen(true);
    };

    const handleCustomError = (event: Event) => {
      receive((event as CustomEvent<AppErrorReport>).detail);
    };
    const handleWindowError = (event: ErrorEvent) => {
      reportAppError(event.error || event.message || "Onbekende browserfout.", {
        source: "window-error",
        errorName: event.error instanceof Error ? event.error.name : "BrowserError",
        stack: event.error instanceof Error ? event.error.stack : undefined,
      });
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      reportAppError(event.reason || "Een achtergrondtaak is onverwacht mislukt.", {
        source: "unhandled-rejection",
        errorName: event.reason instanceof Error ? event.reason.name : "UnhandledRejection",
        stack: event.reason instanceof Error ? event.reason.stack : undefined,
      });
    };

    window.addEventListener(APP_ERROR_EVENT, handleCustomError);
    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    // All existing app screens use Sonner's shared toast.error() function.
    // Intercept it once so technical and validation errors use the same dialog.
    const toastApi = sonnerToast as any;
    const originalError = toastApi.error;
    const wrappedError = (message: unknown, ...args: unknown[]) => {
      const readableMessage = getAppErrorMessage(message);
      if (isAiCreditError(readableMessage)) {
        return originalError?.call(toastApi, message, ...args);
      }
      reportAppError(readableMessage, {
        source: "sonner-toast",
        errorName: message instanceof Error ? message.name : "ApplicationError",
        stack: message instanceof Error ? message.stack : undefined,
      });
      return undefined;
    };
    toastApi.error = wrappedError;

    return () => {
      window.removeEventListener(APP_ERROR_EVENT, handleCustomError);
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
      if (toastApi.error === wrappedError) toastApi.error = originalError;
    };
  }, []);

  const reportIssue = async () => {
    if (!issue || reporting || reported) return;
    setReporting(true);
    setReportFailure("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) {
        setReportFailure("Je moet ingelogd zijn om een foutmelding naar Grutto Developers te sturen.");
        return;
      }

      const db = supabase as any;
      const { error } = await db.from("grutto_dev_feedback").insert({
        user_id: user.id,
        error_message: issue.message.slice(0, 1800),
        error_source: issue.source,
        error_name: issue.errorName || null,
        error_code: issue.code || null,
        route: window.location.pathname.slice(0, 500),
        stack_trace: issue.stack || null,
        component_stack: issue.componentStack || null,
        browser_user_agent: navigator.userAgent.slice(0, 800),
        browser_online: navigator.onLine,
      });
      if (error) throw error;
      setReported(true);
    } catch (error) {
      setReportFailure(
        "De foutmelding kon niet worden verzonden. Controleer je internetverbinding en probeer het opnieuw. " +
        getAppErrorMessage(error, ""),
      );
    } finally {
      setReporting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent className="z-[12000] max-w-md rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {reported ? "Foutmelding verzonden" : "Er is iets misgegaan"}
          </AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {reported
              ? "Bedankt. Je foutmelding is veilig opgeslagen voor Grutto Developers."
              : issue?.message || "Er is een onverwachte fout opgetreden in Grutto."}
            {issue && issue.occurrences > 1 && (
              <span className="mt-2 block text-xs text-muted-foreground">
                Deze fout trad {issue.occurrences} keer op.
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {reportFailure && (
          <p role="alert" className="text-sm text-destructive">{reportFailure}</p>
        )}

        <AlertDialogFooter className="gap-2 sm:gap-2">
          {reported ? (
            <Button className="rounded-xl" onClick={() => setOpen(false)}>Sluiten</Button>
          ) : (
            <>
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => window.location.reload()}
              >
                Laad pagina opnieuw
              </Button>
              <Button
                className="rounded-xl"
                onClick={() => void reportIssue()}
                disabled={reporting || !issue}
              >
                {reporting ? "Verzenden..." : "Fout melden"}
              </Button>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type BoundaryProps = { children: ReactNode };
type BoundaryState = { failed: boolean };

export class GlobalAppErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportAppError(error, {
      source: "react-error-boundary",
      errorName: error.name,
      stack: error.stack,
      componentStack: info.componentStack || undefined,
    });
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">Grutto kon deze pagina niet laden</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            Laad de pagina opnieuw of meld de fout via het venster dat is geopend.
          </p>
          <Button className="rounded-xl" onClick={() => window.location.reload()}>
            Laad pagina opnieuw
          </Button>
        </main>
      );
    }
    return this.props.children;
  }
}
