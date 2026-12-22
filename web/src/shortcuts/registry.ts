/**
 * Every web keyboard shortcut (issue 419). The key handler, Settings, the help
 * sheet, the palette and the hints all read this list, and web/README.md is
 * checked against it.
 *
 * `keys` are the alternatives that trigger an action. One key is written as
 * `keyName` reports it ("n", "?", "Mod+k"); a space makes a sequence ("g s").
 */
export interface Shortcut {
  id: string;
  group: ShortcutGroup;
  label: string;
  keys: readonly string[];
}

export type ShortcutGroup = "Create" | "Go to" | "Month and year" | "Search and lists" | "Templates" | "App";

export const GROUPS: readonly ShortcutGroup[] = ["Create", "Go to", "Month and year", "Search and lists", "Templates", "App"];

export const SHORTCUTS: readonly Shortcut[] = [
  { id: "new-expense", group: "Create", label: "New expense", keys: ["n"] },
  { id: "new-income", group: "Create", label: "New income entry", keys: ["i"] },
  { id: "new-refund", group: "Create", label: "New refund", keys: ["r"] },
  { id: "batch", group: "Create", label: "Open the batch add page", keys: ["b"] },
  { id: "save", group: "Create", label: "Save the open dialog", keys: ["Mod+Enter"] },
  { id: "save-another", group: "Create", label: "Save and add another", keys: ["Mod+Shift+Enter"] },
  { id: "close", group: "Create", label: "Cancel or close a dialog", keys: ["Esc"] },

  { id: "go-summary", group: "Go to", label: "Summary", keys: ["g s"] },
  { id: "go-transactions", group: "Go to", label: "Transactions", keys: ["g t"] },
  { id: "go-trends", group: "Go to", label: "Trends", keys: ["g r"] },
  { id: "go-settings", group: "Go to", label: "Settings", keys: ["g ,", "Mod+,"] },
  { id: "go-import", group: "Go to", label: "Import", keys: ["g i"] },
  { id: "go-export", group: "Go to", label: "Export", keys: ["g e"] },

  { id: "prev-month", group: "Month and year", label: "Previous month", keys: ["["] },
  { id: "next-month", group: "Month and year", label: "Next month", keys: ["]"] },
  { id: "current-month", group: "Month and year", label: "Jump to the current month", keys: ["t"] },
  { id: "prev-year", group: "Month and year", label: "Previous year (Yearly)", keys: ["{"] },
  { id: "next-year", group: "Month and year", label: "Next year (Yearly)", keys: ["}"] },
  { id: "toggle-yearly", group: "Month and year", label: "Switch between monthly and yearly", keys: ["y"] },
  { id: "toggle-chart", group: "Month and year", label: "Switch between bars and donut (Summary)", keys: ["d"] },

  { id: "search", group: "Search and lists", label: "Focus search", keys: ["/"] },
  { id: "row-move", group: "Search and lists", label: "Move through rows", keys: ["j", "k", "ArrowDown", "ArrowUp"] },
  { id: "row-edit", group: "Search and lists", label: "Edit the highlighted row", keys: ["e", "Enter"] },
  { id: "row-select", group: "Search and lists", label: "Select the highlighted row (Search)", keys: ["x"] },
  { id: "row-select-page", group: "Search and lists", label: "Select all rows on the page (Search)", keys: ["Mod+a"] },
  { id: "row-delete", group: "Search and lists", label: "Delete the highlighted entry (asks first)", keys: ["Shift+Backspace"] },

  { id: "apply-template", group: "Templates", label: "Apply a template to this month", keys: ["a t"] },
  { id: "save-template", group: "Templates", label: "Save this month as a template", keys: ["a s"] },
  { id: "row-confirm", group: "Templates", label: "Confirm the highlighted unconfirmed item", keys: ["c"] },

  { id: "help", group: "App", label: "Show the shortcut list", keys: ["?"] },
  { id: "palette", group: "App", label: "Command palette", keys: ["Mod+k"] },
];

/**
 * A shortcut by its id.
 * @param id - The id; it must be in the list.
 * @returns The shortcut.
 */
export const shortcut = (id: string): Shortcut => SHORTCUTS.find((s) => s.id === id)!;

const SYMBOLS: Record<string, string> = { ArrowDown: "↓", ArrowUp: "↑", Backspace: "⌫" };

/**
 * A shortcut key as it is shown.
 * @param key - One entry of `keys`.
 * @param apple - Whether the platform calls Mod "⌘".
 * @returns For example "g then s", "⌘ + K" or "Ctrl + Enter".
 */
export function displayKey(key: string, apple: boolean): string {
  return key
    .split(" ")
    .map((part) => {
      const names = part.split("+");
      return names
        .map((n) => {
          if (n === "Mod") return apple ? "⌘" : "Ctrl";
          if (names.length > 1 && n.length === 1) return n.toUpperCase();
          return SYMBOLS[n] ?? n;
        })
        .join(" + ");
    })
    .join(" then ");
}
