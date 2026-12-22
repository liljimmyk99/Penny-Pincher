import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircleIcon, GitMergeIcon, PencilIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { errorMessage, useMerchantList, useMerchantMutations, useMerchantSuggestions, type Schemas } from "../../../api";
import { ErrorAlert, LoadError } from "../../../components/LoadError";
import { LoadingSection } from "../../../components/LoadingSection";
import { SectionCard } from "../../../components/SectionCard";
import { StatusLine } from "../../../components/StatusLine";
import { toast } from "../../../lib/toast";
import { DeleteDialog } from "./DeleteDialog";
import { deleteBlockedReason, entriesLabel } from "./labels";
import { MergeDialog } from "./MergeDialog";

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
 * Settings › Merchants (#257, #309): search, entry counts, rename in place,
 * merge two or more into one name, and delete one nothing uses. Selection is kept across searches, so
 * spellings found by different searches can be merged together. A "Similar
 * names" card above offers pairs that look alike, to merge or dismiss (#352).
 * @returns The two cards and their dialogs.
 */
export function MerchantsSection() {
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const list = useMerchantList(search);
  const [selected, setSelected] = useState<Map<string, Merchant>>(new Map());
  const [renaming, setRenaming] = useState<string | null>(null);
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
   * @param keep - The merchant whose name stays.
   */
  async function onMerge(merchants: Merchant[], keep: Merchant) {
    const others = merchants.filter((m) => m.id !== keep.id);
    const result = await merge.mutateAsync({ ids: [keep.id, ...others.map((m) => m.id)], name: keep.name });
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
        {list.data.map((m) => (
          <MerchantRow
            key={m.id}
            merchant={m}
            checked={selected.has(m.id)}
            renaming={renaming === m.id}
            onToggle={(on) => toggle(m, on)}
            onStartRename={() => setRenaming(m.id)}
            onDelete={() => {
              remove.reset();
              setDeleting(m);
            }}
            onEndRename={() => setRenaming(null)}
            onRename={async (name) => {
              await rename.mutateAsync({ id: m.id, name });
              toast(`Renamed to “${name}”`);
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
        <div className="flex items-center gap-2.5 border-b border-border px-4 pb-3">
          <SearchIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search merchants"
            placeholder="Search merchants…"
            className="h-10 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <span className="text-[13px] whitespace-nowrap text-muted-foreground" aria-live="polite">
            {chosen.length > 0 && `${chosen.length} selected`}
          </span>
        </div>
        <TooltipProvider delayDuration={200}>{body}</TooltipProvider>
        {merging && (
          <MergeDialog
            merchants={merging}
            pending={merge.isPending}
            error={merge.error ? errorMessage(merge.error) : null}
            onMerge={(keep) => void onMerge(merging, keep).catch(() => {})}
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
 * One merchant: its checkbox, name, entry count, Rename and Delete. While renaming, an inline form
 * replaces them.
 * @param props - The merchant, its state and the actions. `onRename` rejects when the name is
 *   refused.
 * @returns The list item.
 */
function MerchantRow({
  merchant: m,
  checked,
  renaming,
  onToggle,
  onStartRename,
  onEndRename,
  onRename,
  onDelete,
}: {
  merchant: Merchant;
  checked: boolean;
  renaming: boolean;
  onToggle: (on: boolean) => void;
  onStartRename: () => void;
  onEndRename: () => void;
  onRename: (name: string) => Promise<void>;
  onDelete: () => void;
}) {
  const blocked = deleteBlockedReason(m);
  const id = `merchant-${m.id}`;
  const renameButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(m.name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const wasRenaming = useRef(renaming);

  // Back on the rename button after saving or cancelling.
  useEffect(() => {
    if (wasRenaming.current && !renaming) renameButton.current?.focus();
    wasRenaming.current = renaming;
  }, [renaming]);

  /**
   * Saves the new name. An unchanged one just ends the edit; an empty or refused one shows an error
   * and stays open.
   * @param e - The form's submit event.
   */
  async function save(e: FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return setError("Enter a name.");
    if (name === m.name) return onEndRename();
    setSaving(true);
    setError(null);
    try {
      await onRename(name);
      onEndRename();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li
      className="flex min-h-14 items-center gap-3 border-b border-border px-4 last:border-b-0 data-[selected]:bg-primary/15"
      data-selected={checked || undefined}
    >
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onToggle(v === true)} aria-label={renaming ? m.name : undefined} />
      {renaming ? (
        <form className="flex flex-1 flex-wrap items-center gap-2 py-2" onSubmit={(e) => void save(e)}>
          <Input
            className="h-10 w-[220px]"
            aria-label="Merchant name"
            value={draft}
            maxLength={100}
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onEndRename();
              }
            }}
          />
          <Button type="submit" variant="success" size="sm" disabled={saving}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onEndRename}>
            Cancel
          </Button>
          {error && (
            <p
              id={`${id}-error`}
              role="alert"
              className="m-0 flex basis-full items-center gap-1.5 text-[13px] font-medium text-danger-alert-foreground"
            >
              <AlertCircleIcon aria-hidden="true" className="size-4" />
              {error}
            </p>
          )}
        </form>
      ) : (
        <>
          <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer py-3 font-medium break-words">
            {m.name}
          </label>
          <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
            {entriesLabel(m.entry_count ?? 0)}
          </span>
          <Button
            ref={renameButton}
            variant="ghost"
            size="icon-sm"
            aria-label={`Rename ${m.name}`}
            onClick={() => {
              setDraft(m.name);
              setError(null);
              onStartRename();
            }}
          >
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
        </>
      )}
    </li>
  );
}
