import { useEffect, useState } from "react";
import { GitMergeIcon, PencilIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ApiError,
  errorMessage,
  useMerchantList,
  useMerchantMutations,
  useMerchantSuggestions,
  type Schemas,
} from "../../../api";
import { ErrorAlert, LoadError } from "../../../components/LoadError";
import { LoadingSection } from "../../../components/LoadingSection";
import { SectionCard } from "../../../components/SectionCard";
import { SortMenu } from "../../../components/SortableHead";
import { StatusLine } from "../../../components/StatusLine";
import { toast } from "../../../lib/toast";
import { DeleteDialog } from "./DeleteDialog";
import { EditMerchantDialog } from "./EditMerchantDialog";
import { deleteBlockedReason, entriesLabel } from "./labels";
import { MergeDialog } from "./MergeDialog";
import { MERCHANT_COLUMNS, sortMerchants, storedSort, storeSort } from "./sort";

type Merchant = Schemas["Merchant"];

/**
 * Waits until typing pauses before searching.
 * @param value - The value as it changes.
 * @param ms - How long it must stay the same, in milliseconds.
 * @returns The last value that settled.
 */
function useDebounced<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/**
 * Settings › Merchants (#257, #309, #420): search, sort, entry counts, edit a merchant's name and
 * transactions, merge two or more into one name, and delete one nothing uses. Selection is kept across searches, so
 * spellings found by different searches can be merged together. A "Similar
 * names" card above offers pairs that look alike, to merge or dismiss (#352).
 * @returns The two cards and their dialogs.
 */
