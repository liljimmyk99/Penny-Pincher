import { Download, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { useEffect, useState } from "react";
import { LoadError } from "@/components/LoadError";
import { SectionCard } from "@/components/SectionCard";
import { StatusLine } from "@/components/StatusLine";
import { edgeColumns } from "@/components/tableStyles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  errorMessage,
  useAdminStatus,
  useBackupEvents,
  useBackups,
  useDownloadBackup,
  useStartBackup,
} from "../../api";
import { toast } from "../../lib/toast";
import { BackupProgress } from "./BackupProgress";
import {
  formatBytes,
  formatDateTime,
  KIND_LABEL,
  STATUS_BADGE,
  statusLabel,
  VERIFICATION,
} from "./format";

const VERIFICATION_ICON = {
  verified: ShieldCheck,
  failed: ShieldAlert,
  none: ShieldQuestion,
};

/**
 * The badge for a backup file's check.
 * @param props - The result, "none" when it was never checked.
 * @returns The badge.
 */
function Verification({ result }: { result: keyof typeof VERIFICATION }) {
  const Icon = VERIFICATION_ICON[result];
  return (
    <Badge variant={VERIFICATION[result].badge}>
      <Icon aria-hidden="true" />
      {VERIFICATION[result].label}
    </Badge>
  );
}

/**
 * Settings › Backups (root §6.12).
 * It has "Back up now", the live progress of the running backup and the list of snapshots with
 * their downloads.
 * @returns The section.
 */
export function BackupsSection() {
  const backups = useBackups();
  const start = useStartBackup();
  const download = useDownloadBackup();
  const [watching, setWatching] = useState<string | null>(null);
  const events = useBackupEvents(watching);
  const list = backups.data;
  const schedule = useAdminStatus().data?.backups;

  // On load (or when a scheduled backup starts), follow whatever the list shows
  // as running, so a reload picks the progress back up. (State adjusted during
  // render, React's pattern for deriving from changed data.)
  const runningInList = list?.find((b) => b.status === "running");
  const shownFinished =
    events.backup !== null && events.backup.status !== "running";
  if (
    runningInList &&
    (watching === null || (shownFinished && runningInList.id !== watching))
  ) {
    setWatching(runningInList.id);
  }

  // The stream is preferred; if it drops, the slow list poll takes over. A
  // finished backup gets a new id, so it is also matched by kind and start time.
  const watchedStart = events.backup ?? list?.find((b) => b.id === watching);
  const fromList = watching
    ? (list?.find((b) => b.id === watching) ??
      (watchedStart &&
        list?.find(
          (b) =>
            b.kind === watchedStart.kind &&
            b.started_at === watchedStart.started_at,
        )))
    : undefined;
  const current = events.dropped
    ? (fromList ?? events.backup)
    : (events.backup ?? fromList);

  // Confirm with a toast once the watched backup finishes.
  const finished =
    current && current.status !== "running" ? current.status : null;
  useEffect(() => {
    if (!finished) return;
    if (finished === "succeeded") toast("Backup finished");
    else toast.error("Backup failed");
  }, [finished, watching]);

  /** Starts a manual backup and follows it. A failure shows under the progress. */
  async function backUpNow() {
    download.reset();
    try {
      const started = await start.mutateAsync();
      setWatching(started.id);
      toast("Backup started");
    } catch {
      // Shown below from start.error.
    }
  }

  const error = start.isError
    ? start.error
    : download.isError
      ? download.error
      : null;
  const running =
    start.isPending ||
    current?.status === "running" ||
    backups.data?.some((b) => b.status === "running") === true;

  return (
    <SectionCard
      title="Backups"
      description="Encrypted snapshots. They can only be opened with the offline private key."
      action={
        <Button
          type="button"
          disabled={running}
          onClick={() => void backUpNow()}
        >
          {running ? "Backing up…" : "Back up now"}
        </Button>
      }
      flush
    >
      {schedule && (
        <p className="m-0 px-5 text-[13px] text-muted-foreground">
          {schedule.schedule}. Keeps the last {schedule.retention.weekly} weekly
          and {schedule.retention.monthly} monthly.
          {schedule.last_run &&
            ` Last backup: ${KIND_LABEL[schedule.last_run.kind]}, ${statusLabel(schedule.last_run.status).toLowerCase()}, ${formatDateTime(schedule.last_run.finished_at ?? schedule.last_run.started_at)}.`}
        </p>
      )}
      {current && <BackupProgress backup={current} />}
      {error && (
        <div className="px-5">
          <LoadError message={errorMessage(error)} />
        </div>
      )}
      {backups.isPending ? (
        <StatusLine inset>Loading backups…</StatusLine>
      ) : backups.isError ? (
        <div className="px-5">
          <LoadError
            message={errorMessage(backups.error)}
            onRetry={() => void backups.refetch()}
          />
        </div>
      ) : backups.data.length === 0 ? (
        <StatusLine inset>No backups yet.</StatusLine>
      ) : (
        <Table className={edgeColumns}>
          <TableCaption className="sr-only">
            Backup snapshots, newest first
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Type</TableHead>
              <TableHead scope="col">Started</TableHead>
              <TableHead scope="col">Status</TableHead>
              <TableHead scope="col" numeric>
                Size
              </TableHead>
              <TableHead scope="col">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {backups.data.map((b) => (
              <TableRow key={b.id}>
                <TableHead
                  scope="row"
                  className="font-semibold text-foreground"
                >
                  {KIND_LABEL[b.kind]}
                </TableHead>
                <TableCell className="tabular-nums">
                  {formatDateTime(b.started_at)}
                </TableCell>
                <TableCell>
                  <span className="flex flex-col items-start gap-1">
                    <Badge variant={STATUS_BADGE[b.status]}>
                      {statusLabel(b.status)}
                    </Badge>
                    {(b.status === "succeeded" || b.verification) && (
                      <Verification result={b.verification ?? "none"} />
                    )}
                    {b.status === "succeeded" &&
                      (b.host_path ?? b.location) && (
                        <span className="text-xs break-all whitespace-normal text-muted-foreground">
                          Location: {b.host_path ?? b.location}
                        </span>
                      )}
                    {b.error_message && (
                      <span className="text-xs whitespace-normal text-muted-foreground">
                        {b.error_message}
                      </span>
                    )}
                  </span>
                </TableCell>
                <TableCell numeric>
                  {b.size_bytes === null ? "—" : formatBytes(b.size_bytes)}
                </TableCell>
                <TableCell className="text-right">
                  {b.status === "succeeded" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={download.isPending}
                      aria-label={`Download ${KIND_LABEL[b.kind].toLowerCase()} backup from ${formatDateTime(b.started_at)}`}
                      onClick={() => download.mutate(b)}
                    >
                      <Download aria-hidden="true" />
                      Download
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}
