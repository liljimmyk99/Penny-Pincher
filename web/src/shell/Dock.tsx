import { Fragment } from "react";
import { NavLink } from "react-router";
import { cn } from "@/lib/utils";
import { useOpenAddEntry } from "../pages/add/dialog/AddEntryContext";
import { ADD_ITEM, DOCK_DIVIDER_BEFORE, NAV_ITEMS, type NavItem } from "./navigation";

const item =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * One page in the dock.
 * @param props - The navigation item.
 * @returns The link, marked as current on its own page.
 */
function DockLink({ item: { path, label, Icon } }: { item: NavItem }) {
  return (
    // NavLink sets aria-current="page" on the active item.
    <NavLink
      to={path}
      title={label}
      className={({ isActive }) =>
        cn(
          item,
          isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )
      }
    >
      <Icon aria-hidden="true" className="size-[18px]" />
      <span className="sr-only lg:not-sr-only">{label}</span>
    </NavLink>
  );
}

/**
 * The floating bottom dock on desktop widths (#334). Phones get the tab bar (#335).
 * @returns The navigation, with the Add button last.
 */
export function Dock() {
  const openAdd = useOpenAddEntry();
  return (
    <nav
      aria-label="Main"
      className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card p-1.5 shadow-lg"
    >
      {NAV_ITEMS.map((nav) => (
        <Fragment key={nav.path}>
          {nav.path === DOCK_DIVIDER_BEFORE && <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />}
          <DockLink item={nav} />
        </Fragment>
      ))}
      <button
        type="button"
        title={ADD_ITEM.label}
        onClick={openAdd}
        className={cn(item, "bg-primary text-primary-foreground hover:bg-primary-hover")}
      >
        <ADD_ITEM.Icon aria-hidden="true" className="size-[18px]" />
        <span className="sr-only lg:not-sr-only">{ADD_ITEM.label}</span>
      </button>
    </nav>
  );
}
