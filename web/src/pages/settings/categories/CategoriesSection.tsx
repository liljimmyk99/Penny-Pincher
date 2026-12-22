import { useState, type ReactNode } from "react";
import { formatCount } from "../../../lib/format";
import {
  errorMessage,
  useCategories,
  useCategoryMutations,
  useCategoryStats,
  useIncomeSourceMutations,
  useIncomeSources,
  useIncomeSourceStats,
  type Schemas,
} from "../../../api";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InfoIcon } from "lucide-react";
import { ErrorAlert, LoadError } from "../../../components/LoadError";
import { SectionCard } from "../../../components/SectionCard";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "../../../lib/money";
import { formatTaxRate } from "../../../lib/taxRate";
import { toast } from "../../../lib/toast";
import { AddForm } from "./AddForm";
import { DeleteDialog } from "../../../components/DeleteDialog";
import { ManageTable, type Column } from "./ManageTable";
import { ColorPicker, SavingSwatch } from "./ColorPicker";
import { EditCategoryDialog } from "./EditCategoryDialog";
import { LabelsSection } from "./LabelsSection";

type CategoryRow = Schemas["Category"] & { locked: boolean; stats?: Schemas["CategoryStats"] };
type SourceRow = Schemas["IncomeSource"] & { locked: boolean; stats?: Schemas["IncomeSourceStats"] };

type DeleteTarget = { kind: "category"; row: CategoryRow } | { kind: "source"; row: SourceRow };

const count = { format: formatCount };
const PENDING = "—";
const noteClass = "m-0 flex items-start gap-2 px-6 text-[13px] text-muted-foreground";

/**
 * Settings › Categories & income: manage expense categories and income sources
 * (web/AGENTS.md "Categories & sources"). Money columns are year to date.
 * @param props - The year the money columns cover; this year by default.
 * @returns Both tables and the delete confirm.
 */
export function CategoriesSettings({ year = new Date().getFullYear() }: { year?: number }) {
  const [target, setTarget] = useState<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const categoryMutations = useCategoryMutations();
  const sourceMutations = useIncomeSourceMutations();
  const removing = target?.kind === "source" ? sourceMutations.remove : categoryMutations.remove;

  /**
   * Opens the delete confirm, without errors from an earlier one.
   * @param next - The category or source to delete.
   */
  function askDelete(next: DeleteTarget) {
    setDeleteError(null);
    removing.reset();
    setTarget(next);
  }

  /**
   * Deletes the chosen category or source. A failure shows in the dialog. Only a category offers
   * Undo.
   */
  async function confirmDelete() {
    if (!target) return;
    setDeleteError(null);
    try {
      await removing.mutateAsync(target.row.id);
      setTarget(null);
      if (target.kind === "category") offerUndo(target.row);
    } catch (err) {
      setDeleteError(errorMessage(err));
    }
  }

  /**
   * Says a category was deleted, with Undo in the toast.
   * @param row - The deleted category; its `id` is what gets restored.
   */
  function offerUndo({ id, name }: CategoryRow) {
    /**
     * mutateAsync, not mutate's callbacks: the toast outlives this screen, and those don't run once it unmounts.
     * Restores the category and says so. A refusal (too late, or the name is taken) is an error
     * toast.
     */
    const undo = async () => {
      try {
        const restored = await categoryMutations.restore.mutateAsync(id);
        toast(`Category “${restored.name}” restored`);
      } catch (err) {
        toast.error(`Couldn’t restore “${name}”. ${errorMessage(err)}`);
      }
    };
    toast(`Category “${name}” deleted`, { action: { label: "Undo", onClick: () => void undo() } });
  }

  return (
    <>
      <p className="m-0 text-sm text-muted-foreground">Entries count all time; money columns are totals for {year}.</p>
      <TooltipProvider delayDuration={200}>
        <p id="reorder-help" className="sr-only">
          Use the arrow keys, Home or End to move this row. The order is used everywhere.
        </p>
        <CategoriesSection year={year} onDelete={(row) => askDelete({ kind: "category", row })} />
        <SourcesSection year={year} onDelete={(row) => askDelete({ kind: "source", row })} />
      </TooltipProvider>
      <LabelsSection />
      <DeleteDialog
        open={target !== null}
        {...(target ? deleteCopy(target) : { title: "", body: "" })}
        confirmLabel="Delete and move to Other"
        pending={removing.isPending}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setTarget(null)}
      />
    </>
  );
}

/**
 * The confirm's texts for a category or a source.
 * @param target - What would be deleted.
 * @returns The title, what happens to its entries, and what happens to templates.
 */
function deleteCopy(target: DeleteTarget): { title: string; body: string; extra: string } {
  const { name } = target.row;
  const title = `Delete “${name}”?`;
  if (target.kind === "source") {
    return {
      title,
      body: "It has no income entries.",
      extra: `Templates that use ${name} will switch to Other.`,
    };
  }
  const n = target.row.stats?.entry_count;
  return {
    title,
    body: `Its ${n === undefined ? "" : `${count.format(n)} `}${n === 1 ? "entry moves" : "entries move"} to Other. Trends for ${name} stop.`,
    extra: `Templates that use ${name} will switch to Other too.`,
  };
}

