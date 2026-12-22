import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
import { invalidateData } from "./manage";
import type { Schemas } from "./types";

/** Spending labels (root AGENTS.md §6.18). */
export const labelsQueryKey = ["labels"] as const;

/**
 * The user's labels, oldest first.
 * @returns The labels query.
 */
export function useLabels() {
  const api = useApi();
  return useQuery<Schemas["Label"][]>({
    queryKey: labelsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/labels", { signal }))).items,
  });
}

/**
 * Add, rename and delete labels, and set an expense's labels. Each one refetches everything except
 * the signed-in user, since totals and lists carry labels.
 * @returns One mutation per action.
 */
export function useLabelMutations() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches what a label change can affect.
   * @returns Resolves when the active queries have refetched.
   */
  const onSuccess = () => invalidateData(qc);
  const create = useMutation({
    mutationFn: (name: string) => unwrap(api.POST("/v1/labels", { body: { name } })),
    onSuccess,
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(api.PATCH("/v1/labels/{id}", { params: { path: { id } }, body: { name } })),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/labels/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  const set = useMutation({
    mutationFn: ({ id, label_ids }: { id: string; label_ids: string[] }) =>
      unwrap(api.PUT("/v1/expenses/{id}/labels", { params: { path: { id } }, body: { label_ids } })),
    onSuccess,
  });
  return { create, rename, remove, set };
}
