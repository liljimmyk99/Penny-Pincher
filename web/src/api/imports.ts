import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { filenameFrom, saveBlob } from "../lib/download";
import { unwrap } from "./client";
import { useApi } from "./context";
import { ApiError } from "./errors";
import { meQueryKey } from "./me";
import type { Schemas } from "./types";

export type ImportRecord = Schemas["Import"];
export type ImportSummary = Schemas["ImportSummary"];

export type ImportReviewRow = Schemas["ImportReviewRow"];
export type ImportRowTarget = Schemas["ImportRowTarget"];
export type ImportRowChanges = Schemas["ImportRowChanges"];
export type ImportRowFilter = Schemas["ImportRowFilter"];
export type ImportEditResult = Schemas["ImportEditResult"];
export type ImportEditHistory = Schemas["ImportEditHistory"];

export const importsQueryKey = ["/v1/imports"] as const;
/**
 * Cache key for one import. The rows, edits and the list sit under or beside it.
 * @param id - The import's id.
 * @returns The query key.
 */
export const importQueryKey = (id: string) => ["/v1/imports", id] as const;

/**
 * Imports change every total, so refetch everything except the signed-in user.
 * @param qc - The query cache.
 * @returns Resolves when the active queries have refetched.
 */
export function invalidateAllData(qc: QueryClient) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
}

/**
 * The import history, newest first (includes imports still in review).
 * @returns The imports query, holding the list.
 */
export function useImports() {
  const api = useApi();
  return useQuery<ImportSummary[]>({
    queryKey: importsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/imports", { signal }))).items,
  });
}

/**
 * Imports that are running now. The app-wide banner checks this on load.
 * @returns The imports query, holding only those with status `running`.
 */
export function useRunningImports() {
  const api = useApi();
  return useQuery<ImportSummary[]>({
    queryKey: [...importsQueryKey, "running"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.GET("/v1/imports", { params: { query: { status: "running" } }, signal }))).items,
  });
}

/**
 * One import with its counts, problems and status.
 * @param id - The import's id, or null to fetch nothing.
 * @returns The import query.
 */
export function useImport(id: string | null) {
  const api = useApi();
  return useQuery<ImportRecord>({
    queryKey: importQueryKey(id ?? ""),
    enabled: id !== null,
    queryFn: ({ signal }) => unwrap(api.GET("/v1/imports/{id}", { params: { path: { id: id! } }, signal })),
  });
}

/**
 * Downloads a blob response through the authenticated client.
 * Saves it under the server's file name. Failures throw `ApiError`.
 * @param call - Makes the request, with `parseAs: "blob"`.
 * @param fallbackName - The file name when the server doesn't send one.
 * @returns The saved file's name.
 */
async function downloadBlob(
  call: () => Promise<{ data?: unknown; error?: unknown; response: Response }>,
  fallbackName: string,
): Promise<string> {
  let result;
  try {
    result = await call();
  } catch (err) {
    throw ApiError.network(err);
  }
  if (!result.response.ok || result.error !== undefined) {
    throw ApiError.fromResponse(result.response.status, result.error, result.response.headers);
  }
  const name = filenameFrom(result.response.headers.get("Content-Disposition")) ?? fallbackName;
  saveBlob(result.data as Blob, name);
  return name;
}

/**
 * Downloads the blank Excel template, with the user's categories and sources in its dropdowns.
 * @returns The mutation; it takes no input and resolves to the saved file's name.
 */
export function useDownloadImportTemplate() {
  const api = useApi();
  return useMutation<string, Error, void>({
    mutationFn: () =>
      downloadBlob(() => api.GET("/v1/imports/template", { parseAs: "blob" }), "penny-pincher-import-template.xlsx"),
  });
}

/**
 * Downloads the rows that can't be imported as an Excel file, with a Problem column.
 * @returns The mutation; its input is the import's id, and it resolves to the saved file's name.
 */
export function useDownloadImportProblems() {
  const api = useApi();
  return useMutation<string, Error, string>({
    mutationFn: (id) =>
      downloadBlob(
        () => api.GET("/v1/imports/{id}/problems", { params: { path: { id } }, parseAs: "blob" }),
        "penny-pincher-import-problems.xlsx",
      ),
  });
}

