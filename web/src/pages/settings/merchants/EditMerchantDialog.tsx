import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  errorMessage,
  useBulkEditActions,
  useCategories,
  useMerchantEntries,
  type BulkEditResult,
  type Schemas,
  type SearchEntry,
  type SearchSort,
} from "../../../api";
import { ErrorAlert, LoadError } from "../../../components/LoadError";
import { LoadingSection } from "../../../components/LoadingSection";
import { StatusLine } from "../../../components/StatusLine";
import { sortRows, type SortState } from "../../../lib/sort";
import { BulkDeleteDialog } from "../../search/BulkDeleteDialog";
import { BulkEditDialog } from "../../search/BulkEditDialog";
import { undoRedoMessage } from "../../search/labels";
import { ResultsList } from "../../search/ResultsList";
import { EMPTY_SELECTION, isSelected, selectionCount, toggleEntry, togglePage, type Selection } from "../../search/selection";
import { SelectionBar, type EditFocus } from "../../search/SelectionBar";
import { entriesLabel } from "./labels";

/**
 * An expense as a search result, so Search's list and bulk edit can show it.
 * @param e - The expense or refund.
 * @returns The same entry.
 */
const toEntry = (e: Schemas["Expense"]): SearchEntry => ({
  type: "expense",
  id: e.id,
  date: e.date,
  merchant: e.merchant,
  category_id: e.category_id,
  amount_cents: e.amount_cents,
  note: e.note ?? undefined,
  confirmed: e.confirmed,
  refunded_expense_id: e.refunded_expense_id ?? undefined,
});

/**
 * Edits a merchant (#420): its name, and its transactions with Search's bulk edit and delete, so
 * every change to them can be undone. The result and its Undo show in the dialog, because a toast
 * can't be clicked while a modal is open.
 * @param props - The merchant, `onRename`, which rejects when the name is refused, and `onClose`.
 * @returns The open dialog.
 */
