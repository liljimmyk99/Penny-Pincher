import { SectionCard } from "@/components/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { errorMessage, useAllImportRows, useImportReviewActions } from "../../../api";
import { ErrorLine } from "../parts";
import { groupMerchants, type MerchantGroup } from "./helpers";

const BATCH = 1000; // rows a single edit request may name

/**
 * "Merchants to check": spellings that would create a new merchant, with the closest stored one.
 * @param props - The import, and `onDone`, which gets a sentence with the result.
 * @returns The card.
 */
export function MerchantsToCheck({ importId, onDone }: { importId: string; onDone: (message: string) => void }) {
  const all = useAllImportRows(importId, { sheet: "expenses" });
  const { edit } = useImportReviewActions(importId);
  const groups = groupMerchants(all.data ?? []);

  /**
   * Gives every row of a group its closest stored merchant, in requests of up to 1,000 rows. Each
   * request is its own undo step.
   * @param g - The group. One without a close merchant does nothing.
   */
  async function use(g: MerchantGroup) {
    if (!g.closest) return;
    let changed = 0;
    const refs = g.rows.map((r) => ({ sheet: r.sheet, row_number: r.row_number }));
    try {
      for (let i = 0; i < refs.length; i += BATCH) {
        const res = await edit.mutateAsync({
          target: { rows: refs.slice(i, i + BATCH) },
          changes: { merchant: g.closest },
        });
        changed += res.changed;
      }
    } catch {
      return; // shown below from edit.error
    }
    onDone(`Changed ${changed} ${changed === 1 ? "row" : "rows"} to ${g.closest}.`);
  }

  return (
    <SectionCard title="Merchants to check" contentClassName="flex flex-col gap-3">
      {all.isPending && <p className="m-0 text-[13px] text-muted-foreground">Checking merchants…</p>}
      {all.isError && <ErrorLine>{errorMessage(all.error)}</ErrorLine>}
      {all.isSuccess && groups.length === 0 && (
        <p className="m-0 text-[13px] text-muted-foreground">Every merchant matches one you already have.</p>
      )}
      {groups.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {groups.map((g) => (
            <li
              key={g.spelling.toLowerCase()}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-x-0 border-t-0 border-b border-solid border-border pb-2 text-sm"
            >
              <span className="font-semibold">{g.spelling}</span>
              <Badge variant="secondary">
                {g.rows.length} {g.rows.length === 1 ? "row" : "rows"}
              </Badge>
              <span className="mr-auto text-muted-foreground">
                {g.closest ? `Closest: ${g.closest}` : "New merchant, nothing close"}
              </span>
              {g.closest && (
                <Button type="button" size="sm" variant="outline" disabled={edit.isPending} onClick={() => void use(g)}>
                  Use {g.closest}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {edit.isError && <ErrorLine>{errorMessage(edit.error)}</ErrorLine>}
    </SectionCard>
  );
}
