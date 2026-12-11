import { Download, Upload } from "lucide-react";
import { Link } from "react-router";
import { ErrorAlert } from "@/components/LoadError";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { errorMessage, useDownloadImportTemplate } from "../../../api";
import { toast } from "../../../lib/toast";
import { IMPORT_PATH } from "../../../shell/navigation";

/** Settings › Data › Import (root §6.14): the template download and the way into the Import screen. */
export function ImportCard() {
  const template = useDownloadImportTemplate();
  return (
    <SectionCard
      title="Import"
      description="Fill in the template, upload it, review, then import. Max 10 MB."
      className="min-w-0 flex-[1_1_320px]"
    >
      <div className="flex flex-col gap-4">
        <ol className="m-0 pl-5 text-sm leading-[1.7]">
          <li>Download the Excel template (Expenses + Income tabs)</li>
          <li>Upload it, fix any flagged rows, import</li>
        </ol>
        {template.isError && <ErrorAlert>{errorMessage(template.error)}</ErrorAlert>}
        <div className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={template.isPending}
            onClick={() => template.mutate(undefined, { onSuccess: (name) => toast(`Downloaded ${name}`) })}
          >
            <Download aria-hidden="true" />
            Download template
          </Button>
          <Button asChild>
            <Link to={IMPORT_PATH}>
              <Upload aria-hidden="true" />
              Upload file
            </Link>
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
