import { useState } from "react";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DeleteDialog } from "@/components/DeleteDialog";
import { ErrorAlert, LoadError } from "@/components/LoadError";
import { SectionCard } from "@/components/SectionCard";
import { errorMessage, useLabelMutations, useLabels, type Schemas } from "../../../api";
import { formatCount } from "../../../lib/format";
import { AddForm } from "./AddForm";

type LabelRow = Schemas["Label"];

/**
 * A number of expenses in words.
 * @param n - How many.
 * @returns For example "1 expense".
 */
const expenses = (n: number) => `${formatCount(n)} ${n === 1 ? "expense" : "expenses"}`;

/**
 * Settings › Categories & income: add, rename and delete spending labels (root AGENTS.md §6.18).
 * @returns The card and its delete confirm.
 */
export function LabelsSection() {
  const list = useLabels();
  const { create, rename, remove } = useLabelMutations();
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [target, setTarget] = useState<LabelRow | null>(null);

  /** Saves the name being edited; the row stays open when the server refuses it. */
  function save() {
    const name = edit?.name.trim();
    if (!edit || !name) return;
    rename.mutate({ id: edit.id, name }, { onSuccess: () => setEdit(null) });
  }

  let body;
  if (list.isPending) body = <p className="m-0 px-6 text-muted-foreground">Loading labels…</p>;
  else if (list.isError)
    body = <LoadError className="mx-5 w-auto" message={`Couldn’t load labels. ${errorMessage(list.error)}`} onRetry={() => void list.refetch()} />;
  else if (list.data.length === 0) body = <p className="m-0 px-6 text-muted-foreground">No labels yet. Add one below.</p>;
  else
    body = (
      <ul aria-label="Labels" className="m-0 list-none p-0">
        {list.data.map((l) => (
          <li key={l.id} className="flex min-h-13 flex-wrap items-center gap-2 border-b border-border px-6 py-1">
            {edit?.id === l.id ? (
              <form
                className="flex flex-1 flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
              >
                <Input
                  autoFocus
                  aria-label="Label name"
                  className="max-w-[320px]"
                  maxLength={100}
                  value={edit.name}
                  onChange={(e) => setEdit({ id: l.id, name: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setEdit(null)}
                />
                <Button type="submit" disabled={rename.isPending}>
                  Save
                </Button>
                <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <span className="flex-1 font-medium">{l.name}</span>
                <span className="text-[13px] text-muted-foreground">{expenses(l.expense_count)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Rename ${l.name}`}
                  onClick={() => {
                    rename.reset();
                    setEdit({ id: l.id, name: l.name });
                  }}
                >
                  <PencilIcon aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${l.name}`}
                  onClick={() => {
                    remove.reset();
                    setTarget(l);
                  }}
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    );

  return (
    <SectionCard
      flush
      title="Labels"
      description="Mark expenses to review them later, whatever their category. A label never changes a total."
    >
      {body}
      {rename.error != null && <ErrorAlert className="mx-5 w-auto">{errorMessage(rename.error)}</ErrorAlert>}
      <AddForm label="New label name" placeholder="e.g. Impulse" action="Add label" onAdd={(name) => create.mutateAsync(name)} />
      <DeleteDialog
        open={target !== null}
        title={target ? `Delete “${target.name}”?` : ""}
        body={target ? `It is removed from ${expenses(target.expense_count)}. The expenses stay. This can’t be undone.` : ""}
        confirmLabel="Delete label"
        pending={remove.isPending}
        error={remove.error ? errorMessage(remove.error) : null}
        onConfirm={() => target && remove.mutate(target.id, { onSuccess: () => setTarget(null) })}
        onCancel={() => setTarget(null)}
      />
    </SectionCard>
  );
}
