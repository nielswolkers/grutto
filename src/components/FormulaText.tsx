import katex from "katex";
import "katex/contrib/mhchem";
import "katex/dist/katex.min.css";

type FormulaSegment =
  | { type: "text"; value: string }
  | { type: "math"; value: string; display: boolean };

const DELIMITERS = [
  { open: "$$", close: "$$", display: true },
  { open: "\\[", close: "\\]", display: true },
  { open: "\\(", close: "\\)", display: false },
  { open: "$", close: "$", display: false },
] as const;

function isEscaped(value: string, index: number) {
  let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor--) slashes++;
  return slashes % 2 === 1;
}

function parseFormulaText(value: string): FormulaSegment[] {
  const segments: FormulaSegment[] = [];
  let cursor = 0;
  let textStart = 0;

  while (cursor < value.length) {
    let match: { start: number; end: number; content: string; display: boolean } | null = null;

    for (let index = cursor; index < value.length; index++) {
      if (value[index] === "$" && isEscaped(value, index)) continue;

      const delimiter = DELIMITERS.find((candidate) => value.startsWith(candidate.open, index));
      if (!delimiter) continue;

      // A single dollar is accepted as inline math only when it has a matching
      // non-empty closing dollar. Currency values without a closing marker stay text.
      const closeIndex = value.indexOf(delimiter.close, index + delimiter.open.length);
      if (closeIndex < 0 || closeIndex === index + delimiter.open.length) continue;
      if (delimiter.open === "$" && value[closeIndex - 1] === " ") continue;

      match = {
        start: index,
        end: closeIndex + delimiter.close.length,
        content: value.slice(index + delimiter.open.length, closeIndex),
        display: delimiter.display,
      };
      break;
    }

    if (!match) break;
    if (match.start > textStart) {
      segments.push({ type: "text", value: value.slice(textStart, match.start) });
    }
    segments.push({ type: "math", value: match.content.trim(), display: match.display });
    cursor = match.end;
    textStart = match.end;
  }

  if (textStart < value.length) {
    segments.push({ type: "text", value: value.slice(textStart) });
  }
  if (!segments.length) segments.push({ type: "text", value });
  return segments;
}

function renderMath(expression: string, display: boolean) {
  return katex.renderToString(expression, {
    displayMode: display,
    throwOnError: false,
    strict: "ignore",
    trust: false,
    output: "htmlAndMathml",
    maxExpand: 1000,
    maxSize: 20,
  });
}

function renderInlineMarkdown(value: string) {
  const tokens = value.split(/(\\*\\*[^*\\n]+?\\*\\*|\\*[^*\\n]+?\\*)/g);
  return tokens.map((token, index) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    return token;
  });
}

/**
 * Renders trusted LaTeX delimiters returned by Grutto AI. Ordinary prose is
 * rendered as React text, while KaTeX is the only source of injected HTML.
 * Supported delimiters: $...$, \\( ... \\), $$ ... $$ and \\[ ... \\].
 */
export function FormulaText({
  text,
  className = "",
}: {
  text: string | null | undefined;
  className?: string;
}) {
  if (!text) return null;
  const segments = parseFormulaText(String(text));

  return (
    <span className={className}>
      {segments.map((segment, index) => {
        if (segment.type === "text") {
          return <span key={index} className="whitespace-pre-wrap">{renderInlineMarkdown(segment.value)}</span>;
        }

        const html = renderMath(segment.value, segment.display);
        if (segment.display) {
          return (
            <span
              key={index}
              className="my-3 block max-w-full overflow-x-auto py-1 text-center"
              role="math"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return (
          <span
            key={index}
            className="formula-inline"
            role="math"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
