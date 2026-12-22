/**
 * The web app's API layer. Types come from `schema.gen.ts`, generated from
 * `api/openapi.yaml` with `npm run gen:api`; never edit that file or hand-write
 * request/response types.
 */
export type { Schemas } from "./types";
export { ApiProvider } from "./ApiProvider";
export { createApiClient, unwrap, type ApiClient, type TokenGetter } from "./client";
export { useApi } from "./context";
export {
  ApiError,
  errorMessage,
  fieldErrors,
  isSessionError,
  type ApiErrorCode,
  type ServerErrorCode,
} from "./errors";
export {
  adminStatusQueryKey,
  adminUsersQueryKey,
  useAddUser,
  useResetUserPassword,
  useAdminUsers,
  backupsQueryKey,
  useAdminStatus,
  useBackups,
  useDownloadBackup,
  useStartBackup,
} from "./admin";
export { useExportData, type ExportFormat, type ExportInput } from "./export";
export {
  importEditsQueryKey,
  importQueryKey,
  importRowsQueryKey,
  importsQueryKey,
  REVIEW_PAGE_SIZE,
  useAllImportRows,
  useImportEdits,
  useImportReviewActions,
  useImportRows,
  type ImportEditHistory,
  type ImportEditResult,
  type ImportReviewRow,
  type ImportRowChanges,
  type ImportRowFilter,
  type ImportRowTarget,
  useDownloadImportProblems,
  useDownloadImportTemplate,
  useImport,
  useImportMutations,
  useImports,
  useRunningImports,
  type ImportRecord,
  type ImportSummary,
} from "./imports";
export { followBackup, useBackupEvents, type BackupEvents } from "./backupEvents";
export { followImport, refreshAfterImport, useImportProgress, readSse, type ImportProgress } from "./importEvents";
export {
  bulkEditsQueryKey,
  SEARCH_PAGE_SIZE,
  searchQueryKey,
  useBulkDeletePreview,
  useBulkEditActions,
  useBulkEdits,
  useSearch,
  useSimilarMerchants,
  type BulkEditChanges,
  type BulkEditHistory,
  type BulkEditResult,
  type BulkEditTarget,
  type BulkEditUndoResult,
  type SearchEntry,
  type SearchFilter,
  type SearchSort,
  type SearchResult,
} from "./search";
export { useMe, meQueryKey } from "./me";
export { labelsQueryKey, useLabels, useLabelMutations } from "./labels";
export { createQueryClient } from "./queryClient";
export {
  categoriesQueryKey,
  categoryStatsQueryKey,
  incomeSourcesQueryKey,
  incomeSourceStatsQueryKey,
  useCategories,
  useCategoryMutations,
  useCategoryStats,
  useIncomeSourceMutations,
  useIncomeSources,
  useIncomeSourceStats,
} from "./manage";
export { monthlySummaryQueryKey, useMonthlySummary, useYearlySummary, yearlySummaryQueryKey } from "./summaries";
export { templateAppliesQueryKey, useMonthMutations, useTemplateApplies, type ApplyTemplateInput } from "./months";
export {
  templateQueryKey,
  templatesQueryKey,
  useTemplate,
  useTemplateItemMutations,
  useTemplateMutations,
  useTemplates,
} from "./templates";
export {
  expenseQueryKey,
  exactMerchant,
  expensesBetweenQueryKey,
  findMerchant,
  merchantSearchQueryKey,
  monthExpensesQuery,
  monthExpensesQueryKey,
  monthIncomeQuery,
  monthIncomeQueryKey,
  sameMerchantName,
  useAllMerchants,
  useEntryMutations,
  useExpensesBetween,
  useExpensesById,
  useMerchantEntries,
  useMerchantExpenses,
  useMerchantSearch,
  useMonthExpenses,
  useMonthIncome,
} from "./entries";
export {
  categoryTrendsQueryKey,
  customTrendQueryKey,
  savedTrendsQueryKey,
  useCategoryCounts,
  useCategoryTrends,
  useCustomTrend,
  useSavedTrendMutations,
  useSavedTrends,
  type TrendRange,
} from "./trends";
export {
  DEFAULT_PREFERENCES,
  healthQueryKey,
  merchantListQueryKey,
  preferencesQueryKey,
  sessionsQueryKey,
  useDeleteAllData,
  useHealth,
  useMerchantList,
  useMerchantMutations,
  useMerchantSuggestions,
  usePreferences,
  useRevokeSessions,
  useSessions,
  useUpdateMe,
  useUpdatePreferences,
} from "./settings";
