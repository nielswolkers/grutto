export type AppErrorSource =
  | "sonner-toast"
  | "window-error"
  | "unhandled-rejection"
  | "react-error-boundary"
  | "exam-ai-chat";

export type AppErrorReport = {
  message: string;
  source: AppErrorSource;
  errorName?: string;
  stack?: string;
  componentStack?: string;
  code?: string;
};

const APP_ERROR_EVENT = "grutto-app-error";

function sanitizeText(value: string, limit: number) {
  return value
    .replace(
      /\\b(authorization|access[_-]?token|refresh[_-]?token|api[_-]?key|secret|password|cookie)\\b(\\s*[:=]\\s*)["']?[^\\s,"']+["']?/gi,
      "$1$2[REDACTED]",
    )
    .slice(0, limit);
}

export function getAppErrorMessage(error: unknown, fallback = "Er is iets misgegaan in Grutto.") {
  if (typeof error === "string" && error.trim()) return sanitizeText(error.trim(), 1800);
  if (error instanceof Error && error.message.trim()) return sanitizeText(error.message.trim(), 1800);
  if (error && typeof error === "object") {
    const candidate = error as { message?: unknown; error?: unknown; code?: unknown };
    if (typeof candidate.message === "string" && candidate.message.trim()) {
      return sanitizeText(candidate.message.trim(), 1800);
    }
    if (typeof candidate.error === "string" && candidate.error.trim()) {
      return sanitizeText(candidate.error.trim(), 1800);
    }
    if (typeof candidate.code === "string" && candidate.code.trim()) {
      return sanitizeText(candidate.code.trim(), 1800);
    }
  }
  return fallback;
}

/** Cloudflare's daily Workers AI credit/quota exhaustion is intentionally not reported in the app-error dialog. */
export function isAiCreditError(error: unknown) {
  const message = getAppErrorMessage(error, "").toLowerCase();
  const code = error && typeof error === "object"
    ? String((error as { code?: unknown }).code || "").toLowerCase()
    : "";
  return code === "daily_budget_exceeded"
    || /dagelijks(?:e)?\\s+cloudflare\\s+ai[-\\s]?budget|cloudflare\\s+ai[-\\s]?budget\\s+(?:is\\s+)?bereikt|daily\\s+(?:cloudflare\\s+)?ai\\s+(?:budget|credit)|ai\\s+credits?\\s+(?:exhausted|depleted|reached)|insufficient\\s+(?:ai\\s+)?credits?|free\\s+budget.*(?:renew|reset)|daily\\s+free\\s+neurons|neuron\\s+quota|quota.*(?:ai|neuron)/i.test(message);
}

export function reportAppError(
  error: unknown,
  options: {
    source: AppErrorSource;
    errorName?: string;
    stack?: string;
    componentStack?: string;
    code?: string;
  },
) {
  const message = getAppErrorMessage(error);
  const detectedCode = options.code || (error && typeof error === "object"
    ? String((error as { code?: unknown }).code || "")
    : "");
  if (isAiCreditError({ message, code: detectedCode })) return false;
  if (typeof window === "undefined") return false;

  const detail: AppErrorReport = {
    message,
    source: options.source,
    errorName: options.errorName
      ? sanitizeText(options.errorName, 120)
      : error instanceof Error ? sanitizeText(error.name, 120) : undefined,
    stack: sanitizeText(options.stack || (error instanceof Error ? error.stack || "" : ""), 8000) || undefined,
    componentStack: sanitizeText(options.componentStack || "", 8000) || undefined,
    code: detectedCode ? sanitizeText(detectedCode, 120) : undefined,
  };

  window.dispatchEvent(new CustomEvent<AppErrorReport>(APP_ERROR_EVENT, { detail }));
  return true;
}

export { APP_ERROR_EVENT };
