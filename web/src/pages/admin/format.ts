/** Display helpers for the admin panel. Sizes are bytes; times are ISO instants. */
import type { Schemas } from "../../api";

const units = ["B", "KB", "MB", "GB", "TB"];

/**
 * 0 -> "0 B", 1536 -> "1.5 KB".
 * @param bytes - The size in bytes.
 * @returns The size in units of 1024, with one decimal below 10 (never for plain bytes).
 */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const text = unit === 0 || value >= 10 ? Math.round(value).toString() : value.toFixed(1);
  return `${text} ${units[unit]}`;
}

/**
 * 90061 -> "1d 1h", 3700 -> "1h 1m", 42 -> "42s".
 * @param seconds - Whole seconds.
 * @returns The two largest units, or only one below an hour.
 */
export function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${seconds}s`;
}

/** An ISO instant in the viewer's time zone and date format, e.g. "11/06/2026, 3:04 PM". */
export { formatDateTime } from "../../lib/format";

/**
 * Elapsed or total time: 5 -> "0:05", 125 -> "2:05", 3725 -> "1:02:05".
 * @param seconds - The time in seconds. Fractions are cut off, and a negative time is 0.
 * @returns Minutes and seconds, with hours in front from one hour on.
 */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const KIND_LABEL: Record<Schemas["Backup"]["kind"], string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  manual: "Manual",
};

export const STATUS_BADGE = {
  succeeded: "income",
  failed: "destructive",
  running: "secondary",
} as const satisfies Record<Schemas["Backup"]["status"], string>;

/**
 * A backup's status in words.
 * @param status - The status from the API.
 * @returns The label.
 */
export function statusLabel(status: Schemas["Backup"]["status"]): string {
  return status === "succeeded" ? "Succeeded" : status === "failed" ? "Failed" : "Running";
}

/** The check of a stored backup file (#354); "none" is one that was never checked. */
export const VERIFICATION = {
  verified: { label: "Verified", badge: "status" },
  failed: { label: "Check failed", badge: "destructive" },
  none: { label: "Not checked", badge: "secondary" },
} as const;