export function EditMerchantDialog({
  merchant,
  onRename,
  onClose,
}: {
  merchant: Schemas["Merchant"];
  onRename: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const mobile = useIsMobile();
  const list = useMerchantEntries(merchant.id);
  const categories = useCategories();
  const { undo } = useBulkEditActions();
  const [sort, setSort] = useState<SortState<SearchSort>>({ key: "date", order: "desc" });
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [editing, setEditing] = useState<{ selection: Selection; focus?: EditFocus } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; batch?: { id: string; isDelete: boolean } } | null>(null);

  const entries = sortRows((list.data ?? []).map(toEntry), sort, (e) => {
    if (sort.key === "amount") return e.amount_cents;
    if (sort.key === "note") return e.note;
    if (sort.key === "category") return categories.data?.find((c) => c.id === e.category_id)?.name;
    return sort.key === "name" ? e.merchant?.name : e.date;
  });

  /**
   * After a bulk edit or delete: clears the selection and says what changed, with Undo.
   * @param result - What the server did. Without a batch nothing changed.
   */
  function applied({ batch, changed }: BulkEditResult) {
    setSelection(EMPTY_SELECTION);
    undo.reset();
    if (!batch) return setNotice({ text: "Nothing changed: every entry already had these values." });
    const isDelete = batch.action === "delete";
    setNotice({ text: `${isDelete ? "Deleted" : "Updated"} ${entriesLabel(changed)}.`, batch: { id: batch.id, isDelete } });
  }

  /**
   * Undoes the edit or delete the notice is about. A refusal shows as an error and keeps Undo.
   * @param batch - The batch to undo.
   */
  async function onUndo(batch: { id: string; isDelete: boolean }) {
    try {
      const result = await undo.mutateAsync(batch.id);
      setSelection(EMPTY_SELECTION);
      setNotice({ text: undoRedoMessage("undo", batch.isDelete, result) });
    } catch {
      // Shown from undo.error.
    }
  }

  let body;
  if (list.isPending) body = <LoadingSection label="transactions" rows={4} />;
  else if (list.isError)
    body = (
      <LoadError message={`Couldn’t load the transactions. ${errorMessage(list.error)}`} onRetry={() => void list.refetch()} />
    );
  else if (entries.length === 0) body = <StatusLine>No transactions use this merchant.</StatusLine>;
  else
    body = (
      <div className="max-h-[50dvh] overflow-auto">
        <ResultsList
          entries={entries}
          q=""
          mobile={mobile}
          sort={sort}
          onSort={setSort}
          selection={selection}
          onToggle={(e) => setSelection((s) => toggleEntry(s, e))}
          onTogglePage={() => setSelection((s) => togglePage(s, entries))}
          onEdit={(e) => setEditing({ selection: toggleEntry(EMPTY_SELECTION, e) })}
        />
      </div>
    );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(960px,calc(100vw-32px))]">
        <DialogHeader>
          <DialogTitle>Edit “{merchant.name}”</DialogTitle>
          <DialogDescription>Rename it, or fix the transactions that use it.</DialogDescription>
        </DialogHeader>
        <NameForm name={merchant.name} onRename={onRename} />
        <section aria-label="Transactions" className="flex min-w-0 flex-col gap-3">
          <h3 className="m-0 text-sm font-semibold">
            Transactions
            {list.data && (
              <span className="font-normal text-muted-foreground tabular-nums"> · {entriesLabel(entries.length)}</span>
            )}
          </h3>
          <div role="status" className="flex flex-wrap items-center gap-2 text-sm empty:hidden">
            {notice && (
              <>
                <span>{notice.text}</span>
                {notice.batch && (
                  <Button type="button" size="sm" variant="outline" disabled={undo.isPending} onClick={() => void onUndo(notice.batch!)}>
                    Undo
                  </Button>
                )}
              </>
            )}
          </div>
          {undo.error && <ErrorAlert>{errorMessage(undo.error)}</ErrorAlert>}
          {selectionCount(selection) > 0 && (
            // Never the phone's fixed bar: it would sit over the dialog's own content.
            <SelectionBar
              count={selectionCount(selection)}
              mobile={false}
              onEdit={(focus) => setEditing({ selection, focus })}
              onDelete={() => setDeleting(true)}
              onClear={() => setSelection(EMPTY_SELECTION)}
            />
          )}
          {body}
        </section>
        {editing && (
          <BulkEditDialog
            selection={editing.selection}
            spansMonths={
              new Set(entries.filter((e) => isSelected(editing.selection, e)).map((e) => e.date.slice(0, 7))).size > 1
            }
            mobile={mobile}
            focus={editing.focus}
            onClose={() => setEditing(null)}
            onApplied={applied}
          />
        )}
        {deleting && <BulkDeleteDialog selection={selection} onClose={() => setDeleting(false)} onDeleted={applied} />}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The merchant's name with Save. An unchanged name saves nothing; an empty or refused one shows why.
 * @param props - The stored name, and `onRename`, which rejects when the name is refused.
 * @returns The form.
 */
function NameForm({ name: stored, onRename }: { name: string; onRename: (name: string) => Promise<void> }) {
  const id = useId();
  const [draft, setDraft] = useState(stored);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * Saves the new name.
   * @param e - The form's submit event.
   */
  async function save(e: FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return setError("Enter a name.");
    if (name === stored) return;
    setSaving(true);
    setError(null);
    try {
      await onRename(name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => void save(e)}>
      <label htmlFor={id} className="text-sm font-medium">
        Merchant name
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          className="min-w-0 flex-1"
          value={draft}
          maxLength={100}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        <Button type="submit" variant="success" disabled={saving}>
          Save name
        </Button>
      </div>
      {error && <ErrorAlert id={`${id}-error`}>{error}</ErrorAlert>}
    </form>
  );
}
