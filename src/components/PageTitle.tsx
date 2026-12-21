import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageTitle({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h1 className={cn("text-3xl font-semibold tracking-tight text-foreground", className)}>
      {children}
    </h1>
  );
}
