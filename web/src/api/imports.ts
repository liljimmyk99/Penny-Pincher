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
export const importQueryKey = (id: string) => ["/v1/imports", id] as const;

/** Imports change every total, so refetch everything except the signed-in user. */
export function invalidateAllData(qc: QueryClient) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
}

/** The import history, newest first (includes imports still in review). */
export function useImports() {
  const api = useApi();
  return useQuery<ImportSummary[]>({
    queryKey: importsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/imports", { signal }))).items,
  });
}

/** Imports that are running now. The app-wide banner checks this on load. */
export function useRunningImports() {
  const api = useApi();
  return useQuery<ImportSummary[]>({
    queryKey: [...importsQueryKey, "running"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.GET("/v1/imports", { params: { query: { status: "running" } }, signal }))).items,
  });
}

export function useImport(id: string | null) {
  const api = useApi();
  return useQuery<ImportRecord>({
    queryKey: importQueryKey(id ?? ""),
    enabled: id !== null,
    queryFn: ({ signal }) => unwrap(api.GET("/v1/imports/{id}", { params: { path: { id: id! } }, signal })),
  });
}

/** Downloads a blob response through the authenticated client. */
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

export function useDownloadImportTemplate() {
  const api = useApi();
  return useMutation<string, Error, void>({
    mutationFn: () =>
      downloadBlob(() => api.GET("/v1/imports/template", { parseAs: "blob" }), "penny-pincher-import-template.xlsx"),
  });
}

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

export function useImportMutations() {
  const api = useApi();
  const qc = useQueryClient();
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

export const importRowsQueryKey = (id: string, filter: ImportRowFilter, page: number, pageSize: number) =>
  ["/v1/imports", id, "rows", filter, page, pageSize] as const;
export const importEditsQueryKey = (id: string) => ["/v1/imports", id, "edits"] as const;

export interface ImportRowsPage {
  items: ImportReviewRow[];
  page: number;
  page_size: number;
  total: number;
}

/** One page of the review list (`status` review only). Keeps the old page while the next loads. */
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

/** Every row of a filter, fetched page by page (for Merchants to check). */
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

export function useImportEdits(id: string) {
  const api = useApi();
  return useQuery<ImportEditHistory>({
    queryKey: importEditsQueryKey(id),
    queryFn: ({ signal }) => unwrap(api.GET("/v1/imports/{id}/edits", { params: { path: { id } }, signal })),
  });
}

/** Edit, skip, restore, revert, undo and redo. Each result updates the cached import, history and rows. */
export function useImportReviewActions(id: string) {
  const api = useApi();
  const qc = useQueryClient();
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