/**
 * The steps of an import: upload a file for review, start it, discard the review, cancel a running
 * one, undo a finished one. Upload, start and discard refetch the imports; cancel and undo remove
 * entries, so they refetch everything except the signed-in user.
 * @returns One mutation per step. `upload` takes the file, the others the import's id.
 */
export function useImportMutations() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches the import history and everything cached under it.
   * @returns Resolves when the active queries have refetched.
   */
  const refreshImports = () => qc.invalidateQueries({ queryKey: importsQueryKey });

  const upload = useMutation<ImportRecord, Error, File>({
    mutationFn: (file) =>
      unwrap(
        api.POST("/v1/imports", {
          // The generated body type is `{ file: string }`; the wire format is multipart.
          body: { file: file as unknown as string },
          bodySerializer: () => {
            const form = new FormData();
            form.append("file", file, file.name);
            return form;
          },
        }),
      ),
    onSuccess: (record) => {
      qc.setQueryData(importQueryKey(record.id), record);
      return refreshImports();
    },
  });
  const start = useMutation<ImportRecord, Error, string>({
    mutationFn: (id) => unwrap(api.POST("/v1/imports/{id}/start", { params: { path: { id } } })),
    onSuccess: (record) => {
      qc.setQueryData(importQueryKey(record.id), record);
      return refreshImports();
    },
  });
  const discard = useMutation<void, Error, string>({
    mutationFn: async (id) => {
      await unwrap(api.DELETE("/v1/imports/{id}", { params: { path: { id } } }));
    },
    onSuccess: refreshImports,
  });
  const cancel = useMutation<ImportRecord, Error, string>({
    mutationFn: (id) => unwrap(api.POST("/v1/imports/{id}/cancel", { params: { path: { id } } })),
    onSuccess: (record) => {
      qc.setQueryData(importQueryKey(record.id), record);
      return invalidateAllData(qc);
    },
  });
  const undo = useMutation<ImportRecord, Error, string>({
    mutationFn: (id) => unwrap(api.POST("/v1/imports/{id}/undo", { params: { path: { id } } })),
    onSuccess: (record) => {
      qc.setQueryData(importQueryKey(record.id), record);
      return invalidateAllData(qc);
    },
  });
  return { upload, start, discard, cancel, undo };
}

export const REVIEW_PAGE_SIZE = 100;

/**
 * Cache key for one page of an import's review rows.
 * @param id - The import's id.
 * @param filter - Which rows are listed.
 * @param page - The page number, from 1.
 * @param pageSize - Rows per page.
 * @returns The query key.
 */
export const importRowsQueryKey = (id: string, filter: ImportRowFilter, page: number, pageSize: number) =>
  ["/v1/imports", id, "rows", filter, page, pageSize] as const;
/**
 * Cache key for an import's review edit history.
 * @param id - The import's id.
 * @returns The query key.
 */
export const importEditsQueryKey = (id: string) => ["/v1/imports", id, "edits"] as const;

export interface ImportRowsPage {
  items: ImportReviewRow[];
  page: number;
  page_size: number;
  total: number;
}

/**
 * One page of the review list (`status` review only). Keeps the old page while the next loads.
 * @param id - The import's id.
 * @param filter - Which rows to list.
 * @param page - The page number, from 1.
 * @param pageSize - Rows per page.
 * @param enabled - False fetches nothing.
 * @returns The rows query, holding the page and the filter's total.
 */
export function useImportRows(id: string, filter: ImportRowFilter, page: number, pageSize = REVIEW_PAGE_SIZE, enabled = true) {
  const api = useApi();
  return useQuery<ImportRowsPage>({
    enabled,
    queryKey: importRowsQueryKey(id, filter, page, pageSize),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/v1/imports/{id}/rows", {
          params: { path: { id }, query: { ...filter, page, page_size: pageSize } },
          signal,
        }),
      ),
  });
}

