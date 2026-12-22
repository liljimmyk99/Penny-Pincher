import {
  Database,
  HardDriveDownload,
  Keyboard,
  LayoutTemplate,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Tags,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type SettingsSectionId =
  | "account"
  | "preferences"
  | "shortcuts"
  | "categories"
  | "merchants"
  | "templates"
  | "data"
  | "server"
  | "admin"
  | "backups";

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  Icon: LucideIcon;
  /** The phone list's group heading (Settings · mobile board). */
  group: "You" | "Your lists" | "Data & server" | "Admin";
  /** Only admins see it; members get "Page not found" (root §6.12). */
  adminOnly?: boolean;
  /** The phone list's second line. */
  hint: string;
}

/**
 * Settings' sections in the desktop nav's order (root AGENTS.md §6.15, the V2
 * Settings boards). The Mac app section is Mac only, so the web has none.
 */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: "account", label: "Account", Icon: UserRound, group: "You", hint: "Profile, password, sessions" },
  { id: "preferences", label: "Preferences", Icon: SlidersHorizontal, group: "You", hint: "Currency, number and date formats" },
  { id: "shortcuts", label: "Keyboard shortcuts", Icon: Keyboard, group: "You", hint: "What each key does, and on or off" },
  { id: "categories", label: "Categories & income", Icon: Tags, group: "Your lists", hint: "Expense categories and income sources" },
  { id: "merchants", label: "Merchants", Icon: Store, group: "Your lists", hint: "Rename and merge spellings" },
  { id: "templates", label: "Templates", Icon: LayoutTemplate, group: "Your lists", hint: "Default, rename, delete" },
  { id: "data", label: "Data", Icon: Database, group: "Data & server", hint: "Export and delete all data" },
  { id: "server", label: "Server", Icon: Server, group: "Data & server", hint: "Connection and versions" },
  { id: "admin", label: "Admin", Icon: ShieldCheck, group: "Admin", hint: "Status and accounts", adminOnly: true },
  { id: "backups", label: "Backups", Icon: HardDriveDownload, group: "Admin", hint: "Encrypted snapshots", adminOnly: true },
];

export const PHONE_GROUPS = ["You", "Your lists", "Data & server", "Admin"] as const;

/**
 * Finds a section by the id in the address.
 * @param id - The id, if there is one.
 * @returns The section, or undefined when no section has it.
 */
export function findSection(id: string | undefined): SettingsSection | undefined {
  return SETTINGS_SECTIONS.find((s) => s.id === id);
}

/**
 * A section's address.
 * @param id - The section's id.
 * @returns The path.
 */
export const settingsPath = (id: SettingsSectionId) => `/settings/${id}`;
