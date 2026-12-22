import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { adminStatusQueryKey, backupsQueryKey } from "./admin";
import { useApi } from "./context";
import { readSse } from "./importEvents";
import type { Schemas } from "./types";

type Backup = Schemas["Backup"];
type ApiClient = ReturnType<typeof useApi>;

export interface BackupStreamHandlers {
  onProgress: (backup: Backup) => void;
  /** The final backup. Its id may differ from the running one (`run-…` becomes the stored id). */
  onFinished: (backup: Backup) => void;
}

/**
 * Reads one backup's `/events` stream with `fetch` and a stream reader
 * (`EventSource` cannot send the bearer token). Resolves `true` after
 * `finished`, or `false` if the stream could not be opened or dropped first;
 * the caller then falls back to polling the backups list.
 * @param api - The API client.
 * @param id - The running backup's id.
 * @param handlers - Called for each `progress` event, and once for `finished`.
 * @param signal - Aborting it closes the stream; the result is then `false`.
 * @returns Whether the stream reached `finished`. It never rejects.
 */
export async function followBackup(
  api: ApiClient,
  id: string,
  handlers: BackupStreamHandlers,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const { response } = await api.GET("/v1/admin/backups/{id}/events", {
      params: { path: { id } },
      parseAs: "stream",
      signal,
    });
    if (!response.ok || !response.body) return false;
    for await (const frame of readSse(response.body)) {
      if (frame.event === "progress") handlers.onProgress(JSON.parse(frame.data) as Backup);
      else if (frame.event === "finished") {
        handlers.onFinished(JSON.parse(frame.data) as Backup);
        return true;
      }
    }
  } catch {
    // Dropped or aborted.
  }
  return false;
}

export interface BackupEvents {
  /** The latest streamed state (running, then final), or null before the first event. */
  backup: Backup | null;
  /** The stream ended before `finished`: rely on the list poll. */
  dropped: boolean;
}

/**
 * Follows a backup's progress. On `finished`, swaps the final backup into the list and refreshes the status.
 * @param id - The backup to follow, or null to follow none. A change of id closes the old stream.
 * @returns The latest streamed backup and whether its stream dropped, for this id only.
 */
export function useBackupEvents(id: string | null): BackupEvents {
  const api = useApi();
  const qc = useQueryClient();
  const [state, setState] = useState<BackupEvents & { id: string | null }>({ id: null, backup: null, dropped: false });

  useEffect(() => {
    if (id === null) return;
    const controller = new AbortController();
    void followBackup(
      api,
      id,
      {
        onProgress: (backup) => setState({ id, backup, dropped: false }),
        onFinished: (backup) => {
          setState({ id, backup, dropped: false });
          qc.setQueryData<Backup[]>(backupsQueryKey, (list) =>
            list ? [backup, ...list.filter((b) => b.id !== id && b.id !== backup.id)] : list,
          );
          void qc.invalidateQueries({ queryKey: backupsQueryKey });
          void qc.invalidateQueries({ queryKey: adminStatusQueryKey });
        },
      },
      controller.signal,
    ).then((finished) => {
      if (!finished && !controller.signal.aborted) {
        setState((s) => ({ id, backup: s.id === id ? s.backup : null, dropped: true }));
        void qc.invalidateQueries({ queryKey: backupsQueryKey });
      }
    });
    return () => controller.abort();
  }, [api, qc, id]);

  return state.id === id ? { backup: state.backup, dropped: state.dropped } : { backup: null, dropped: false };
}
