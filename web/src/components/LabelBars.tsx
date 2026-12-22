import { useState } from "react";
import { useCategories, type Schemas } from "../api";
import { RankedBars } from "../charts/RankedBars";
import { categoryColor } from "../pages/summary/summary";
import { formatCents } from "../lib/money";
import { formatCount } from "../lib/format";

/**
 * A label's spending by category, as ranked bars.
 * @param props - The label's categories, largest first, and the list's accessible name.
 * @returns The bars.
 */
export function LabelBars({ rows, label }: { rows: Schemas["LabelCategory"][]; label: string }) {
  const categories = useCategories();
  const [highlighted, setHighlighted] = useState<string | null>(null);
  return (
    <RankedBars
      label={label}
      highlightedId={highlighted}
      onToggle={(id) => setHighlighted((h) => (h === id ? null : id))}
      rows={rows.map((r) => {
        const c = categories.data?.find((x) => x.id === r.category_id);
        return {
          id: r.category_id,
          label: c?.name ?? "—",
          cents: r.total_cents,
          amount: formatCents(r.total_cents),
          color: c ? categoryColor({ ...c, category_id: c.id }) : "var(--spent)",
          saving: c?.is_saving,
          detail: `${formatCount(r.expense_count)} ${r.expense_count === 1 ? "expense" : "expenses"}`,
        };
      })}
    />
  );
}
