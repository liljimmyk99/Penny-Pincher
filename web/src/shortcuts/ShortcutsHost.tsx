import { Command as CommandPrimitive } from "cmdk";
import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputVariants } from "@/components/ui/input";
import { isMonth, monthOf, todayISO } from "../lib/dates";
import { useOpenAddEntry } from "../pages/add/dialog/AddEntryContext";
import { EXPORT_PATH, IMPORT_PATH, SETTINGS_PATH } from "../shell/navigation";
import { GROUPS, SHORTCUTS } from "./registry";
import { Keys, ShortcutList } from "./ShortcutList";
import { useShortcuts } from "./useShortcuts";

const PAGES: Record<string, string> = {
  "go-summary": "/summary",
  "go-transactions": "/transactions",
  "go-trends": "/trends",
  "go-settings": SETTINGS_PATH,
  "go-import": IMPORT_PATH,
  "go-export": EXPORT_PATH,
};

/** Actions that need a focused row or an open dialog, so the palette leaves them out. */
const needsContext = (id: string) => id.startsWith("row-") || ["save", "save-another", "close", "palette"].includes(id);

/**
 * Clicks the screen's own control for an action, so a shortcut and a click share one path.
 * @param selector - The control. Nothing happens when this screen has none.
 */
function press(selector: string) {
  document.querySelector<HTMLElement>(selector)?.click();
}

/**
 * Listens for the app's shortcuts and holds the "?" sheet and the Mod-K palette.
 * @returns The two dialogs while open.
 */
export function ShortcutsHost() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const openAdd = useOpenAddEntry();
  const [open, setOpen] = useState<"help" | "palette" | null>(null);
  const requested = params.get("month");
  const monthQuery = isMonth(requested) ? `?month=${requested}` : "";

  /**
   * Does what a shortcut names.
   * @param id - The shortcut's id.
   */
  function run(id: string) {
    if (PAGES[id]) return void navigate(PAGES[id]);
    switch (id) {
      case "new-expense":
        return openAdd();
      case "new-income":
        return openAdd({ kind: "income" });
      case "new-refund":
        return openAdd({ refund: true });
      case "batch":
        return void navigate(`/add${monthQuery}`);
      case "prev-month":
        return press("[data-shortcut=prev-month]");
      case "next-month":
        return press("[data-shortcut=next-month]");
      case "prev-year":
        return press("[data-shortcut=prev-year]");
      case "next-year":
        return press("[data-shortcut=next-year]");
      case "current-month":
        if (["/summary", "/transactions", "/add"].includes(pathname))
          return void navigate({ search: `?month=${monthOf(todayISO())}` });
        if (pathname === "/yearly") return void navigate({ search: "" });
        return;
      case "toggle-yearly":
        return void navigate(pathname === "/yearly" ? "/summary" : "/yearly");
      case "toggle-chart":
        return press("[data-shortcut=chart-type] [aria-checked=false]");
      case "search": {
        const box = document.getElementById("search-q");
        if (box) box.focus();
        else void navigate("/search", { state: { focus: true } });
        return;
      }
      case "apply-template":
      case "save-template":
        return void navigate(`/transactions${monthQuery}`, {
          state: { monthDialog: id === "apply-template" ? "apply" : "save" },
        });
      case "help":
        return setOpen("help");
      case "palette":
        return setOpen("palette");
    }
  }

  useShortcuts(run);

  /**
   * Runs a palette choice once the palette has closed, so it sees the screen and not the palette.
   * @param id - The shortcut's id.
   */
  function choose(id: string) {
    setOpen(null);
    window.setTimeout(() => run(id));
  }

  return (
    <>
      {open === "help" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="w-[min(560px,calc(100vw-32px))]">
            <DialogHeader>
              <DialogTitle>Keyboard shortcuts</DialogTitle>
              <DialogDescription>Single keys work when you aren’t typing in a field.</DialogDescription>
            </DialogHeader>
            <ShortcutList />
          </DialogContent>
        </Dialog>
      )}
      {open === "palette" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="w-[min(560px,calc(100vw-32px))]">
            <DialogHeader>
              <DialogTitle>Command palette</DialogTitle>
              <DialogDescription>Type to find an action, then press Enter.</DialogDescription>
            </DialogHeader>
            <Command label="Actions">
              <CommandPrimitive.Input autoFocus className={inputVariants()} placeholder="Find an action" />
              <CommandList className="mt-2">
                <CommandEmpty>No actions match.</CommandEmpty>
                {GROUPS.map((group) => {
                  const items = SHORTCUTS.filter((s) => s.group === group && !needsContext(s.id));
                  if (!items.length) return null;
                  return (
                    <CommandGroup key={group} heading={group}>
                      {items.map((s) => (
                        <CommandItem key={s.id} value={`${s.group} ${s.label}`} onSelect={() => choose(s.id)} className="min-h-11 justify-between">
                          {s.label}
                          <Keys of={s} />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  );
                })}
              </CommandList>
            </Command>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