/**
 * The expense categories table, its edit dialog and the "Add category" field.
 * @param props - The year of the "Spent" column, and what Delete does with a row.
 * @returns The card.
 */
function CategoriesSection({ year, onDelete }: { year: number; onDelete: (row: CategoryRow) => void }) {
  const list = useCategories();
  const stats = useCategoryStats(year);
  const { create, rename, recolor, reorder } = useCategoryMutations();
  const [editId, setEditId] = useState<string | null>(null);

  const byId = new Map((stats.data ?? []).map((s) => [s.category_id, s]));
  const rows: CategoryRow[] = (list.data ?? []).map((c) => ({
    ...c,
    locked: c.is_protected === true,
    stats: byId.get(c.id),
  }));
  const editing = rows.find((r) => r.id === editId);
  const columns: Column<CategoryRow>[] = [
    { header: "Entries", cell: (r) => (r.stats ? count.format(r.stats.entry_count) : PENDING) },
    { header: "Spent · YTD", cell: (r) => (r.stats ? formatCents(r.stats.year_total_cents) : PENDING) },
  ];
  /**
   * Adds up one figure over every category.
   * @param pick - Reads the figure from a category's stats.
   * @returns The total.
   */
  const sum = (pick: (s: Schemas["CategoryStats"]) => number) =>
    (stats.data ?? []).reduce((total, s) => total + pick(s), 0);

  return (
    <SectionCard flush
      id="categories-h"
      title="Expense categories"
      description="Drag to reorder. The order here is the order on Summary, Templates and the entry form. Each category’s colour is used in charts."
    >
      <Loadable query={list} what="categories">
        <ManageTable
          caption="Expense categories"
          nameHeader="Category"
          renameLabel="Category name"
          rows={rows}
          columns={columns}
          leading={{
            header: "Colour",
            cell: (r) =>
              r.is_saving ? (
                <SavingSwatch name={r.name} />
              ) : (
                <ColorPicker name={r.name} color={r.color} onChange={(color) => recolor.mutate({ id: r.id, color })} />
              ),
          }}
          badges={(r) => (
            <>
              {r.is_saving && <Badge variant="saving">Counted as savings</Badge>}
              {r.locked && <Badge variant="secondary">Default</Badge>}
            </>
          )}
          footer={{
            label: "All categories",
            cells: stats.data
              ? [count.format(sum((s) => s.entry_count)), formatCents(sum((s) => s.year_total_cents))]
              : [PENDING, PENDING],
          }}
          onReorder={(ids) => reorder.mutate(ids)}
          onRename={(row, name) => rename.mutateAsync({ id: row.id, name })}
          onDelete={onDelete}
          onEdit={(row) => setEditId(row.id)}
          lockedReason="“Other” catches expenses from deleted categories, so it can’t be renamed or deleted. You can still recolor and reorder it."
          lockedReorderable
        />
        {editing && (
          <EditCategoryDialog
            category={editing}
            stats={editing.stats}
            year={year}
            onRename={(name) => rename.mutateAsync({ id: editing.id, name })}
            onRecolor={(color) => recolor.mutate({ id: editing.id, color })}
            onDelete={() => {
              setEditId(null);
              onDelete(editing);
            }}
            onClose={() => setEditId(null)}
          />
        )}
        {rows.length > 0 && rows.every((r) => r.locked) && (
          <p className="m-0 px-6 pt-3 text-sm text-muted-foreground" role="status">
            <b className="text-foreground">Only “Other” so far.</b> Add a category below to sort your spending.
          </p>
        )}
        <StatsError query={stats} />
        <ReorderError error={reorder.error} />
        {recolor.error != null && (
          <ErrorAlert className="mx-5 w-auto">Couldn’t save the colour. {errorMessage(recolor.error)}</ErrorAlert>
        )}
      </Loadable>
      <p className={noteClass}>
        <InfoIcon aria-hidden="true" className="mt-0.5 size-4 flex-none" />
        <span>
          Deleting a category moves its expenses and template items to <b>Other</b>. Other can’t be renamed or deleted,
          but you can recolor it and move it.
        </span>
      </p>
      <AddForm
        label="New category name"
        placeholder="e.g. Pets"
        action="Add category"
        onAdd={(name) => create.mutateAsync(name)}
      />
    </SectionCard>
  );
}

/**
 * The income sources table and the "Add source" field.
 * @param props - The year of the money columns, and what Delete does with a row.
 * @returns The card.
 */
