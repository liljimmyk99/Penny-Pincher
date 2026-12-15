import {
  Calendar,
  ChartColumn,
  CirclePlus,
  LayoutDashboard,
  List,
  Search,
  Settings,
  Upload,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  Icon: LucideIcon;
}

/** The dock, in the order web/AGENTS.md ("Layout and navigation") fixes. The Add button is the dock's own. */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: "/summary", label: "Summary", Icon: LayoutDashboard },
  { path: "/transactions", label: "Transactions", Icon: List },
  { path: "/trends", label: "Trends", Icon: ChartColumn },
  { path: "/yearly", label: "Yearly", Icon: Calendar },
  { path: "/import", label: "Import", Icon: Upload },
  { path: "/search", label: "Search", Icon: Search },
  { path: "/settings", label: "Settings", Icon: Settings },
];

/** The dock's divider sits before this item. */
export const DOCK_DIVIDER_BEFORE = "/search";

/** Add entry: a link to the batch page until the Add dialog exists (#338). */
export const ADD_ITEM: NavItem = { path: "/add", label: "Add", Icon: CirclePlus };

/** Pages reached from the account menu rather than the dock. */
export const SETTINGS_PATH = "/settings";
export const IMPORT_PATH = "/import";
/** Export lives in Settings › Data (#258); the old `/export` redirects there. */
export const EXPORT_PATH = "/settings/data";
export const ADMIN_PATH = "/admin";
