import { SectionCard } from "../../components/SectionCard";
import { StatusLine } from "../../components/StatusLine";
import { CategoriesSettings } from "../categories/CategoriesPage";
import { findSection, type SettingsSectionId } from "./sections";

/** What each Settings section shows. Sections still to come show a short note. */
export function SectionContent({ id }: { id: SettingsSectionId }) {
  switch (id) {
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
