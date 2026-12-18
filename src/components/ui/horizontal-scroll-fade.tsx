import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

interface HorizontalScrollFadeProps {
  children: ReactNode;
  className?: string;
  "data-testid"?: string;
}

/** Adds subtle edge fades only while horizontal content is actually scrollable. */
export function HorizontalScrollFade({
  children,
  className,
  "data-testid": testId,
}: HorizontalScrollFadeProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fadeLeft, setFadeLeft] = useState(false);
  const [fadeRight, setFadeRight] = useState(false);

  const updateScrollEdges = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;

    const maxScroll = Math.max(0, element.scrollWidth - element.clientWidth);
    const nextFadeLeft = maxScroll > 1 && element.scrollLeft > 1;
    const nextFadeRight = maxScroll > 1 && element.scrollLeft < maxScroll - 1;

    setFadeLeft((current) => current === nextFadeLeft ? current : nextFadeLeft);
    setFadeRight((current) => current === nextFadeRight ? current : nextFadeRight);
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    updateScrollEdges();

    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(updateScrollEdges)
      : null;
    resizeObserver?.observe(element);
    Array.from(element.children).forEach((child) => resizeObserver?.observe(child));

    const mutationObserver = typeof MutationObserver !== "undefined"
      ? new MutationObserver(updateScrollEdges)
      : null;
    mutationObserver?.observe(element, { childList: true, subtree: true, characterData: true });

    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [children, updateScrollEdges]);

  const hasOverflow = fadeLeft || fadeRight;
  const mask = hasOverflow
    ? "linear-gradient(to right, " + (fadeLeft ? "transparent" : "#000") +
      " 0, #000 18px, #000 calc(100% - 18px), " +
      (fadeRight ? "transparent" : "#000") + " 100%)"
    : undefined;

  return (
    <div
      ref={scrollRef}
      className={className}
      data-testid={testId}
      onScroll={updateScrollEdges}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </div>
  );
}
