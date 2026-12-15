import { createContext, useContext, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { isMonth, monthOf, todayISO } from "../../../lib/dates";
import { AddEntryDialog } from "./AddEntryDialog";

const AddEntryContext = createContext<() => void>(() => {});

/** Opens the Add entry dialog from any screen: the sidebar, the phone top bar, later the dock (#335). */
export const useOpenAddEntry = () => useContext(AddEntryContext);

/** Holds the dialog's open state for the month on screen (`?month=`, else the current one). */
export function AddEntryProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [params] = useSearchParams();
  const requested = params.get("month");
  const month = isMonth(requested) ? requested : monthOf(todayISO());
  return (
    <AddEntryContext.Provider value={() => setOpen(true)}>
      {children}
      {open && <AddEntryDialog month={month} onClose={() => setOpen(false)} />}
    </AddEntryContext.Provider>
  );
}
