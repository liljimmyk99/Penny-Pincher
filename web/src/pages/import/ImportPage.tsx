import { useState } from "react";
import { errorMessage, useImport, useImports } from "../../api";
import { LoadError } from "@/components/LoadError";
import { StatusLine } from "@/components/StatusLine";
import { Page } from "../Page";
import { FinishedStage } from "./FinishedStage";
import { ImportHistory } from "./ImportHistory";
import { ImportingStage } from "./ImportingStage";
import { ReviewStage } from "./ReviewStage";
import { StepIndicator } from "./StepIndicator";
import { UploadStage } from "./UploadStage";

/**
 * Import past years from Excel (root §6.14). The stage follows the server's
 * import status, so a reload resumes a review or a running import.
 * @returns The page. The history is hidden during a review and while an import runs.
 */
export function ImportPage() {
  const imports = useImports();
  // undefined = not decided yet; null = start fresh. The first answer from the
  // server (a running or in-review import) is latched, so the page doesn't jump
  // back to the upload stage when that import finishes.
  const [currentId, setCurrentId] = useState<string | null | undefined>(undefined);
  if (currentId === undefined && imports.data) {
    const open = imports.data.find((i) => i.status === "running") ?? imports.data.find((i) => i.status === "review");
    setCurrentId(open?.id ?? null);
  }

  const current = useImport(currentId ?? null);
  const record = currentId ? current.data : undefined;

  let step = 0;
  let body;
  if (currentId === undefined || (currentId !== null && !record)) {
    body = current.isError ? (
      <LoadError message={errorMessage(current.error)} onRetry={() => void current.refetch()} />
    ) : (
      <StatusLine>Loading…</StatusLine>
    );
  } else if (record?.status === "review") {
    step = 1;
    body = (
      <ReviewStage
        record={record}
        onDiscarded={() => setCurrentId(null)}
        onReplaced={(next) => setCurrentId(next.id)}
        onStarted={() => undefined}
      />
    );
  } else if (record?.status === "running") {
    step = 2;
    body = <ImportingStage record={record} />;
  } else if (record && ["completed", "cancelled", "failed"].includes(record.status)) {
    step = 2;
    body = <FinishedStage record={record} onAnother={() => setCurrentId(null)} />;
  } else {
    body = <UploadStage onUploaded={(next) => setCurrentId(next.id)} />;
  }

  const showHistory = step === 0 || (step === 2 && record?.status !== "running");
  return (
    <Page title="Import">
      <StepIndicator current={step} />
      {body}
      {showHistory && <ImportHistory />}
    </Page>
  );
}
