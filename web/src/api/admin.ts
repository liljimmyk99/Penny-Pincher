import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./errors";
import { saveBlob } from "../lib/download";
import { unwrap } from "./client";
import { useApi } from "./context";
import type { Schemas } from "./types";

/** Admin-only status and backups (root AGENTS.md §6.12). Members get `403 admin_required`. */

export const adminStatusQueryKey = ["admin", "status"] as const;
export const backupsQueryKey = ["admin", "backups"] as const;
export const adminUsersQueryKey = ["admin", "users"] as const;

/**
 * How often the backups list refreshes while a backup is running. Progress
 * comes from the `/events` stream (backupEvents.ts); this slow poll is only the
 * fallback if the stream drops.
 */
const RUNNING_POLL_MS = 5000;

/**
 * API version, database size and the backup schedule (`GET /v1/admin/status`).
 * @returns The status query.
 */
export function useAdminStatus() {
  const api = useApi();
  return useQuery<Schemas["AdminStatus"]>({
    queryKey: adminStatusQueryKey,
    queryFn: ({ signal }) => unwrap(api.GET("/v1/admin/status", { signal })),
  });
}

/**
 * Newest first. Polls slowly while any backup is still running.
 * @returns The backups query, holding the list.
 */
export function useBackups() {
  const api = useApi();
  return useQuery<Schemas["Backup"][]>({
    queryKey: backupsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/admin/backups", { signal }))).items,
    refetchInterval: (query) =>
      query.state.data?.some((b) => b.status === "running") ? RUNNING_POLL_MS : false,
  });
}

/**
 * "Back up now": starts a manual backup; the list then shows it running.
 * Refetches the backups list and the admin status whether it worked or not.
 * @returns The mutation; it takes no input and resolves to the started backup.
 */
export function useStartBackup() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation<Schemas["Backup"]>({
    mutationFn: () => unwrap(api.POST("/v1/admin/backups")),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: backupsQueryKey });
      void queryClient.invalidateQueries({ queryKey: adminStatusQueryKey });
    },
  });
}

/**
 * Fetches the encrypted archive (with the bearer token) and hands it to the browser as a file.
 * The archive stays encrypted. It uses the server's file name, or one made from the backup's kind
 * and id. Failures throw `ApiError`.
 * @returns The mutation; its input is the backup to download.
 */
export function useDownloadBackup() {
  const api = useApi();
  return useMutation<void, Error, Schemas["Backup"]>({
    mutationFn: async (backup) => {
      let result;
      try {
        result = await api.GET("/v1/admin/backups/{id}/download", {
          params: { path: { id: backup.id } },
          parseAs: "blob",
        });
      } catch (err) {
        throw ApiError.network(err);
      }
      if (!result.response.ok || result.error !== undefined) {
        throw ApiError.fromResponse(result.response.status, result.error, result.response.headers);
      }
      const name =
        /filename="?([^";]+)"?/.exec(result.response.headers.get("Content-Disposition") ?? "")?.[1] ??
        `penny-pincher-${backup.kind}-${backup.id}.enc`;
      saveBlob(result.data as Blob, name);
    },
  });
}

/**
 * The app's users (database only; account details, never entries).
 * @returns The users query, holding the list.
 */
export function useAdminUsers() {
  const api = useApi();
  return useQuery<Schemas["AdminUser"][]>({
    queryKey: adminUsersQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/admin/users", { signal }))).items,
  });
}

/**
 * Adds a user with a username and initial password.
 * Refetches the users list on success.
 * @returns The mutation; its input is the new account, and it resolves to the added user.
 */
export function useAddUser() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation<Schemas["AdminUser"], Error, Schemas["NewAdminUser"]>({
    mutationFn: (body) => unwrap(api.POST("/v1/admin/users", { body })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: adminUsersQueryKey }),
  });
}

/**
 * Sets a user's password and signs them out everywhere (204, no body).
 * Refetches the users list on success.
 * @returns The mutation; its input is the user's id and the new password with its "must change"
 *   flag.
 */
export function useResetUserPassword() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation<void, Error, { id: string; body: Schemas["ResetPasswordRequest"] }>({
    mutationFn: ({ id, body }) =>
      unwrap(api.POST("/v1/admin/users/{id}/password", { params: { path: { id } }, body })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: adminUsersQueryKey }),
  });
}
