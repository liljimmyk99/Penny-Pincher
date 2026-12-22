import { ArrowDown, ArrowUp } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { firstOrder, nextSort, orderLabel, type SortColumn, type SortOrder, type SortState } from "../lib/sort";

/**
 * A column heading that sorts by its column: the first click uses the column's first order, the next reverses it.
 * @param props - The column, the table's current sort, and what to do with the next one.
 * @returns The heading cell, with `aria-sort` on the active column.
 */
export function SortableHead<K extends string>({
  column,
  sort,
  onSort,
  numeric,
  className,
}: {
  column: SortColumn<K>;
  sort: SortState<K>;
  onSort: (next: SortState<K>) => void;
  numeric?: boolean;
  className?: string;
}) {
  const active = sort.key === column.key;
  const Icon = (active ? sort.order : firstOrder(column.kind)) === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead
      scope="col"
      numeric={numeric}
      className={className}
      aria-sort={active ? (sort.order === "asc" ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(nextSort(sort, column))}
        className={cn(
          "group inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-sm bg-transparent p-0 font-inherit text-inherit hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2",
          numeric && "flex-row-reverse",
          active && "text-foreground",
        )}
      >
        {column.label}
        <Icon
          aria-hidden="true"
          className={cn("size-3.5 flex-none", !active && "opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60")}
        />
      </button>
    </TableHead>
  );
}

/**
 * Phones have no table headings: every column, both ways, in one menu.
 * @param props - The table's columns, its current sort, and what to do with the next one.
 * @returns The select.
 */
export function SortMenu<K extends string>({
  columns,
  sort,
  onSort,
  className,
}: {
  columns: readonly SortColumn<K>[];
  sort: SortState<K>;
  onSort: (next: SortState<K>) => void;
  className?: string;
}) {
  return (
    <Select
      value={`${sort.key}:${sort.order}`}
      onValueChange={(v) => {
        const [key, order] = v.split(":");
        onSort({ key: key as K, order: order as SortOrder });
      }}
    >
      <SelectTrigger aria-label="Sort" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {columns.flatMap((c) =>
          (c.kind === "text" ? (["asc", "desc"] as const) : (["desc", "asc"] as const)).map((o) => (
            <SelectItem key={`${c.key}:${o}`} value={`${c.key}:${o}`}>
              {c.label}: {orderLabel(c.kind, o)}
            </SelectItem>
          )),
        )}
      </SelectContent>
    </Select>
  );
}
