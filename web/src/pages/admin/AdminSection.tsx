import type { ReactNode } from "react";
import { LoadError } from "@/components/LoadError";
import { StatusLine } from "@/components/StatusLine";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { errorMessage, useAdminStatus } from "../../api";
import { UsersSection } from "./UsersSection";
import {
  formatBytes,
  formatDateTime,
  formatUptime,
  KIND_LABEL,
  statusLabel,
} from "./format";

/**
 * Settings › Admin (root §6.12): app status tiles, then the accounts.
 * @returns The section.
 */
export function AdminSection() {
  return (
    <>
      <StatusTiles />
      <UsersSection />
      <p className="m-0 text-sm text-muted-foreground">
        Admins can't see anyone's spending. This list shows account details
        only.
      </p>
    </>
  );
}

/**
 * The API, database and backup tiles, read from the admin status.
 * @returns The tiles, or a loading or error line.
 */
function StatusTiles() {
  const status = useAdminStatus();
  if (status.isPending) return <StatusLine>Loading status…</StatusLine>;
  if (status.isError)
    return (
      <LoadError
        message={errorMessage(status.error)}
        onRetry={() => void status.refetch()}
      />
    );
  const s = status.data;
  const last = s.backups.last_run;
  const nextRun = [
    s.backups.next_weekly_at,
    s.backups.next_monthly_at,
  ].sort()[0];

  return (
    <section aria-label="App status" className="flex flex-wrap gap-4">
      <Tile title="API server" tone="ok" value="Running">
        <Line label="Version" value={s.version} />
        <Line label="Uptime" value={formatUptime(s.uptime_seconds)} />
      </Tile>
      <Tile title="Database" value={formatBytes(s.database.size_bytes)}>
        <Line
          label="Last write"
          value={
            s.database.last_write_at
              ? formatDateTime(s.database.last_write_at)
              : "No data yet"
          }
        />
      </Tile>
      <Tile
        title="Backups"
        tone={last?.status === "failed" ? "bad" : undefined}
        value={
          last
            ? `${KIND_LABEL[last.kind]} · ${statusLabel(last.status)}`
            : "No backups yet"
        }
      >
        <Line
          label="Last run"
          value={
            last ? formatDateTime(last.finished_at ?? last.started_at) : "—"
          }
        />
        <Line label="Next run" value={formatDateTime(nextRun)} />
        <Line
          label="Retention"
          value={`${s.backups.retention.weekly} weekly, ${s.backups.retention.monthly} monthly`}
        />
      </Tile>
    </section>
  );
}

/**
 * One status tile. The dot is decorative; `value` says the same.
 * @param props - The title, the main figure, the dot's tone (none by default) and the lines below.
 * @returns The tile.
 */
function Tile({
  title,
  value,
  tone,
  children,
}: {
  title: string;
  value: string;
  tone?: "ok" | "bad";
  children: ReactNode;
}) {
  return (
    <Card className="min-w-[220px] flex-1 gap-2 px-5 py-[18px]">
      <h2 className="m-0 text-[13px] font-semibold text-muted-foreground">
        {title}
      </h2>
      <p
        className={cn(
          "m-0 flex items-center gap-2 text-xl leading-tight font-bold tracking-[-0.01em]",
          tone === "bad" && "text-danger-alert-foreground",
        )}
      >
        {tone && (
          <span
            aria-hidden="true"
            className={cn(
              "size-2.5 flex-none rounded-full",
              tone === "ok" ? "bg-status" : "bg-destructive",
            )}
          />
        )}
        {value}
      </p>
      <dl className="m-0 flex flex-col gap-1 text-[13px]">{children}</dl>
    </Card>
  );
}

/**
 * One label and value in a tile.
 * @param props - The two texts.
 * @returns The line.
 */
function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 text-right tabular-nums">{value}</dd>
    </div>
  );
}
