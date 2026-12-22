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
import type { Schemas } from "../../api";
import { ErrorAlert } from "../../components/LoadError";

/**
 * Confirms deleting a saved trend. Only the saved view goes; no entry changes.
 * @param props - The trend, whether the delete is running, its error, and the two actions.
 * @returns The open dialog. It can't be closed while the delete runs.
 */
export function DeleteTrendDialog({
  trend,
  pending,
  error,
  onDelete,
  onCancel,
}: {
  trend: Schemas["SavedTrend"];
  pending: boolean;
  error: string | null;
  onDelete: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog open onOpenChange={(next) => !next && !pending && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex min-w-0 flex-col gap-2">
            <AlertDialogTitle>Delete “{trend.name}”?</AlertDialogTitle>
            <AlertDialogDescription>This removes the saved trend. Your expenses aren’t changed.</AlertDialogDescription>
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
            {pending ? "Deleting…" : "Delete trend"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
