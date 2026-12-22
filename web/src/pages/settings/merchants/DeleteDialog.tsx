import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Schemas } from "../../../api";
import { ErrorAlert } from "../../../components/LoadError";
import { savedTrendsLabel } from "./labels";

type Merchant = Schemas["Merchant"];

/**
 * Confirms deleting an unused merchant (Settings › Merchants, #309). Only
 * offered when no entries or template items use it; saved trends that match
 * it are removed with it, and the dialog says how many.
 * @param props - The merchant, whether the delete is running, its error, and the two actions.
 * @returns The open dialog. It can't be closed while the delete runs.
 */
export function DeleteDialog({
  merchant,
  pending,
  error,
  onDelete,
  onCancel,
}: {
  merchant: Merchant;
  pending: boolean;
  error: string | null;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const trends = merchant.saved_trend_count ?? 0;
  return (
    <AlertDialog open onOpenChange={(next) => !next && !pending && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex min-w-0 flex-col gap-2">
            <AlertDialogTitle>Delete “{merchant.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              No entries or template items use this merchant. It disappears from
              the list and from autocomplete.
              {trends > 0 &&
                ` ${savedTrendsLabel(trends)} for this merchant will also be removed.`}
            </AlertDialogDescription>
          </div>
        </AlertDialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(e) => {
              e.preventDefault();
              onDelete();
            }}
          >
            {pending ? "Deleting…" : "Delete merchant"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
