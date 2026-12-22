import { useState } from "react";
import { Trash2Icon } from "lucide-react";
import { errorMessage, type Schemas } from "../../../api";
import { ErrorAlert } from "@/components/LoadError";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCount } from "../../../lib/format";
import { formatCents } from "../../../lib/money";
import { ColorPicker, SavingSwatch } from "./ColorPicker";

interface Props {
  category: Schemas["Category"];
  stats?: Schemas["CategoryStats"];
  year: number;
  onRename: (name: string) => Promise<unknown>;
  onRecolor: (color: string | null) => void;
  onDelete: () => void;
  onClose: () => void;
}

/**
 * Edit category: name, colour, entries and year total, and Delete. "Other" is colour only.
 * @param props - The category, its stats once loaded, the year they cover, and the actions. A
 *   colour is saved as soon as it is picked; `onRename` runs on Save.
 * @returns The open dialog.
 */
export function EditCategoryDialog({ category, stats, year, onRename, onRecolor, onDelete, onClose }: Props) {
  const locked = category.is_protected === true;
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  /**
   * Renames the category and closes. An unchanged name just closes; a refused one shows under the
   * field.
   */
  async function save() {
    const next = name.trim();
    if (!next) return setError("Enter a name.");
    if (next === category.name) return onClose();
    setPending(true);
    try {
      await onRename(next);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit category</DialogTitle>
          <DialogDescription>
            {locked
              ? "“Other” catches expenses from deleted categories, so it can’t be renamed or deleted. You can still change its colour."
              : "Changes save when you press Save."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!locked) void save();
          }}
        >
          <FormField label="Name" error={error ?? undefined}>
            {(control) => (
              <Input
                {...control}
                value={name}
                maxLength={100}
                disabled={locked}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
              />
            )}
          </FormField>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Colour</span>
            {category.is_saving ? (
              <SavingSwatch name={category.name} />
            ) : (
              <ColorPicker name={category.name} color={category.color} onChange={onRecolor} />
            )}
          </div>
          <dl className="m-0 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Entries</dt>
              <dd className="m-0 font-semibold">{stats ? formatCount(stats.entry_count) : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Spent in {year}</dt>
              <dd className="m-0 font-semibold">{stats ? formatCents(stats.year_total_cents) : "—"}</dd>
            </div>
          </dl>
          {error && locked && <ErrorAlert>{error}</ErrorAlert>}
          <DialogFooter className="justify-between">
            {locked ? (
              <span />
            ) : (
              <Button type="button" variant="ghost" className="text-danger-alert-foreground" onClick={onDelete}>
                <Trash2Icon aria-hidden="true" />
                Delete
              </Button>
            )}
            <span className="flex gap-2.5">
              <Button type="button" variant="ghost" onClick={onClose}>
                {locked ? "Close" : "Cancel"}
              </Button>
              {!locked && (
                <Button type="submit" disabled={pending}>
                  Save
                </Button>
              )}
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
