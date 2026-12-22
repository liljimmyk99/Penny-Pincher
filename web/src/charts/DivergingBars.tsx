import type { ChangeTone } from "../lib/change";
import { Badge } from "@/components/ui/badge";
import { showSavingBadge } from "./rowNames";
import "./charts.css";

export interface DivergingBar {
  id: string;
  label: string;
  /** Signed change in cents: right of the zero line when positive, left when negative. */
  delta: number;
  /** Better or worse for a change in spending; left or over for a month's left over. */
  tone: ChangeTone | "left" | "over";
  /** The change indicator shown beside the bar (arrow, sign, amount). */
  change: React.ReactNode;
  /** The row's text alternative. */
  name: string;
  saving?: boolean;
}

/**
 * Bar half-width as a percent of the track (0–50); a visible minimum for any change.
 * @param delta - The row's change in cents; its sign doesn't matter here.
 * @param maxAbs - The largest change in the chart, without sign.
 * @returns 0 for no change, otherwise 1 to 50.
 */
function divergingWidth(delta: number, maxAbs: number): number {
  if (delta === 0 || maxAbs <= 0) return 0;
  return Math.max(1, Math.round((Math.abs(delta) / maxAbs) * 50));
}

/**
 * Diverging horizontal bars around a zero line (an approved chart type): biggest movers, and
 * left over by month. Positive values go right, negative left; colour follows the row's tone.
 * @param props - The rows, the selected row's id (left out where a click only navigates, so rows
 *   aren't toggle buttons), what a click does and the list's accessible name.
 * @returns A list with one button per row.
 */
export function DivergingBars({
  rows,
  selectedId,
  onSelect,
  label,
}: {
  rows: DivergingBar[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  label: string;
}) {
  const maxAbs = Math.max(0, ...rows.map((r) => Math.abs(r.delta)));
  return (
    <ul className="diverging" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            className={`diverging__row${selectedId === r.id ? " is-selected" : ""}`}
            aria-pressed={selectedId === undefined ? undefined : selectedId === r.id}
            aria-label={r.name}
            onClick={() => onSelect(r.id)}
          >
            <span className="ranked__name">
              {r.label}{" "}
              {showSavingBadge(r) && <Badge variant="saving">Saving</Badge>}
            </span>{" "}
            <span className="diverging__track" aria-hidden="true">
              <span
                className={`diverging__bar diverging__bar--${r.delta > 0 ? "up" : "down"} diverging__bar--${r.tone}`}
                style={{ width: `${divergingWidth(r.delta, maxAbs)}%` }}
              />
            </span>{" "}
            <span aria-hidden="true">{r.change}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
