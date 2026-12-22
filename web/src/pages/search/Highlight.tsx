import { splitMatches } from "./matches";

/**
 * Text with the searched words marked (<mark>, never colour alone: marks are also announced by most readers).
 * @param props - The text, and the search text to mark in it (`q`).
 * @returns The text in parts.
 */
export function Highlight({ text, q }: { text: string; q: string }) {
  return (
    <>
      {splitMatches(text, q).map((part, i) =>
        part.match ? (
          <mark key={i} className="rounded-sm bg-selected px-0.5 text-selected-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}
