import {
  Calendar,
  ChartColumn,
  CirclePlus,
  LayoutDashboard,
  List,
  Search,
  Settings,
  ShieldCheck,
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

/** Add entry: opens the Add entry dialog (#338); the batch page `/add` is reached from inside it. */
export const ADD_ITEM: NavItem = { path: "/add", label: "Add", Icon: CirclePlus };

/** Pages reached from the account menu rather than the dock. */
export const SETTINGS_PATH = "/settings";
export const IMPORT_PATH = "/import";
/** Export lives in Settings › Data (#258); the old `/export` redirects there. */
export const EXPORT_PATH = "/settings/data";
/** Admin lives in Settings (#346); the old `/admin` redirects here. */
export const ADMIN_PATH = "/settings/admin";

/** The phone tab bar's own tabs; Add sits in the middle and More last (#335). */
export const MORE_PATH = "/more";
export const TAB_ITEMS: readonly NavItem[] = NAV_ITEMS.filter(({ path }) =>
  ["/summary", "/transactions", "/trends"].includes(path),
);

export interface MoreItem extends NavItem {
  subtitle: string;
  adminOnly?: boolean;
}

/** The More list's groups (web/AGENTS.md "Layout and navigation"). */
export const MORE_GROUPS: readonly { title: string; items: readonly MoreItem[] }[] = [
  {
    title: "Look back",
    items: [{ path: "/yearly", label: "Yearly", Icon: Calendar, subtitle: "Totals and averages for a year" }],
  },
  {
    title: "Find and bring in",
    items: [
      { path: "/search", label: "Search", Icon: Search, subtitle: "Find and edit entries" },
      { path: "/import", label: "Import", Icon: Upload, subtitle: "Bring in past years from Excel" },
    ],
  },
  {
    title: "Account",
    items: [
      { path: "/settings", label: "Settings", Icon: Settings, subtitle: "Preferences, categories and data" },
      { path: ADMIN_PATH, label: "Admin", Icon: ShieldCheck, subtitle: "Status, backups and users", adminOnly: true },
    ],
  },
];

/** Pages reached from More: the More tab stays active on them. */
export const MORE_PATHS: readonly string[] = [MORE_PATH, ...MORE_GROUPS.flatMap((g) => g.items.map((i) => i.path))];