/**
 * Every row of a filter, fetched page by page (for Merchants to check).
 * @param id - The import's id.
 * @param filter - Which rows to list.
 * @param enabled - False fetches nothing.
 * @returns The rows query, holding every matching row.
 */
export function useAllImportRows(id: string, filter: ImportRowFilter, enabled = true) {
  const api = useApi();
  return useQuery<ImportReviewRow[]>({
    queryKey: ["/v1/imports", id, "rows", "all", filter] as const,
    enabled,
    queryFn: async ({ signal }) => {
      const out: ImportReviewRow[] = [];
      for (let page = 1; ; page++) {
        const res = await unwrap(
          api.GET("/v1/imports/{id}/rows", {
            params: { path: { id }, query: { ...filter, page, page_size: 200 } },
            signal,
          }),
        );
        out.push(...res.items);
        if (out.length >= res.total || res.items.length === 0) return out;
      }
    },
  });
}

/**
 * The review's edit history: what can be undone and redone.
 * @param id - The import's id.
 * @returns The history query.
 */
export function useImportEdits(id: string) {
  const api = useApi();
  return useQuery<ImportEditHistory>({
    queryKey: importEditsQueryKey(id),
    queryFn: ({ signal }) => unwrap(api.GET("/v1/imports/{id}/edits", { params: { path: { id } }, signal })),
  });
}

/**
 * Edit, skip, restore, revert, undo and redo. Each result updates the cached import, history and rows.
 * The rows, the import and the import list are then refetched. Nothing here saves an entry; only
 * starting the import does.
 * @param id - The import's id. It must be in `review`.
 * @returns One mutation per action. `edit` takes the target rows and the changes; `skip`, `restore`
 *   and `revert` take the target rows; `undo` and `redo` take nothing.
 */
export function useImportReviewActions(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Writes an edit's result to the cache and refetches what else it changed.
   * @param result - The server's answer: the import's new counts and the new history.
   * @returns Resolves when the active queries have refetched.
   */
  const apply = (result: ImportEditResult) => {
    qc.setQueryData<ImportRecord>(importQueryKey(id), (old) => (old ? { ...old, ...result.import } : old));
    qc.setQueryData(importEditsQueryKey(id), result.history);
    // Rows (and the merchant list built from them) changed; the import's problem list too.
    return Promise.all([
      qc.invalidateQueries({ queryKey: ["/v1/imports", id, "rows"] }),
      qc.invalidateQueries({ queryKey: importQueryKey(id), exact: true }),
      qc.invalidateQueries({ queryKey: importsQueryKey, exact: true }),
    ]);
  };
  const path = { params: { path: { id } } };
  const edit = useMutation<ImportEditResult, Error, { target: ImportRowTarget; changes: ImportRowChanges }>({
    mutationFn: (body) => unwrap(api.POST("/v1/imports/{id}/rows/edit", { ...path, body })),
    onSuccess: apply,
  });
  const skip = useMutation<ImportEditResult, Error, ImportRowTarget>({
    mutationFn: (target) => unwrap(api.POST("/v1/imports/{id}/rows/skip", { ...path, body: { target } })),
    onSuccess: apply,
  });
  const restore = useMutation<ImportEditResult, Error, ImportRowTarget>({
    mutationFn: (target) => unwrap(api.POST("/v1/imports/{id}/rows/restore", { ...path, body: { target } })),
    onSuccess: apply,
  });
  const revert = useMutation<ImportEditResult, Error, ImportRowTarget>({
    mutationFn: (target) => unwrap(api.POST("/v1/imports/{id}/rows/revert", { ...path, body: { target } })),
    onSuccess: apply,
  });
  const undo = useMutation<ImportEditResult, Error, void>({
    mutationFn: () => unwrap(api.POST("/v1/imports/{id}/edits/undo", path)),
    onSuccess: apply,
  });
  const redo = useMutation<ImportEditResult, Error, void>({
    mutationFn: () => unwrap(api.POST("/v1/imports/{id}/edits/redo", path)),
    onSuccess: apply,
  });
  return { edit, skip, restore, revert, undo, redo };
}
