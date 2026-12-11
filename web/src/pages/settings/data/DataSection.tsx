import { ImportHistory } from "../../import/ImportHistory";
import { DangerZone } from "./DangerZone";
import { ExportCard } from "./ExportCard";
import { ImportCard } from "./ImportCard";

/** Settings › Data (#258): export, import, import history and the danger zone. */
export function DataSection() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-5">
        <ExportCard />
        <ImportCard />
      </div>
      <ImportHistory />
      <DangerZone />
    </div>
  );
}
