import { AdminSection } from "../admin/AdminSection";
import { BackupsSection } from "../admin/BackupsSection";
import { SectionCard } from "../../components/SectionCard";
import { StatusLine } from "../../components/StatusLine";
import { CategoriesSettings } from "./categories/CategoriesSection";
import { AccountSection } from "./account/AccountSection";
import { DataSection } from "./data/DataSection";
import { MerchantsSection } from "./merchants/MerchantsSection";
import { PreferencesSection } from "./PreferencesSection";
import { findSection, type SettingsSectionId } from "./sections";
import { ShortcutsSection } from "./ShortcutsSection";
import { ServerSection } from "./ServerSection";
import { TemplatesSection } from "./templates/TemplatesSection";

/**
 * What each Settings section shows. Sections still to come show a short note.
 * @param props - The section's id.
 * @returns The section's cards.
 */
export function SectionContent({ id }: { id: SettingsSectionId }) {
  switch (id) {
    case "account":
      return <AccountSection />;
    case "preferences":
      return <PreferencesSection />;
    case "shortcuts":
      return <ShortcutsSection />;
    case "server":
      return <ServerSection />;
    case "categories":
      return <CategoriesSettings />;
    case "merchants":
      return <MerchantsSection />;
    case "templates":
      return <TemplatesSection />;
    case "admin":
      return <AdminSection />;
    case "backups":
      return <BackupsSection />;
    case "data":
      return <DataSection />;
    default:
      return (
        <SectionCard title={findSection(id)?.label ?? id}>
          <StatusLine live={false}>This section isn't built yet.</StatusLine>
        </SectionCard>
      );
  }
}
