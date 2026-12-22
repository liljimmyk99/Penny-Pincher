import { Badge } from "@/components/ui/badge";
import { describeChange, type ChangeTone } from "@/lib/change";

const variant = { worse: "worse", better: "better", none: "unchanged" } as const;

/**
 * A change indicator (web/AGENTS.md "Change indicators") on the Badge change
 * variants: `text` is what is shown (arrow and sign included), `words` what a
 * screen reader hears instead ("Worse: +$12.00 vs. last month").
 * @param props - The tone and the two texts. `title` is the hover text and defaults to `words`.
 * @returns The badge.
 */
export function ChangeText({ tone, text, words, title = words }: { tone: ChangeTone; text: string; words?: string; title?: string }) {
  return (
    <Badge variant={variant[tone]} title={title}>
      {words ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="sr-only">{words}</span>
        </>
      ) : (
        text
      )}
    </Badge>
  );
}

/**
 * "▲ +$12.00 (+10%)" in orange (worse) or blue (better); Saving flips. "No change" when equal.
 * @param props - The two figures (integer cents, or counts with `unit` "count") and how to word
 *   them.
 * @returns The badge.
 */
export function ChangeBadge({
  current,
  previous,
  saving = false,
  suffix = "vs. last month",
  decorative = false,
  unit = "cents",
}: {
  current: number;
  previous: number;
  saving?: boolean;
  suffix?: string;
  /**
   * Inside a control whose accessible name already says the change in words (a ranked
   * row): no screen-reader words of its own, so the visible text stays in the name (#179).
   */
  decorative?: boolean;
  /** "count" shows plain numbers instead of money. */
  unit?: "cents" | "count";
}) {
  const c = describeChange(current, previous, saving, unit);
  if (c.tone === "none") return <ChangeText tone="none" text={`No change ${suffix}`.trim()} />;
  const figures = `${c.amount}${c.percent ? ` (${c.percent})` : ""}`;
  const words = `${c.tone === "worse" ? "Worse" : "Better"}: ${figures} ${suffix}`.trim();
  return <ChangeText tone={c.tone} text={`${c.arrow} ${figures}`} words={decorative ? undefined : words} title={words} />;
}
