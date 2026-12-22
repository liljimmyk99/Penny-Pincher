import { useState } from "react";
import { DeleteDialog } from "../../components/DeleteDialog";
import { errorMessage, useBulkDeletePreview, useBulkEditActions, type BulkEditResult } from "../../api";
import { formatCents } from "../../lib/money";
import { selectionCount, toTarget, type Selection } from "./selection";

/**
 * A count with the right noun.
 * @param n - How many.
 * @param one - The noun for one.
 * @param many - The noun for any other number.
 * @returns For example "3 entries".
 */
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Confirms a bulk delete (#357) with what a dry run says it would remove.
 * @param props - The selection, and what to do on closing and after the delete.
 * @returns The open dialog. Delete stays disabled until the dry run has answered.
 */
export function BulkDeleteDialog({
  selection,
  onClose,
  onDeleted,
}: {
  selection: Selection;
  onClose: () => void;
  onDeleted: (result: BulkEditResult) => void;
}) {
  const { apply } = useBulkEditActions();
  const target = toTarget(selection);
  // Set on click, before the request: the refetch after a delete must not ask for this preview again.
  const [sent, setSent] = useState(false);
  const preview = useBulkDeletePreview(target, !sent || apply.isError);
  const d = preview.data?.deletion;
  const count = preview.data?.changed ?? selectionCount(selection);
  const entries = plural(count, "entry", "entries");
  const failure = apply.error ?? preview.error;

  /** Deletes the selection, then closes and reports the result. A failure shows in the dialog. */
  async function confirm() {
    setSent(true);
    try {
      const result = await apply.mutateAsync({ target, delete: true });
      onClose();
      onDeleted(result);
    } catch {
      // Shown in the dialog.
    }
  }

  return (
    <DeleteDialog
      open
      title={`Delete ${entries}?`}
      body={
        d ? (
          <>
            {d.expense_count > 0 && (
              <span className="block">
                {plural(d.expense_count, "expense", "expenses")}: {formatCents(d.expense_cents)}
              </span>
            )}
            {d.refund_count > 0 && (
              <span className="block">
                {plural(d.refund_count, "refund", "refunds")}: {formatCents(d.refund_cents)}
              </span>
            )}
            {d.income_count > 0 && (
              <span className="block">
                {plural(d.income_count, "income entry", "income entries")}: gross {formatCents(d.gross_cents)}, taxable{" "}
                {formatCents(d.gross_taxable_cents)}, net {formatCents(d.net_cents)}
              </span>
            )}
            {d.unlinked_refunds > 0 && (
              <span className="block">
                {d.unlinked_refunds === 1
                  ? "1 refund that stays will lose its link to a deleted expense."
                  : `${d.unlinked_refunds} refunds that stay will lose their links to deleted expenses.`}
              </span>
            )}
            <span className="block">{count > 0 ? "You can undo this from Search." : "Nothing is left to delete."}</span>
          </>
        ) : preview.isError ? (
          "Couldn’t check what would be deleted."
        ) : (
          "Checking what would be deleted…"
        )
      }
      confirmLabel={`Delete ${entries}`}
      pending={apply.isPending}
      confirmDisabled={!d || count === 0}
      error={failure ? errorMessage(failure) : null}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  );
}
