import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { errorMessage } from "../../../api";
import { AlertCircleIcon, GripVerticalIcon, LockIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { stackedTable } from "@/components/tableStyles";
import { cn } from "@/lib/utils";
import { moveAmongUnlocked } from "./reorder";

export interface ManageRow {
  id: string;
  name: string;
  /** The protected "Other": no rename, no delete (and no handle unless `lockedReorderable`). */
  locked: boolean;
}

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
}

interface Props<T extends ManageRow> {
  /** Names the table for assistive tech, e.g. "Expense categories". */
  caption: string;
  /** Header of the name column, e.g. "Category". */
  nameHeader: string;
  /** Label of the inline rename field, e.g. "Category name". */
  renameLabel: string;
  rows: readonly T[];
  columns: readonly Column<T>[];
  badges?: (row: T) => ReactNode;
  /** A narrow column before the name, e.g. a category's colour control. */
  leading?: { header: string; cell: (row: T) => ReactNode };
  footer: { label: string; cells: readonly ReactNode[] };
  onReorder: (ids: string[]) => void;
  onRename: (row: T, name: string) => Promise<unknown>;
  onDelete: (row: T) => void;
  /** When set, the pencil opens this editor (a dialog) instead of renaming inline, and the locked row gets one too. */
  onEdit?: (row: T) => void;
  /** When set for a row, its delete button is disabled and this explains why (a tooltip). */
  deleteBlockedReason?: (row: T) => string | null;
  /** Explains the lock on the protected row (a tooltip). */
  lockedReason?: string;
  /** Lets the locked row be reordered like the others (the "Other" category). */
  lockedReorderable?: boolean;
}

/**
 * A reorderable list with inline rename and delete, shared by the expense
 * categories and income sources tables. Rows reorder by dragging the handle
 * or, from the keyboard, with the arrow keys on it.
 * @param props - See `Props`.
 * @returns The table and a live region that announces moves.
 */
