import { SectionCard } from "../../components/SectionCard";
import { StatusLine } from "../../components/StatusLine";
import { CategoriesSettings } from "../categories/CategoriesPage";
import { AccountSection } from "./account/AccountSection";
import { LayoutSection } from "./LayoutSection";
import { findSection, type SettingsSectionId } from "./sections";
import { ServerSection } from "./ServerSection";

/** What each Settings section shows. Sections still to come show a short note. */
export function SectionContent({ id }: { id: SettingsSectionId }) {
  switch (id) {
    case "account":
      return <AccountSection />;
    case "layout":
      return <LayoutSection />;
    case "server":
      return <ServerSection />;
    case "categories":
      return <CategoriesSettings />;
    default:
      return (
        <SectionCard title={findSection(id)?.label ?? id}>
          <StatusLine live={false}>This section isn't built yet.</StatusLine>
        </SectionCard>
      );
  }
}
