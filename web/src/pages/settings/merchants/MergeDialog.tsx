import { useId, useState } from "react";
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
import { Input } from "@/components/ui/input";
import type { Schemas } from "../../../api";
import { ErrorAlert } from "../../../components/LoadError";
import { entriesLabel } from "./labels";

type Merchant = Schemas["Merchant"];

/**
 * "A, B and C".
 * @param names - The names.
 * @returns The names in one text.
 */
function listNames(names: string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * Confirms a merge (Settings › Merchants): pick the name to keep, one of the
 * selected ones or a new one, see how many entries change. Nothing is lost, so the action is the blue main button,
 * not a red one. The merchant with the most entries is kept by default.
 * @param props - The merchants (at least two), whether the merge is running, its error, the two
 *   actions (merge takes the id to keep and its name) and a callback for a changed choice.
 * @returns The open dialog. It can't be closed while the merge runs.
 */
export function MergeDialog({
  merchants,
  pending,
  error,
  onMerge,
  onCancel,
  onEdit,
}: {
  merchants: Merchant[];
  pending: boolean;
  error: string | null;
  onMerge: (keepId: string, name: string) => void;
  onCancel: () => void;
  onEdit: () => void;
}) {
  /**
   * A merchant's number of entries.
   * @param m - The merchant.
   * @returns The count; 0 when the API didn't send one.
   */
  const count = (m: Merchant) => m.entry_count ?? 0;
  const busiest = [...merchants].sort((a, b) => count(b) - count(a))[0];
  // null means "A new name": the busiest merchant is kept and renamed.
  const [choiceId, setChoiceId] = useState<string | null>(busiest.id);
  const [newName, setNewName] = useState("");
  const keep = merchants.find((m) => m.id === choiceId) ?? busiest;
  const name = choiceId === null ? newName.trim() : keep.name;
  const changes = merchants.filter((m) => m.id !== keep.id).reduce((n, m) => n + count(m), 0);
  const groupId = useId();

  return (
    <AlertDialog open onOpenChange={(next) => !next && !pending && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex min-w-0 flex-col gap-2">
            <AlertDialogTitle>Merge {merchants.length} merchants</AlertDialogTitle>
            <AlertDialogDescription>
              {listNames(merchants.map((m) => m.name))} become one merchant. Trends and autocomplete use the name you
              keep.
            </AlertDialogDescription>
          </div>
        </AlertDialogHeader>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend id={groupId} className="mb-2 p-0 text-sm font-semibold">
            Keep this name
          </legend>
          {merchants.map((m) => (
            <label
              key={m.id}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border px-3 has-[:checked]:border-primary has-[:checked]:bg-primary/15"
            >
              <input
                type="radio"
                name={groupId}
                className="size-4 accent-[var(--primary)]"
                checked={m.id === choiceId}
                onChange={() => {
                  setChoiceId(m.id);
                  onEdit();
                }}
                aria-label={m.name}
                aria-describedby={`${groupId}-${m.id}`}
              />
              <span className="min-w-0 flex-1 font-medium break-words">{m.name}</span>
              <span id={`${groupId}-${m.id}`} className="text-[13px] text-muted-foreground tabular-nums">
                {entriesLabel(count(m))}
              </span>
            </label>
          ))}
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border px-3 has-[:checked]:border-primary has-[:checked]:bg-primary/15">
            <input
              type="radio"
              name={groupId}
              className="size-4 accent-[var(--primary)]"
              checked={choiceId === null}
              onChange={() => {
                setChoiceId(null);
                onEdit();
              }}
            />
            <span className="font-medium">A new name</span>
          </label>
          <Input
            aria-label="New merchant name"
            placeholder="New merchant name"
            maxLength={100}
            disabled={choiceId !== null || pending}
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              onEdit();
            }}
          />
        </fieldset>
        <p className="m-0 rounded-md border border-primary/40 bg-primary/15 px-3.5 py-3 text-sm" role="status">
          {name ? (
            <>
              <strong>{entriesLabel(changes)}</strong> will change to “{name}”.
            </>
          ) : (
            "Enter the name to keep."
          )}
        </p>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="default"
            disabled={pending || !name}
            onClick={(e) => {
              e.preventDefault();
              onMerge(keep.id, name);
            }}
          >
            {pending ? "Merging…" : "Merge"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
