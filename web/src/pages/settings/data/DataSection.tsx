import { DangerZone } from "./DangerZone";
import { ExportCard } from "./ExportCard";

/** Settings › Data (#258): export and the danger zone. Import has its own sidebar screen (#320). */
export function DataSection() {
  return (
    <div className="flex flex-col gap-5">
      <ExportCard />
      <DangerZone />
    </div>
  );
}
