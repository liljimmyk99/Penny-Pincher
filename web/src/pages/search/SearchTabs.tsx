import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type SearchView = "all" | "merchants" | "notes" | "income";

/** All, Merchants, Notes and Income with their counts. Income is the `type=income` filter; the others are views of the results. */
export function SearchTabs({
  value,
  counts,
  onChange,
}: {
  value: SearchView;
  counts: Record<SearchView, number | undefined>;
  onChange: (v: SearchView) => void;
}) {
  const label: Record<SearchView, string> = { all: "All", merchants: "Merchants", notes: "Notes", income: "Income" };
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as SearchView)}>
      <TabsList aria-label="Result type">
        {(Object.keys(label) as SearchView[]).map((k) => (
          <TabsTrigger key={k} value={k} aria-controls={undefined} /* no panels: the tabs filter the list below */>
            {label[k]}
            {counts[k] !== undefined && <span className="ml-1.5 text-muted-foreground tabular-nums">{counts[k]}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