export function ManageTable<T extends ManageRow>({
  caption,
  nameHeader,
  renameLabel,
  rows,
  columns,
  badges,
  leading,
  footer,
  onReorder,
  onRename,
  onDelete,
  onEdit,
  deleteBlockedReason,
  lockedReason,
  lockedReorderable = false,
}: Props<T>) {
  const [editing, setEditing] = useState<{ id: string; draft: string; error?: string; saving?: boolean } | null>(
    null,
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const renameButtons = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef<{ kind: "handle" | "rename"; id: string } | null>(null);

  // Keep focus on the control the user was using after rows move or an edit ends.
  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    const el = (target.kind === "handle" ? handles : renameButtons).current.get(target.id);
    if (el && document.activeElement !== el) el.focus();
    if (el) refocus.current = null;
  });

  /**
   * Whether a row keeps its place and has no handle.
   * @param row - The row.
   * @returns True for the locked row, unless it may be reordered.
   */
  const pinned = (row: T) => row.locked && !lockedReorderable;
  const movable = rows.filter((r) => !pinned(r));

  /**
   * Moves a row and announces its new position. Nothing happens when the order stays the same.
   * @param row - The row to move.
   * @param to - Its new index among the movable rows, from 0.
   */
  function move(row: T, to: number) {
    const ids = moveAmongUnlocked(rows, row.id, to, pinned);
    if (!ids) return;
    onReorder(ids);
    setAnnouncement(`${row.name} moved to position ${to + 1} of ${movable.length}.`);
  }

  /**
   * Moves a row with the arrow keys, Home or End, keeping the focus on its handle.
   * @param e - The key press.
   * @param row - The handle's row.
   */
  function onHandleKey(e: KeyboardEvent, row: T) {
    const index = movable.findIndex((r) => r.id === row.id);
    const to =
      e.key === "ArrowUp" ? index - 1
      : e.key === "ArrowDown" ? index + 1
      : e.key === "Home" ? 0
      : e.key === "End" ? movable.length - 1
      : null;
    if (to === null) return;
    e.preventDefault();
    refocus.current = { kind: "handle", id: row.id };
    move(row, to);
  }

  /**
   * Starts dragging a row by its handle, with the whole row as the image.
   * @param e - The drag event.
   * @param row - The row.
   */
  function onDragStart(e: DragEvent<HTMLButtonElement>, row: T) {
    setDragId(row.id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", row.id);
    const tr = e.currentTarget.closest("tr");
    if (tr) e.dataTransfer.setDragImage(tr, 24, 24);
  }

  /**
   * Marks a row as the drop target while a row is dragged over it.
   * @param e - The drag event.
   * @param row - The row under the pointer.
   */
  function onDragOver(e: DragEvent, row: T) {
    if (!dragId || pinned(row)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (overId !== row.id) setOverId(row.id);
  }

  /**
   * Moves the dragged row to the place of the one it is dropped on.
   * @param e - The drop event.
   * @param row - The row under the pointer.
   */
  function onDrop(e: DragEvent, row: T) {
    e.preventDefault();
    const dragged = rows.find((r) => r.id === dragId);
    setDragId(null);
    setOverId(null);
    if (!dragged || pinned(row)) return;
    move(dragged, movable.findIndex((r) => r.id === row.id));
  }

  /**
   * Starts renaming a row inline.
   * @param row - The row.
   */
  function startEdit(row: T) {
    setEditing({ id: row.id, draft: row.name });
  }

  /**
   * Stops renaming and puts the focus back on the row's rename button.
   * @param id - The row's id.
   */
  function endEdit(id: string) {
    refocus.current = { kind: "rename", id };
    setEditing(null);
  }

  /**
   * Saves the new name. An unchanged one just ends the edit; an empty or refused one shows an error
   * and stays open.
   * @param row - The row being renamed.
   */
  async function saveEdit(row: T) {
    if (!editing) return;
    const name = editing.draft.trim();
    if (!name) {
      setEditing({ ...editing, error: "Enter a name." });
      return;
    }
    if (name === row.name) {
      endEdit(row.id);
      return;
    }
    setEditing({ ...editing, saving: true, error: undefined });
    try {
      await onRename(row, name);
      endEdit(row.id);
    } catch (err) {
      setEditing((cur) => (cur ? { ...cur, saving: false, error: errorMessage(err) } : cur));
    }
  }

  return (
    <div>
      {/* Phone: handle, colour, name and actions on one line, then the figures two to a line. */}
      <Table
        className={cn(
          "min-w-[560px]",
          stackedTable,
          "max-md:[&_tr]:flex max-md:[&_tr]:flex-wrap max-md:[&_tr]:items-center max-md:[&_tr]:gap-x-1 max-md:[&_td[data-label]]:order-1 max-md:[&_td[data-label]]:basis-[45%] max-md:[&_td[data-label]]:grow max-md:[&_th[scope=row]]:flex-1 max-md:[&_tr]:before:order-1 max-md:[&_tr]:before:basis-full max-md:[&_tr]:before:content-['']",
        )}
      >
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="w-14 pl-4">
              <span className="sr-only">Reorder</span>
            </TableHead>
            {leading && (
              <TableHead scope="col" className="w-12 px-0">
                <span className="sr-only">{leading.header}</span>
              </TableHead>
            )}
            <TableHead scope="col">{nameHeader}</TableHead>
            {columns.map((c) => (
              <TableHead key={c.header} scope="col" numeric>
                {c.header}
              </TableHead>
            ))}
            <TableHead scope="col" className="w-[104px] pr-6">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const isEditing = editing?.id === row.id;
            const blocked = deleteBlockedReason?.(row) ?? null;
            const errorId = `rename-error-${row.id}`;
            return (
              <TableRow
                key={row.id}
                data-dragging={row.id === dragId || undefined}
                data-drop-target={(row.id === overId && row.id !== dragId) || undefined}
                className="data-[dragging]:opacity-50 data-[drop-target]:shadow-[inset_0_2px_0_var(--ring)]"
                onDragOver={(e) => onDragOver(e, row)}
                onDragLeave={() => overId === row.id && setOverId(null)}
                onDrop={(e) => onDrop(e, row)}
              >
                <TableCell className="pl-4">
                  {!pinned(row) && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="cursor-grab text-muted-foreground active:cursor-grabbing"
                      aria-label={`Reorder ${row.name}`}
                      aria-describedby="reorder-help"
                      draggable
                      onDragStart={(e) => onDragStart(e, row)}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverId(null);
                      }}
                      onKeyDown={(e) => onHandleKey(e, row)}
                      ref={(el) => {
                        if (el) handles.current.set(row.id, el);
                        else handles.current.delete(row.id);
                      }}
                    >
                      <GripVerticalIcon aria-hidden="true" />
                    </Button>
                  )}
                </TableCell>
                {leading && <TableCell className="px-0">{leading.cell(row)}</TableCell>}
                <TableHead scope="row" className="font-semibold whitespace-normal text-foreground">
                  {isEditing ? (
                    <form
                      className="flex flex-wrap items-center gap-2 py-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveEdit(row);
                      }}
                    >
                      <Input
                        className="h-9 max-w-[260px] font-normal"
                        type="text"
                        aria-label={renameLabel}
                        value={editing.draft}
                        maxLength={100}
                        autoFocus
                        aria-invalid={editing.error ? true : undefined}
                        aria-describedby={editing.error ? errorId : undefined}
                        onChange={(e) => setEditing({ ...editing, draft: e.target.value, error: undefined })}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.preventDefault();
                            endEdit(row.id);
                          }
                        }}
                      />
                      <Button type="submit" variant="success" size="sm" disabled={editing.saving}>
                        Save
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => endEdit(row.id)}>
                        Cancel
                      </Button>
                      {editing.error && (
                        <p id={errorId} role="alert" className="m-0 flex basis-full items-center gap-1.5 text-[13px] font-medium text-danger-alert-foreground">
                          <AlertCircleIcon aria-hidden="true" className="size-4" />
                          {editing.error}
                        </p>
                      )}
                    </form>
                  ) : (
                    <span data-slot="manage-name" className="inline-flex flex-wrap items-center gap-2">
                      {row.name}
                      {badges?.(row)}
                    </span>
                  )}
                </TableHead>
                {columns.map((c) => (
                  <TableCell key={c.header} numeric data-label={c.header}>
                    {c.cell(row)}
                  </TableCell>
                ))}
                <TableCell className="pr-6 text-right">
                  {row.locked ? (
                    <span className="inline-flex items-center justify-end gap-1">
                    {onEdit && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${row.name}`} onClick={() => onEdit(row)}>
                        <PencilIcon aria-hidden="true" />
                      </Button>
                    )}
                    {lockedReason ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 text-[13px] font-medium text-muted-foreground"
                            aria-label={`${row.name}: Can’t rename or delete`}
                          >
                            <LockIcon aria-hidden="true" className="size-[15px]" />
                            Can’t rename or delete
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top" sideOffset={6} className="max-w-[260px]">
                          {lockedReason}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
                        <LockIcon aria-hidden="true" className="size-[15px]" />
                        Can’t rename or delete
                      </span>
                    )}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`${onEdit ? "Edit" : "Rename"} ${row.name}`}
                        onClick={() => (onEdit ? onEdit(row) : startEdit(row))}
                        disabled={isEditing}
                        ref={(el) => {
                          if (el) renameButtons.current.set(row.id, el);
                          else renameButtons.current.delete(row.id);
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
                              aria-label={`Delete ${row.name}`}
                              aria-disabled="true"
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
                          aria-label={`Delete ${row.name}`}
                          onClick={() => onDelete(row)}
                        >
                          <Trash2Icon aria-hidden="true" />
                        </Button>
                      )}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        <TableFooter>
          <TableRow className="hover:bg-transparent">
            <TableCell className="pl-4" />
            {leading && <TableCell className="px-0" />}
            <TableHead scope="row" className="text-foreground">{footer.label}</TableHead>
            {footer.cells.map((cell, i) => (
              <TableCell key={i} numeric data-label={columns[i]?.header}>
                {cell}
              </TableCell>
            ))}
            <TableCell className="pr-6" />
          </TableRow>
        </TableFooter>
      </Table>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
