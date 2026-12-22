import { Link } from "react-router";
import { SectionCard } from "@/components/SectionCard";
import { DangerZone } from "./DangerZone";
import { ExportCard } from "./ExportCard";

/**
 * Settings › Data: export, a link to Import (§6.14; import and its history live there) and the danger zone.
 * @returns The cards.
 */
export function DataSection() {
  return (
    <div className="flex flex-col gap-5">
      <ExportCard />
      <SectionCard title="Import" description="Bring past years in from an Excel file. Nothing is saved until you review and start it.">
        <Link to="/import" className="text-sm font-semibold text-link underline-offset-4 hover:underline">
          Open Import
        </Link>
      </SectionCard>
      <DangerZone />
    </div>
  );
}