export function MerchantsSection() {
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const list = useMerchantList(search);
  const [selected, setSelected] = useState<Map<string, Merchant>>(new Map());
  const [sort, setSort] = useState(storedSort);
  const [editing, setEditing] = useState<Merchant | null>(null);
  const [merging, setMerging] = useState<Merchant[] | null>(null);
  const [deleting, setDeleting] = useState<Merchant | null>(null);
  const { rename, merge, undoMerge, remove, dismiss } = useMerchantMutations();
  const suggestions = useMerchantSuggestions().data ?? [];

  /**
   * Selects or unselects a merchant for merging.
   * @param m - The merchant.
   * @param on - True to select it.
   */
  function toggle(m: Merchant, on: boolean) {
    setSelected((cur) => {
      const next = new Map(cur);
      if (on) next.set(m.id, m);
      else next.delete(m.id);
      return next;
    });
  }

  // Each selected merchant with its latest name and count, once a list has it.
  const latest = new Map((list.data ?? []).map((m) => [m.id, m]));
  const chosen = [...selected.values()].map((m) => latest.get(m.id) ?? m);
  const canMerge = chosen.length >= 2 && list.isSuccess;

  /**
   * Merges merchants, unselects them and offers Undo. It rejects when the merge fails; the dialog
   * shows why.
   * @param merchants - The merchants, including the one to keep.
   * @param keepId - The id of the merchant to keep.
   * @param name - Its name afterwards.
   */
  async function onMerge(merchants: Merchant[], keepId: string, name: string) {
    const others = merchants.filter((m) => m.id !== keepId);
    const result = await merge.mutateAsync({ ids: [keepId, ...others.map((m) => m.id)], name });
    setMerging(null);
    setSelected((cur) => {
      const next = new Map(cur);
      for (const m of merchants) next.delete(m.id);
      return next;
    });
    offerUndo(merchants.length, result);
  }

  /**
   * Says what a merge changed, with Undo in the toast.
   * @param count - How many merchants were merged.
   * @param result - The server's answer.
   */
  function offerUndo(count: number, { merchant, entries_changed, undo_id }: Schemas["MerchantMergeResult"]) {
    /**
     * mutateAsync, not mutate's callbacks: the toast outlives this screen, and those don't run once it unmounts.
     * Undoes the merge and says how many entries moved back. A refusal is an error toast.
     */
    const undo = async () => {
      try {
        const undone = await undoMerge.mutateAsync(undo_id);
        toast(`Merge undone. ${entriesLabel(undone.entries_changed)} moved back.`);
      } catch (err) {
        toast.error(`Couldn’t undo the merge into “${merchant.name}”. ${errorMessage(err)}`);
      }
    };
    toast(`Merged ${count} merchants into “${merchant.name}”. ${entriesLabel(entries_changed)} changed.`, {
      action: { label: "Undo", onClick: () => void undo() },
    });
  }

  /**
   * Deletes a merchant, closes the confirm and unselects it. It rejects when the delete fails; the
   * dialog shows why.
   * @param m - The merchant.
   */
  async function onDelete(m: Merchant) {
    await remove.mutateAsync(m.id);
    setDeleting(null);
    toggle(m, false);
    toast(`Deleted “${m.name}”`);
  }

  let body;
  if (list.isPending) {
    body = <LoadingSection label="merchants" rows={5} className="px-5" />;
  } else if (list.isError) {
    body = (
      <LoadError
        className="mx-5 w-auto"
        message={`Couldn’t load merchants. Check your connection, then try again. Merging is paused until the list loads. ${errorMessage(list.error)}`}
        onRetry={() => void list.refetch()}
      />
    );
  } else if (list.data.length === 0 && search.trim() === "") {
    body = (
      <div className="px-5 py-6 text-center">
        <p className="m-0 font-semibold">No merchants yet</p>
        <StatusLine className="mt-1">
          Merchants appear here as you log expenses, so you can merge spellings later.
        </StatusLine>
      </div>
    );
  } else {
    body = (
      <ul aria-label="Merchants" className="m-0 max-h-[560px] list-none overflow-auto p-0" aria-busy={list.isFetching}>
        {sortMerchants(list.data, sort).map((m) => (
          <MerchantRow
            key={m.id}
            merchant={m}
            checked={selected.has(m.id)}
            onToggle={(on) => toggle(m, on)}
            onEdit={() => setEditing(m)}
            onDelete={() => {
              remove.reset();
              setDeleting(m);
            }}
          />
        ))}
        {list.data.length === 0 && (
          <li className="px-4 py-7 text-center text-sm text-muted-foreground">No merchants match “{search.trim()}”.</li>
        )}
      </ul>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {suggestions.length > 0 && (
        <SectionCard
          flush
          title="Similar names"
          description={`Similar names found in your history: ${suggestions.length} ${suggestions.length === 1 ? "pair" : "pairs"}.`}
        >
          {dismiss.error && <ErrorAlert>{errorMessage(dismiss.error)}</ErrorAlert>}
          <ul aria-label="Similar names" className="m-0 list-none p-0">
            {suggestions.map(({ merchants }) => {
              const names = merchants.map((m) => m.name).join(" and ");
              return (
                <li
                  key={merchants.map((m) => m.id).join()}
                  className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-2"
                >
                  <span className="min-w-0 flex-1 basis-52 break-words">
                    {merchants.map((m, i) => (
                      <span key={m.id}>
                        {i > 0 && " and "}
                        <span className="font-medium">{m.name}</span>{" "}
                        <span className="text-[13px] text-muted-foreground tabular-nums">
                          ({entriesLabel(m.entry_count ?? 0)})
                        </span>
                      </span>
                    ))}
                  </span>
                  <Button size="sm" variant="outline" aria-label={`Merge ${names}`} onClick={() => setMerging(merchants)}>
                    Merge…
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Dismiss ${names}`}
                    disabled={dismiss.isPending}
                    onClick={() => dismiss.mutate(merchants.map((m) => m.id))}
                  >
                    Dismiss
                  </Button>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}
      <SectionCard
        flush
        title="Merchants"
        description="Clean up spellings so trends add up. Select two or more to merge them into one name."
        action={
          <Button size="sm" disabled={!canMerge} onClick={() => setMerging(chosen)}>
            <GitMergeIcon aria-hidden="true" />
            {chosen.length >= 2 ? `Merge ${chosen.length}` : "Merge"}
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-4 pb-3">
          <SearchIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search merchants"
            placeholder="Search merchants…"
            className="h-10 min-w-48 flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <span className="text-[13px] whitespace-nowrap text-muted-foreground" aria-live="polite">
            {chosen.length > 0 && `${chosen.length} selected`}
          </span>
          <SortMenu
            columns={MERCHANT_COLUMNS}
            sort={sort}
            onSort={(next) => {
              setSort(next);
              storeSort(next);
            }}
            className="w-auto"
          />
        </div>
        <TooltipProvider delayDuration={200}>{body}</TooltipProvider>
        {editing && (
          <EditMerchantDialog
            merchant={latest.get(editing.id) ?? editing}
            onRename={async (name) => {
              const renamed = await rename.mutateAsync({ id: editing.id, name });
              // Kept here too: the new name may no longer match the search. Not when closed meanwhile.
              setEditing((cur) => cur && renamed);
              toast(`Renamed to “${name}”`);
            }}
            onClose={() => setEditing(null)}
          />
        )}
        {merging && (
          <MergeDialog
            merchants={merging}
            pending={merge.isPending}
            error={
              !merge.error
                ? null
                : merge.error instanceof ApiError && merge.error.code === "name_taken"
                  ? "Another merchant already has this name. Keep one of the selected names, or select that merchant too."
                  : errorMessage(merge.error)
            }
            onMerge={(keepId, name) => void onMerge(merging, keepId, name).catch(() => {})}
            onEdit={() => merge.reset()}
            onCancel={() => {
              merge.reset();
              setMerging(null);
            }}
          />
        )}
        {deleting && (
          <DeleteDialog
            merchant={latest.get(deleting.id) ?? deleting}
            pending={remove.isPending}
            error={remove.error ? errorMessage(remove.error) : null}
            onDelete={() => void onDelete(deleting).catch(() => {})}
            onCancel={() => {
              remove.reset();
              setDeleting(null);
            }}
          />
        )}
      </SectionCard>
    </div>
  );
}

/**
 * One merchant: its checkbox, name, entry count, Edit and Delete.
 * @param props - The merchant, whether it is selected, and the actions.
 * @returns The list item.
 */
function MerchantRow({
  merchant: m,
  checked,
  onToggle,
  onEdit,
  onDelete,
}: {
  merchant: Merchant;
  checked: boolean;
  onToggle: (on: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const blocked = deleteBlockedReason(m);
  const id = `merchant-${m.id}`;

  return (
    <li
      className="flex min-h-14 items-center gap-3 border-b border-border px-4 last:border-b-0 data-[selected]:bg-primary/15"
      data-selected={checked || undefined}
    >
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onToggle(v === true)} />
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer py-3 font-medium break-words">
        {m.name}
      </label>
      <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
        {entriesLabel(m.entry_count ?? 0)}
      </span>
      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${m.name}`} onClick={onEdit}>
        <PencilIcon aria-hidden="true" />
      </Button>
      {blocked ? (
        // aria-disabled, not disabled, so it stays focusable and the tooltip says why.
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="cursor-not-allowed text-muted-foreground opacity-50 hover:bg-transparent"
              aria-label={`Delete ${m.name}`}
              aria-disabled="true"
              aria-describedby={`${id}-blocked`}
              onClick={(e) => e.preventDefault()}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6} className="max-w-[260px]">
            {blocked}
          </TooltipContent>
        </Tooltip>
      ) : (
        <Button
          variant="ghost"
          size="icon-sm"
          className="hover:bg-danger-alert hover:text-danger-alert-foreground"
          aria-label={`Delete ${m.name}`}
          onClick={onDelete}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      )}
      {blocked && (
        <span id={`${id}-blocked`} className="sr-only">
          {blocked}
        </span>
      )}
    </li>
  );
}
