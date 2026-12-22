import { Button } from "@/components/ui/button";
import type { SearchResult } from "../../api";
import { formatCents } from "../../lib/money";

/**
 * The stored merchants matching the text: entries and total each, with a Filter action.
 * @param props - The merchants, the current query, and what Filter does with a name.
 * @returns The strip, or null when no merchant matches.
 */
export function MerchantsStrip({
  merchants,
  active,
  onFilter,
}: {
  merchants: SearchResult["merchants"];
  /** The merchant whose name is the whole query, if any. */
  active: string;
  onFilter: (name: string) => void;
}) {
  if (merchants.length === 0) return null;
  return (
    <section aria-label="Matching merchants" className="flex flex-col gap-2">
      <h2 className="m-0 text-sm font-semibold text-muted-foreground">Merchants</h2>
      <ul className="m-0 flex list-none gap-3 overflow-x-auto p-0 pb-1">
        {merchants.map((m) => (
          <li
            key={m.id}
            className="flex min-w-[180px] flex-col gap-1 rounded-lg border border-solid border-border bg-card p-3 text-sm"
          >
            <span className="truncate font-semibold">{m.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {m.entries} {m.entries === 1 ? "entry" : "entries"} · {formatCents(m.total_cents)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-start"
              disabled={active.toLowerCase() === m.name.toLowerCase()}
              aria-label={`Filter by ${m.name}`}
              onClick={() => onFilter(m.name)}
            >
              Filter
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