function SourcesSection({ year, onDelete }: { year: number; onDelete: (row: SourceRow) => void }) {
  const list = useIncomeSources();
  const stats = useIncomeSourceStats(year);
  const { create, rename, reorder } = useIncomeSourceMutations();

  const byId = new Map((stats.data ?? []).map((s) => [s.income_source_id, s]));
  const rows: SourceRow[] = (list.data ?? []).map((s) => ({
    ...s,
    locked: s.is_protected === true,
    stats: byId.get(s.id),
  }));
  /**
   * Makes a money column's cell.
   * @param pick - Reads the figure, in integer cents, from a source's stats.
   * @returns A function that gives a row's text, "—" until the stats have loaded.
   */
  const money = (pick: (s: Schemas["IncomeSourceStats"]) => number) => (r: SourceRow) =>
    r.stats ? formatCents(pick(r.stats)) : PENDING;
  const columns: Column<SourceRow>[] = [
    { header: "Entries", cell: (r) => (r.stats ? count.format(r.stats.entry_count) : PENDING) },
    { header: "Gross · YTD", cell: money((s) => s.year_gross_cents) },
    { header: "Net · YTD", cell: money((s) => s.year_net_cents) },
    {
      header: "Tax rate",
      cell: (r) => (r.stats ? formatTaxRate(r.stats.year_gross_taxable_cents, r.stats.year_net_cents) : PENDING),
    },
  ];
  /**
   * Adds up one figure over every source.
   * @param pick - Reads the figure from a source's stats.
   * @returns The total.
   */
  const sum = (pick: (s: Schemas["IncomeSourceStats"]) => number) =>
    (stats.data ?? []).reduce((total, s) => total + pick(s), 0);

  return (
    <SectionCard flush
      id="sources-h"
      title="Income sources"
      description="Each income entry records gross, taxable and net pay. Tax rate is calculated from gross taxable and net."
    >
      <Loadable query={list} what="income sources">
        <ManageTable
          caption="Income sources"
          nameHeader="Source"
          renameLabel="Source name"
          rows={rows}
          columns={columns}
          badges={(r) => r.locked && <Badge variant="secondary">Default</Badge>}
          footer={{
            label: "All sources",
            cells: stats.data
              ? [
                  count.format(sum((s) => s.entry_count)),
                  formatCents(sum((s) => s.year_gross_cents)),
                  formatCents(sum((s) => s.year_net_cents)),
                  formatTaxRate(sum((s) => s.year_gross_taxable_cents), sum((s) => s.year_net_cents)),
                ]
              : [PENDING, PENDING, PENDING, PENDING],
          }}
          onReorder={(ids) => reorder.mutate(ids)}
          onRename={(row, name) => rename.mutateAsync({ id: row.id, name })}
          onDelete={onDelete}
          deleteBlockedReason={(r) =>
            r.has_entries
              ? `${r.name} has ${r.stats ? `${count.format(r.stats.entry_count)} income ${r.stats.entry_count === 1 ? "entry" : "entries"}` : "income entries"}, so it can’t be deleted. Rename it instead.`
              : null
          }
          lockedReason="“Other” takes the template items of deleted sources, so it can’t be renamed or deleted."
        />
        <StatsError query={stats} />
        <ReorderError error={reorder.error} />
      </Loadable>
      <p className={noteClass}>
        <InfoIcon aria-hidden="true" className="mt-0.5 size-4 flex-none" />
        <span>
          A source with income entries can be renamed but not deleted. Deleting an unused source moves its template
          items to <b>Other</b>.
        </span>
      </p>
      <AddForm label="New source name" placeholder="e.g. Freelance" action="Add source" onAdd={(name) => create.mutateAsync(name)} />
    </SectionCard>
  );
}

interface QueryState {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

/**
 * Shows loading and error states for a section's list.
 * @param props - The list's query, what it loads (for the texts) and what to show once it has.
 * @returns The children, or the loading or error line.
 */
function Loadable({ query, what, children }: { query: QueryState; what: string; children: ReactNode }) {
  if (query.isPending) return <p className="m-0 px-6 text-muted-foreground">Loading {what}…</p>;
  if (query.isError) return <LoadError className="mx-5 w-auto" message={`Couldn’t load ${what}. ${errorMessage(query.error)}`} onRetry={() => void query.refetch()} />;
  return <>{children}</>;
}

/**
 * The error line for the totals. The table still works without them.
 * @param props - The stats query.
 * @returns The alert, or null.
 */
function StatsError({ query }: { query: QueryState }) {
  if (!query.isError) return null;
  return <LoadError className="mx-5 w-auto" message={`Couldn’t load totals. ${errorMessage(query.error)}`} onRetry={() => void query.refetch()} />;
}

/**
 * The error line for an order that couldn't be saved.
 * @param props - What the save threw, if anything.
 * @returns The alert, or null.
 */
function ReorderError({ error }: { error: unknown }) {
  if (!error) return null;
  return <ErrorAlert className="mx-5 w-auto">Couldn’t save the new order. {errorMessage(error)}</ErrorAlert>;
}
