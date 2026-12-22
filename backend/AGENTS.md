# AGENTS.md — /backend

Read the root `AGENTS.md` first. This file adds rules specific to the Go API.

## Stack

- Go, SQLite in WAL mode, single API process
- REST/JSON implementing the spec in `/api`. The spec is the contract; change it first.
- Runs in Docker; the SQLite file lives on a mounted volume

## Layout

```
cmd/api/              main.go (wiring only) and the CLI: user, backup, migrate, healthcheck
internal/api/         code generated from /api/openapi.yaml (never edited)
internal/auth/        password hashing and the session token middleware
internal/backup/      snapshots: take, encrypt, store, verify, prune, restore
internal/clientip/    the client's address behind the proxy
internal/config/      settings from environment variables
internal/domain/      reserved for core types and rules (no HTTP, no SQL); only a package comment today
internal/http/        handlers, routing, request limits
internal/importrun/   background import runner and its progress
internal/imports/     Excel template, upload checks, problem rows, merchant matching
internal/logging/     redacting log handler
internal/ratelimit/   token buckets and the sign-in lock-out
internal/store/       all SQL on user data
internal/xlsxspike/   tests that pin the Excel library's behaviour
migrations/           numbered SQL migrations
```

## Rules

- **Money** is `int64` cents. Never use float types for amounts.
- **Dates** are calendar dates stored as `YYYY-MM-DD` text, with no time zone. Months are derived from them.
- **Tenancy:** every query in `internal/store` takes the authenticated `user_id` and filters on it. A handler must never be able to read or write another user's rows. Add a test for this on every new query.
- **Auth:** username and password sign-in (§10, #182). `POST /v1/auth/login` checks the password (argon2id, `internal/auth/password.go`) and issues an opaque session token; `internal/auth.Middleware` looks it up in the `sessions` table on every route except `/healthz` and login (401 `unauthenticated` / `session_expired`; 403 `password_change_required` while the user must change their password). Only the token's SHA-256 is stored. Never log or return a password, hash or token.
- **Roles:** users are `admin` or `member`. Admin routes (`/v1/admin/...`) require `admin` and return 403 otherwise. Accounts come from the admin routes or the `api user add` CLI, which also creates the first admin.
- **Schema:** `migrations/0001_init.sql` defines every table, index, trigger and view. Read its header comment before writing store code.
  - Composite foreign keys `(x_id, user_id)` stop a row from referencing another user's category, merchant, income source or template. The store must still filter every query on `user_id`.
  - Triggers enforce the protected "Other" rows, reassignment on delete, the income-source delete rule, and refund links. The store should check these rules first and return a clear API error; the triggers are the safety net. Trigger failures arrive as SQLite `RAISE(ABORT, ...)` errors.
  - Views `v_monthly_category_spend`, `v_monthly_income_by_source`, `v_monthly_totals` and `v_monthly_merchant_spend` are the building blocks for summaries and trends.
- **New user seeding:** when a user row is inserted, a trigger creates the protected "Other" category and "Other" income source. In the same transaction, the store seeds:
  - the remaining default categories, in order, with Saving's `is_saving=1`
  - an empty template
- **SQLite:** enable `PRAGMA foreign_keys=ON` and WAL mode at startup. Prefer a pure-Go driver (no CGO) so Docker builds stay simple, unless there is a reason not to.
- **Migrations:** every schema change is a new numbered migration. Never edit an applied one. Driver is `modernc.org/sqlite`; a small embedded runner applies them on API startup (and via a `migrate` subcommand). See root `AGENTS.md` §10.
- **Aggregations** (monthly/yearly totals, trends) are done in SQL, not in application loops.
- **Categories:**
  - "Other" can never be renamed or deleted, and its `is_saving`/`is_protected` flags never change. Reject those requests with a clear error. It may be recolored and reordered.
  - Deleting any other category must, in one transaction, move its expenses and template items to the user's "Other" category before removing it.
  - Delete records what it changed in `undo_records` (migration 0014, a generic table keyed by `kind`; `store/undo.go`), and `Restore` puts it back within `UndoWindow` (10 minutes, else `409 restore_expired`). Ids are reused, so moved expenses match on id and `created_at`, template items on id, merchant and their template's `created_at`, and only rows still in "Other" move. `main`'s `sweepTemplates` purges expired records; delete-all-data removes them.
  - Reordering updates `sort_order` for the whole list in one request.
  - Saving is identified by `is_saving`, never by name.
  - Test every path.
- **Income sources:**
  - "Other" can never be renamed or deleted.
  - Any other source can be renamed.
  - A source that has income entries can **never be deleted**. Reject the request with a clear error that suggests renaming instead.
  - A source with no entries can be deleted; its template items move to "Other" in the same transaction.
  - Sources have a `sort_order`.
  - Test every path.
- **Merchants:** expenses and template expense items reference a `merchants` row. Creating or editing an expense with a merchant name looks the name up case-insensitively for that user and creates it if missing. Autocomplete is a prefix search on that table. Settings (#252) lists them with `match=contains` and `include_counts=true` (expenses and refunds, all time). Rename refuses a name another merchant has (`409 name_taken`, case-insensitive; a case-only change of its own name is fine). Merge, in one transaction, repoints every expense, refund, template expense item and saved trend to the first id, deletes the others, then renames the kept one (last, so a merged name in another case is free); totals never change. Merge first records the old rows in `undo_records` (kind `merchant_merge`, `target_id` 0, so the newest row is the latest merge; `store/merge_undo.go`) and returns its id as `undo_id`. `POST /v1/merchants/merges/{id}/undo` reverses the latest one within `UndoWindow` (`409 not_latest_batch`, `restore_expired`, `name_taken`): the kept name first (only if unchanged since), then the merged rows, then only rows still on the kept merchant that match id and `created_at` (template items: their template's).
- **Refunds:**
  - A refund counts in the month of **its own date**, in its own category, even when the original was in an earlier month. Summaries and trends subtract it there.
  - Several refunds may point at the same expense (partial refunds). Do not store a "net" on the original.
  - Deleting an expense sets `refunded_expense_id` to NULL on any refund pointing at it; it never deletes the refund.
- **Templates:**
  - Template items have a `day_of_month` (1–31). Expense items have an amount; income items have gross, gross taxable and net.
  - Applying a template to a month dates each copy on its day of month, **clamped to the last day of the month** when the day doesn't exist (for example 31 in April → April 30; 29, 30 or 31 in February → Feb 28 or 29). Use real calendar maths, including leap years.
  - Copies are `confirmed=0`.
  - Each apply inserts a `template_applies` row, and every entry it creates stores that row's id in `template_apply_id`. Applies are never deleted (only by delete-all-data).
  - **Modes** (#360, migration 0009): `add_missing` (default) copies only the items the month lacks, ranked per (category, merchant) or source against the existing non-refund entries. `replace_month` inserts the copies first (so they can't take the old ids), then stores the month's other entries and the outside refund links into them in `template_applies.snapshot` (JSON) and deletes them, all in one transaction.
  - **Undo** (`apply_snapshot.go`): without a snapshot, deletes that apply's unconfirmed copies. With one, deletes all its copies, restores the snapshot and clears it; `409 apply_superseded` while a later apply is in effect (`applySuperseded`). Undo sets `undone_at`. Ids are reused by SQLite, so restored references match on id and `created_at`.
  - "Save month as template" copies the month's expenses and income entries, with `day_of_month` taken from each date, and **skips refunds**.
  - Provide a "confirm all" action for a month.
  - **Default and undoable delete** (#253, migration 0005): exactly one live template per user has `is_default` (a partial unique index); the seeded template is it, a new one becomes it only when the user has none, and `PATCH` with `is_default: true` moves it. `DELETE` sets `deleted_at` instead of removing the row: every read, apply and item write treats it as gone (`deleted_at IS NULL` in `checkTemplate`/`getTemplate`/`List`, and the applies join), its name is free, and deleting the default promotes the oldest remaining template. `Restore` within `TemplateUndoWindow` (10 minutes) brings it back with its items (and the default flag, kept on the hidden row); after that `409 restore_expired`, and `main`'s `sweepTemplates` purges it for good.
- **Delete all data** (`DELETE /v1/me/data`, #253): `store.DeleteAllData` removes the user's expenses, income entries, saved trends, templates (and hidden ones), applies, merchants and imports in one transaction, and keeps the login, sessions, categories, income sources and preferences. Needs `confirm: "DELETE"`; refused with `409 import_in_progress` while an import runs. Logs an `account_action` (`delete_all_data`) with the user id only.
- **Trends:**
  - Saved trends (match type `merchant` | `category` | `note`, match value, measure `amount` | `count`) are per-user CRUD. A merchant or note trend may also have a narrowing `category_id`; `split_by_category` (not with one) and `range` (column `range_kind`) with `since_date` (#403, migration 0016). Validation is in `normalizeSavedTrend`; the table CHECKs are the safety net.
  - The custom trend's `split_by=category` groups by period and category in the same SQL query and zero-fills each series; `last_date` is a `MAX(occurred_on)` over the same filters with `amount_cents > 0` and no date bound.
  - The by-category view needs monthly totals per category for the selected year **and the previous year**, so month-over-month (January compares with the previous December) and year-over-year changes can be computed. Compute totals in SQL; clients compute percentages and colours.
  - Whether a change counts as better or worse depends on `is_saving` (for Saving, up is better). Expose the flag rather than encoding colours in the API.
- **Imports** (root §6.14 and §10):
  - Upload parses the `.xlsx` (10 MB, 50,000 rows max), checks every row and stores the parsed rows and their problems with the `imports` row. It never writes expenses or income entries. Categories and sources match by name case-insensitively; unknown names are problems. Dollar amounts convert to cents exactly (more than two decimals is a problem; never via float).
  - Start runs a background goroutine owned by the API process. It writes ready rows in batches, oldest month first, each batch in its own transaction, tagging every row with `import_id`, and publishes progress to the SSE stream. One running import per user.
  - Cancel, undo and failure delete every expense and income entry with that `import_id` in one transaction (refunds linked to deleted expenses are unlinked, as usual). On start-up, any import still `running` becomes `failed` and its rows are deleted.
  - The SSE handler (`text/event-stream`) needs flushing, which the strict server's response types don't give; write it as a custom response (or a plain handler) and keep auth and tenancy the same as every other route. Send a `: ping` comment every 15 seconds.
  - Never log cell values, file contents or file names beyond the import id.
  - Review (#287): `internal/store/import_review.go` and `internal/http/imports_review.go`. Rows keep `original` (cells as uploaded, for revert) and `cells` (current); an edit applies the change to the cells and re-checks them with `imports.Revalidator`, so edits obey the upload rules. `skipped` rows are excluded from `Imports.Rows(ready=true)`, the year table and the run; `imports.rows_ready` counts every ready row (table CHECK) and `importCols` subtracts skipped ones. History: `import_edits` + `import_edit_rows`, where each snapshot holds the row's values on the other side of the step, so undo and redo are the same swap; only one undone step is kept. Duplicates are computed in SQL on each read; merchant matching (`imports.MatchMerchant`) runs in the handler against the user's stored merchants. Everything requires status `review` (`409 import_wrong_status`). Never log cell values or merchant names.
  - Upload, template, problem rows and history (#95): `internal/imports` builds the template (`Template`), reads and checks an upload (`Parse`, `ParseCents`) and writes the problem-rows workbook (`Problems`); `internal/http/imports.go` holds the handlers. A problem row keeps whatever parsed (including its date, which puts it in the per-year table) plus `original`, the cells as text. Amounts from numeric Excel cells with an exponent or over nine decimals are rounded to Excel's 15 significant digits before the exact decimal conversion, because Excel stores a typed 19.99 as a binary double. `$` and thousands separators are `invalid_number`. Reads (`list`, `get`, `discard`, `problems`) expire the caller's stale review imports first; `main` also sweeps every 15 minutes.
  - Runner (#96): `internal/importrun` owns the import goroutines (one per running import, on the process context, never the request's), 200 rows per transaction (`store.Imports.WriteBatch`, which also advances `rows_done` and refuses to write once the import is no longer `running`). Category and source names are matched to ids at start; if one has gone since upload, the import ends `failed` with nothing written. Progress (rows done/total, current month, ETA, per-year counts) is held in memory and read by `getImport` and the stream. Cancel signals the goroutine and waits for its rollback; undo (`completed` only), cancel and failure all go through `store.Imports.Rollback` (delete entries and set status in one transaction). `main` calls `RecoverRunning` before serving. The event stream is `eventStream` in `internal/http/import_run.go`: `progress` on connect and after updates (at most 4 a second), `: ping` every 15 s, then `finished`; `http.Server.BaseContext` ends open streams at shutdown.
- **Similar merchants** (`GET /v1/merchants/similar?name=`): `imports.MatchMerchant` over the user's stored names, the import review's "did you mean" rules. A linked refund's `refunded_expense_id` is on its search result, for the clients' editors.
- **Search and bulk edit** (root §6.16, #294): `internal/store/search.go`, `bulk_edit.go` and `internal/http/search.go`; migration 0007 (`bulk_edits`, `bulk_edit_entries`).
  - **Search** (`GET /v1/search`) is a `UNION ALL` of expenses and income in SQL, `LIKE '%q%' ESCAPE '\'` (via `escapeLike`, so `%` and `_` are literal; SQLite folds case for ASCII only), sorted by `sort`/`order` (date, name, category, note or amount; empty notes and income rows under a category sort last) with date desc, expenses before income, id desc as the tie-break and default. The cursor is an offset, so every sort pages the same way. `counts` ignore the `type` filter; the merchants group lists stored merchants matching `q` with their expense count and total under the other filters. A category filter only matches expenses and a source filter only income (both given: either). The amount range compares `abs(amount)` for expenses and `net` for income.
  - **Bulk edit** (`POST /v1/bulk-edits`): preview and apply share one code path inside one transaction (a preview just skips the writes and the batch), so the preview is what apply does. Targets are ids (1,000 per kind) or a search filter (at most 20,000 entries). Each changed entry's new values go through `imports.Revalidator` (via `Server.revalidator`) before anything is written; any problem is `400` on apply and `problems` in a preview. Bulk `amount_cents` is a magnitude, refunds keep their sign; edited entries become `confirmed`. The day-of-month clamp is `dayOfMonthDate`, shared with the import review.
  - **Batches:** stored with before and after JSON per entry; no foreign key to the entry, so a deleted entry is skipped on undo or redo (and a missing category, source or merchant too). Stack rules: only the newest not-undone batch can be undone (`409 not_latest_batch`), only the undone one can be redone (`409 nothing_to_redo`); a new apply and an undo both drop any other undone batch; the latest 50 are kept. `bulk_edits` ids are `AUTOINCREMENT` so a dropped batch's id is never reused. `DeleteAllData` removes batches. Merchants an edit creates stay after undo.
  - **Bulk delete** (#357, `bulk_delete.go`): `delete: true` instead of `changes`, same targets and history (`action`, 0015). The batch's `snapshot` is an `applySnapshot` of the deleted rows, taken and restored by the replace-month code (`takeSnapshot`, `restoreSnapshot`); redo snapshots them again, so later edits survive. SQLite reuses ids: a restored row may get a new one, and `movedIDs.rewrite` then repoints every batch. Edit batches match `entry_id` and `entry_created`, never the id alone.
  - **Speed** (`TestSearchSpeedMultiYear`, 100,000 expenses over ten years, 2,000 income entries, SQLite on a laptop): a substring search of the first page takes about 110 ms, a year or category filter 1 to 30 ms, a filter-target preview of 1,000+ rows about 65 ms. A substring match cannot use an index, so it scans the user's rows; that is fast enough here, so **no extra index or FTS** (FTS5 would also change substring semantics). Revisit if a user reaches around a million entries.
  - Never log `q`, merchants, notes or amounts.
- **Sessions** (root §6.15, #251): `GET /v1/sessions` lists the caller's unexpired sessions (`ends_at` = `created_at` + `auth.MaxSessionAge`; `current` from `auth.Identity.SessionID`). Revoking one or "all others" is scoped to the caller (another user's session is 404) and logs an `account_action` security event with ids or counts only. `sessions.client` (0008, #361) is what `POST /v1/auth/login` was sent (`web` | `mac`, else `unknown`), never read from the User-Agent; a password change copies it to the new session.
- **Preferences** (root §6.15, #250): one `user_preferences` row per user (0004), created with the spec defaults by an `AFTER INSERT ON users` trigger, so seeding needs no Go step. `store.UserPreferences` validates every enum before writing (the strict server does not check enums); the CHECK constraints are the safety net. No theme column: the app is always dark. `PATCH /v1/me` (`store.UpdateProfile`) changes only the display name and email.
- **Excel files** (root §10, #93): use `github.com/xuri/excelize/v2` for every `.xlsx` read and write. Read uploads with the streaming `Rows` iterator, `RawCellValue: true` and one `Columns` call per row; accept Excel date serials (`ExcelDateToTime`) as well as `YYYY-MM-DD` text. Always open uploads with `UnzipSizeLimit` and `UnzipXMLSizeLimit` set. The template's category and source dropdowns read from a hidden `Lists` sheet. `internal/xlsxspike` holds the spike tests that pin this behaviour.
- **Request limits** (`internal/http/limits.go`, root §10): body caps, per-route write deadlines, and per-IP and per-user rate limits wrap the router. A new streaming route (SSE, a long download) must be added to `streamingRoute`, or its 30 s write deadline will cut it off; a new expensive route goes in `expensiveRoute`. A handler that reads the body itself (the multipart import upload) must answer `isTooLarge` errors with `writeTooLarge`. `Deps.Limits` is nil in the handler tests (no rate limiting); `main` passes `DefaultLimits`.
- **Logging:** never log amounts, merchants, notes, or tokens.
- **Config** comes from environment variables. Never commit secrets.
- Errors are returned in the format defined in `/api`; do not leak internals.

## Testing

- Use a temporary SQLite database per test; do not mock the store.
- Cover:
  - tenancy isolation
  - refund linking and unlinking, including partial refunds and refunds counted in a later month
  - template-to-month copy: day-of-month dating, clamping for 29/30/31 including February in leap and non-leap years, `confirmed=false`, and undo removing only unconfirmed rows from that apply
  - applying to a non-empty month: `add_missing` copies only missing items; `replace_month` removes the month's old entries only (refunds in other months are unlinked), and Undo restores them with ids and links
  - save month as template skips refunds
  - protected "Other" category and income source: rename, edit and delete are rejected; reassignment on delete
  - income sources: renaming works; deleting a source with entries is rejected; deleting one without entries moves its template items to "Other"
  - new-user seeding
  - admin-route authorization (members get 403)
  - summaries, trend filters, and month-over-month and year-over-year totals across a year boundary
- Run `go vet ./...` and `go test ./...` before finishing.

## Endpoints

`/api/openapi.yaml` is the full list. In short:

- Auth, the signed-in user, preferences, sessions and delete all data
- Income sources and categories, including reorder, their per-year stats, and undoing a category delete
- Merchants: autocomplete, rename, delete, merge with undo, similar names and merge suggestions
- Income entries
- Expenses, including refund linking and "confirm all" for a month
- Templates:
  - "start month from template" (add missing or replace the month), with undo
  - "save month as template"
  - duplicate, set default, and restore after a delete
- Monthly and yearly summaries
- Trends:
  - custom trend queries
  - saved trends
  - by-category monthly totals for this year and last
- `/healthz`
- **Admin (admins only):**
  - status: version, uptime, database size and last write, backup schedule and last run
  - list backup snapshots
  - start a backup now, and its progress stream
  - download an encrypted snapshot
  - list users, add one, reset a password
- Search, bulk edit and bulk delete: `GET /v1/search`, `POST /v1/bulk-edits` (preview or apply), `GET /v1/bulk-edits`, undo and redo
- Import: template download, upload and check, review edits, start, progress stream, cancel, undo, problem rows, history
- Export

**Not in v1:** invites and email, disable/enable, editing or removing users. Admins add users and reset passwords (`POST /v1/admin/users`, `POST /v1/admin/users/{id}/password`) or use `api user add|set-password|revoke`.

## Generated API code

- `internal/api/*.gen.go` is generated from `/api/openapi.yaml` (oapi-codegen, pinned as a `tool` in `go.mod`). Never edit it by hand; run `make generate` after any spec change. `make check-generate` fails if the committed output is stale.
- Codegen options live in `internal/api/oapi-codegen.yaml`. `nullable-type` is on, so nullable fields are `nullable.Nullable[T]`: a PATCH handler uses `IsSpecified()` to tell an omitted field from `null` (which clears it). In responses, always set nullable fields (use `nullableOf` in `internal/http`); an unset one would marshal as the zero value, not `null`.
- `internal/http.Server` implements the generated `StrictServerInterface` and embeds `api.Unimplemented`; any operation it does not override answers `501 not_implemented` with the standard error body. To build an endpoint, add a method on `Server`.
- All error responses (decode errors, 501, 500) use the spec's `Error` body via `internal/http/errors.go`.

## Backups

- `internal/backup` takes `VACUUM INTO` snapshots, encrypts them to the age public key in `BACKUP_AGE_RECIPIENT`, and saves them to the folder in `BACKUP_DIR` (`LocalDir`, #308). With `BACKUP_S3_*` set as well, S3 gets an extra copy; with S3 alone, it is the only destination. Each run is checked before and after saving (#354). The API never decrypts; only `api backup restore` does, with a private key file.
- The admin API (`internal/http/admin.go`) uses `Service.Start` (background manual run, `ErrBusy` → 409 `backup_in_progress`), `Runs` (stored snapshots of every kind plus this process's running or failed run), `LastRun` (status tile) and `Open` (streams the still-encrypted object; only keys the listing shows). `Service` also feeds the progress stream (`GET /v1/admin/backups/{id}/events`). Snapshot ids are the base64url of the storage key (`<kind>/<name>`); running/failed runs have `run-` ids and answer download with 409 `backup_not_ready`. Failed runs show a fixed message, never error text. Without backup config the list is empty and "Back up now" answers 501.
- Never log snapshot contents or error text; log the error type only. Runbook: `/docs/backups.md`.
- The plaintext snapshot is written under `os.TempDir()`, which Compose mounts as `tmpfs` so it never touches disk; don't move it to `/data` or another disk path. `BACKUP_S3_INSECURE=1` (plain HTTP to an S3 bucket) is refused unless `APP_TEST_MODE=1`. See `/docs/encryption.md`.
