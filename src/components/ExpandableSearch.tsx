import { useEffect, useRef, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";

interface ExpandableSearchProps {
  value: string;
  onChange: (value: string) => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onSubmit?: (query: string) => void;
  closeOnSubmit?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  expandedWidth?: string;
}

export function ExpandableSearch({
  value,
  onChange,
  expanded,
  onExpandedChange,
  onSubmit,
  closeOnSubmit = true,
  placeholder = "Zoek in Grutto...",
  ariaLabel = "Zoeken in Grutto",
  expandedWidth = "500px",
}: ExpandableSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [expanded]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      const trimmedQuery = value.trim();
      if (trimmedQuery.length >= 2) {
        onSubmit?.(trimmedQuery);
        if (closeOnSubmit) onExpandedChange(false);
      }
    }

    if (event.key === "Escape") {
      onChange("");
      onExpandedChange(false);
    }
  };

  return (
    <div className="relative h-[46px] w-[46px] shrink-0">
      <div
        className="absolute right-0 top-0 z-30 flex h-[46px] items-center overflow-hidden rounded-full border bg-muted transition-[width] duration-300 ease-out"
        style={{
          width: expanded ? expandedWidth : "46px",
          height: "46px",
          boxSizing: "border-box",
        }}
      >
      {expanded ? (
        <>
          <Search className="ml-3 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className="h-full min-w-0 flex-1 border-0 bg-transparent px-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:outline-none focus:ring-0"
          />
          <button
            type="button"
            aria-label="Zoekveld sluiten"
            onClick={() => {
              onChange("");
              onExpandedChange(false);
            }}
            className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </>
      ) : (
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={false}
          title="Zoeken"
          onClick={() => onExpandedChange(true)}
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-background/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="h-5 w-5" />
        </button>
      )}
      </div>
    </div>
  );
}
