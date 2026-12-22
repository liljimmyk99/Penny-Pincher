import { createContext, useContext, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { isMonth, monthOf, todayISO } from "../../../lib/dates";
import { AddEntryDialog } from "./AddEntryDialog";

/** What the dialog opens on: an expense unless said otherwise. */
export interface AddEntryOptions {
  kind?: "expense" | "income";
  refund?: boolean;
}

const AddEntryContext = createContext<(options?: AddEntryOptions) => void>(() => {});

/**
 * Opens the Add entry dialog from any screen: the dock, the phone tab bar and shortcuts.
 * @returns A function that opens the dialog. Outside `AddEntryProvider` it does nothing.
 */
export const useOpenAddEntry = () => useContext(AddEntryContext);

/**
 * Holds the dialog's open state for the month on screen (`?month=`, else the current one).
 * @param props - The app.
 * @returns The app, with the dialog on top while it is open.
 */
export function AddEntryProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<AddEntryOptions | null>(null);
  const [params] = useSearchParams();
  const requested = params.get("month");
  const month = isMonth(requested) ? requested : monthOf(todayISO());
  return (
    <AddEntryContext.Provider value={(options = {}) => setOpen(options)}>
      {children}
      {open && <AddEntryDialog month={month} {...open} onClose={() => setOpen(null)} />}
    </AddEntryContext.Provider>
  );
}
