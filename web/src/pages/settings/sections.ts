import {
  Database,
  LayoutTemplate,
  PanelLeft,
  Server,
  SlidersHorizontal,
  Store,
  Tags,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type SettingsSectionId =
  | "account"
  | "preferences"
  | "categories"
  | "merchants"
  | "templates"
  | "data"
  | "layout"
  | "server";

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  Icon: LucideIcon;
  /** The phone list's group heading (Settings · mobile board). */
  group: "You" | "Your lists" | "Data & server";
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
  { id: "categories", label: "Categories & income", Icon: Tags, group: "Your lists", hint: "Expense categories and income sources" },
  { id: "merchants", label: "Merchants", Icon: Store, group: "Your lists", hint: "Rename and merge spellings" },
  { id: "templates", label: "Templates", Icon: LayoutTemplate, group: "Your lists", hint: "Default, rename, delete" },
  { id: "data", label: "Data", Icon: Database, group: "Data & server", hint: "Export and delete all data" },
  { id: "layout", label: "Layout", Icon: PanelLeft, group: "You", hint: "Start with nav collapsed" },
  { id: "server", label: "Server", Icon: Server, group: "Data & server", hint: "Connection and versions" },
];

export const PHONE_GROUPS = ["You", "Your lists", "Data & server"] as const;

export function findSection(id: string | undefined): SettingsSection | undefined {
  return SETTINGS_SECTIONS.find((s) => s.id === id);
}

export const settingsPath = (id: SettingsSectionId) => `/settings/${id}`;
