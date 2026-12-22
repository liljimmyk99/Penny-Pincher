import { Ellipsis } from "lucide-react";
import { Link, NavLink } from "react-router";
import { cn } from "@/lib/utils";
import { ADD_ITEM, MORE_PATH, TAB_ITEMS, type NavItem } from "./navigation";
import { useOpenAddEntry } from "../pages/add/dialog/AddEntryContext";
import { useInMore } from "./useInMore";

const tab =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold no-underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring";
/**
 * The text colour of a tab.
 * @param active - Whether it is the current one.
 * @returns The class name.
 */
const tone = (active: boolean) => (active ? "text-foreground" : "text-muted-foreground");

/**
 * One page in the tab bar.
 * @param props - The navigation item.
 * @returns The link, marked as current on its own page.
 */
function Tab({ item: { path, label, Icon } }: { item: NavItem }) {
  return (
    // NavLink sets aria-current="page" on the active tab.
    <NavLink to={path} className={({ isActive }) => cn(tab, tone(isActive))}>
      <Icon aria-hidden="true" className="size-5" />
      {label}
    </NavLink>
  );
}

/**
 * The phone tab bar (#335). The dock (#334) is the desktop counterpart.
 * @returns The navigation, with Add in the middle and More last.
 */
export function TabBar() {
  const inMore = useInMore();
  const openAdd = useOpenAddEntry();
  const [first, ...rest] = TAB_ITEMS;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
    >
      <Tab item={first} />
      <Tab item={rest[0]} />
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          onClick={() => openAdd()}
          aria-label={ADD_ITEM.label}
          className="inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground no-underline hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ADD_ITEM.Icon aria-hidden="true" className="size-6" />
        </button>
      </div>
      <Tab item={rest[1]} />
      <Link to={MORE_PATH} aria-current={inMore ? "page" : undefined} className={cn(tab, tone(inMore))}>
        <Ellipsis aria-hidden="true" className="size-5" />
        More
      </Link>
    </nav>
  );
}
