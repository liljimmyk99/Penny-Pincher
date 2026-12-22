import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** The entry type, as tabs: All, Transactions (expenses and refunds) or Incomes. */
export type SearchView = "all" | "expense" | "income";

const LABEL: Record<SearchView, string> = { all: "All", expense: "Transactions", income: "Incomes" };

/**
 * All, Transactions and Incomes with the server's counts. They set the `type` filter.
 * @param props - The current tab, the count per tab (undefined shows none) and `onChange`.
 * @returns The tabs.
 */
export function SearchTabs({
  value,
  counts,
  onChange,
}: {
  value: SearchView;
  counts: Record<SearchView, number | undefined>;
  onChange: (v: SearchView) => void;
}) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as SearchView)}>
      <TabsList aria-label="Entry type">
        {(Object.keys(LABEL) as SearchView[]).map((k) => (
          <TabsTrigger key={k} value={k} aria-controls={undefined} /* no panels: the tabs filter the list below */>
            {LABEL[k]}
            {counts[k] !== undefined && <span className="ml-1.5 text-muted-foreground tabular-nums">{counts[k]}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
