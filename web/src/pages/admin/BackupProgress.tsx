import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/lib/toast";
import type { Schemas } from "../../api";
import { formatBytes, formatElapsed } from "./format";

type Backup = Schemas["Backup"];

const PHASE_LABEL: Record<Schemas["BackupPhase"], string> = {
  snapshot: "Taking a snapshot",
  encrypt: "Encrypting",
  save: "Saving to the backup folder",
  upload: "Uploading",
  prune: "Removing old backups",
};

/**
 * Seconds since `startedAt`, ticking once a second while `running`.
 * @param startedAt - An ISO 8601 timestamp.
 * @param running - False stops the clock.
 * @returns Seconds, with a fraction; never below 0.
 */
function useElapsed(startedAt: string, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return Math.max(0, (now - Date.parse(startedAt)) / 1000);
}

/**
 * Live progress of one backup, then where it was saved (or why it failed).
 * @param props - The backup, as last streamed or listed.
 * @returns The running, failed or finished view.
 */
export function BackupProgress({ backup }: { backup: Backup }) {
  const running = backup.status === "running";
  const elapsed = useElapsed(backup.started_at, running);

  if (running) {
    const label = backup.phase ? PHASE_LABEL[backup.phase] : "Starting";
    const total = backup.bytes_total;
    const done = backup.bytes_done ?? 0;
    const value = total ? Math.min(100, Math.round((done / total) * 100)) : null;
    return (
      <section aria-label="Backup progress" className="mx-5 flex flex-col gap-2 rounded-lg border border-border bg-muted px-4 py-3">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span role="status" className="font-semibold">
            {label}…
          </span>
          <span className="text-muted-foreground tabular-nums">
            Elapsed <time>{formatElapsed(elapsed)}</time>
          </span>
        </div>
        <Progress
          aria-label={label}
          value={value}
          getValueLabel={total ? () => `${formatBytes(done)} of ${formatBytes(total)}` : undefined}
          className="data-[state=indeterminate]:animate-pulse"
        />
        {total ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatBytes(done)} of {formatBytes(total)}
          </span>
        ) : null}
      </section>
    );
  }

  if (backup.status === "failed") {
    return (
      <section
        aria-label="Backup result"
        role="alert"
        className="mx-5 flex flex-col gap-1 rounded-lg border border-danger-alert-border bg-danger-alert px-4 py-3 text-sm text-danger-alert-foreground"
      >
        <span className="font-semibold">Backup failed</span>
        {backup.error_message && <span>{backup.error_message}</span>}
      </section>
    );
  }

  const path = backup.host_path ?? backup.location;
  return (
    <section aria-label="Backup result" className="mx-5 flex flex-col gap-3 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
      <p role="status" className="m-0 font-semibold">
        Backup finished{backup.duration_ms !== null && ` in ${formatElapsed(backup.duration_ms / 1000)}`}
      </p>
      {path && (
        <CopyLine
          label="Saved to"
          text={path}
          note={backup.host_path === null ? "This path is inside the API container." : undefined}
        />
      )}
      {backup.copy_command && <CopyLine label="Copy it to your computer" text={backup.copy_command} />}
    </section>
  );
}

/**
 * A labelled line of text with a copy button. It confirms with a toast, and says so when the
 * browser refuses.
 * @param props - The label, the text to copy and an optional note under it.
 * @returns The line.
 */
function CopyLine({ label, text, note }: { label: string; text: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  /** Copies the text to the clipboard. */
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast("Copied");
    } catch {
      setCopied(false);
      toast.error("Couldn't copy. Select the text and copy it by hand.");
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 rounded-md bg-background px-2 py-1.5 font-mono text-[13px] break-all">{text}</code>
        <Button type="button" variant="outline" aria-label={`Copy: ${label}`} onClick={() => void copy()}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  );
}
