# AGENTS.md — /mac

Read the root `AGENTS.md` first. This file adds rules specific to the native macOS app.

## Stack

- SwiftUI, **Swift 6** language mode (complete strict concurrency checking), async/await
- Talks only to the backend API described in `/api`. Keep the networking layer in one place and model types to match the spec.
  - **Client: `swift-openapi-generator`'s build plugin**, run on every build from `Services/API/openapi.yaml` (a symlink to `/api/openapi.yaml`) and `openapi-generator-config.yaml`. Nothing generated is committed. Tuist keeps non-Swift files out of a target's sources, so those two files join the target as resources, which is how the plugin finds them.
  - `Services/API/APIClient.swift` wraps the generated `Client` with `AuthMiddleware` (bearer token from the session, no refresh and no retry, session errors; a `403 password_change_required` moves the session to the change-password state) and `ErrorMiddleware` (every 4xx/5xx becomes an `APIError` with the server's `code`, `message` and `details`), and maps responses to app types in `Models/`. View models depend on the `CategoriesAPI`, `EntriesAPI`, `TemplatesAPI`, `SummariesAPI`, `TrendsAPI`, `ExportAPI`, `ImportsAPI`, `SettingsAPI` and `MerchantsAPI` protocols (`LedgerAPI` is all of them), never on generated types.
- Auth is the app's own username and password sign-in (root `AGENTS.md` §10, #182), behind `AuthService`. There is no third-party auth SDK. `Services/Auth/APIAuthService.swift` calls the generated client's `auth/login`, `auth/logout` and `auth/password`, and `Services/Auth/SessionTokenStore.swift` is the only file that reads or writes the session token (the Keychain).
  - `SessionService` mirrors the web session: restoring, signed out (with an "expired" notice), loading the account from `/v1/me`, **password change required**, signed in.
- **Minimum macOS 26** (deployment target `26.0`; root `AGENTS.md` §10). Use current SwiftUI, Swift Charts and Observation APIs directly. Add an `#available` check only for an API newer than macOS 26.
- **Project: Tuist.** `Project.swift` in this folder defines the app and test targets, packages, build settings, Info.plist keys and entitlements. Run `tuist generate` to create the Xcode project; the generated `.xcodeproj`/`.xcworkspace` are gitignored. The Tuist version is pinned in `.mise.toml` (`mise install`).
  - Packages use Xcode's own package integration (`packages:` in `Project.swift`). Tuist keeps the resolved versions in `.package.resolved`, which is committed.
- **Config:** `Config/App.xcconfig` (committed defaults) includes the gitignored `Config/Local.xcconfig`, which holds the server address and your `DEVELOPMENT_TEAM`. Copy `Config/Local.example.xcconfig` to start. The values reach the app through Info.plist keys, and `Models/AppConfig.swift` checks them at launch: the server must be `https` (plain `http` only for `localhost`; a tailnet name such as `*.ts.net` is `https`). A bad config shows a setup screen.

## Rules

- **Money** is integer cents (`Int`). Format for display in one shared helper; never use `Double` for amounts.
- **Dates** are `YYYY-MM-DD` calendar dates; do not let time zones shift them.
- **Formats** (Settings › Preferences, #260): every amount, count, percent and date shown goes through `Shared/Formats/Formats.swift` (`Formats`, mirroring `web/src/lib/format.ts`) or `Money`, never `.formatted()`, `format: .number` or a `DateFormatter`. `Formats.current` is process-wide (a `Mutex`), set by `PreferencesService` when the preferences load or change, so nonisolated code reads it; tests pass explicit `formats:` or use `Formats.$override.withValue`, and build `PreferencesService(api:publishFormats: { _ in })` so parallel suites never change it.
- **Online-only in v1:** no local persistence of financial data. When offline or a request fails, show an error and block add/edit. (A cached read-only mode is planned later; do not build it now.) UI preferences (sidebar state, launch at login, the menu bar shortcut) may be stored in `UserDefaults`/`@AppStorage`.
- **Secrets:** the session token lives only in the Keychain (the data-protection Keychain, so the app is signed with a team and a keychain access group), written and read in `SessionTokenStore` only. Never keep a password after the sign-in or change-password call returns, and never put one in a view model's state beyond the field being edited. Never log amounts, merchants, notes, passwords or tokens.
- Follow the **Architecture** section below: logic lives in view models, networking in `Services/API`, and every user-facing string in the string catalog.
- Never edit the generated Xcode project, in Xcode or by hand: `tuist generate` overwrites it. New source files go in the target's folder (the manifest globs it); every other project change goes in `Project.swift`, then regenerate.

## Architecture

Source lives in `PennyPincher/Sources/` (paths below are relative to it):

```
App/        the @main app, AppContainer (builds services and long-lived view models), menu commands
Services/   every service, one folder each: API, Auth, Session, Preferences, Server, …
Models/     types shared across screens and services (Account, AppConfig, Preferences, …)
Shared/     helpers and views used by several screens: Money, Theme, View/Components
Screens/<Screen>/
  Model/              that screen's own types (modes, fields, sidebar items, display info)
  ViewModel/          <Screen>ViewModel: state, derived text, actions; as much logic as possible
  View/<Screen>View.swift                   layout only: composes components, no functional code
  View/Extensions/<Screen>View+Extension.swift   the view's actions (forward to the view model)
  View/Components/    one view struct per file
  View/Previews/<Screen>View+Previews.swift   #Preview for each state of the screen
```

- **Services** go only in `Services/`. View models and other services use them; views never call one directly.
- **View models** are `@MainActor @Observable` classes. Put state, derived values (titles, messages, enabled states) and actions there, so they can be unit-tested. Inject what they need (services, `UserDefaults`, URL opening) through `init`.
- **Screen views** contain only layout: composition, modifiers, bindings, and references to their extension's methods (`action: signIn`). No `Task`, no logic, no inline closures that do work. A `@FocusState` or other SwiftUI-only state may be declared in the view and changed from its extension.
- **The extension file** holds the view's functional code: button actions, submit and appear handlers. Each method is a thin forward to the view model, plus SwiftUI-only work such as moving focus. A view without functional code needs no extension file.
- **Components** are atomic: every `View` struct is its own file in `View/Components`, and there are no `@ViewBuilder` helper properties or functions; make a component instead. Components take data, bindings and action closures (or read a view model for display), and never contain functional code themselves. A component used by several screens goes in `Shared/View/Components`.
- One type per file outside `Models/` and `Services/` too (models may nest small types such as an enum of cases).
- **Strings:** every user-facing string is in `Resources/Localizable.xcstrings`, with Info.plist names in `Resources/InfoPlist.xcstrings`. Use semantic keys (`signIn.title`, `account.signedIn %@`) with the English text as the catalog value, never English literals in code. Views pass keys as `LocalizedStringKey`; view models and services use `LocalizedStringResource` or `String(localized:)`. Interpolated keys use format specifiers (`%@`, positional `%1$@` in the value). The build extracts every key into the catalog, so a new key shows up there as needing a value.
- **Previews:** every screen has `#Preview`s in `View/Previews/<Screen>View+Previews.swift`, each with `traits: .dark` (`Shared/Preview/DarkPreview.swift`; the app is dark only, so there are no light or "· Dark" variants), one per meaningful state (for example sign-in, an error, reset, sent; loading, signed out, signed in). They build their view models from `Shared/Preview/PreviewData.swift`, which uses preview-only fakes (`PreviewAuthService`, `PreviewAccountAPI`) in `Services/`. All of this code, previews included, is wrapped in `#if DEBUG`, so none of it ships in a release build. Use generic made-up data only.
- **Tests: Swift Testing** (`import Testing`, `@Suite`, `@Test`, `#expect`, `#require`, `arguments:` for tables of cases) for every test except UI tests, which use XCTest/XCUITest. A suite that needs main-actor state is a `@MainActor struct` that builds it in `init`. Disable environment-dependent suites with an `.enabled(if:)` trait, not by skipping inside the test. Tests mirror the layout under `PennyPincherTests/` (`Models`, `Services`, `Shared`, `Screens`, with fakes and fixtures in `Support`).

## Design reference

The approved screens are in the **Penny-Pincher Screens** design canvas (private, owner access only):
https://claude.ai/code/artifact/420ff31e-17a4-4f1d-b07d-9d958efeab9c

The canvas shows the web app. The Mac app matches its **behavior, content, data and colour meanings** but uses native macOS controls and layout. `/web/AGENTS.md` describes every screen in detail; read it alongside this file. Canvas numbers and names are mock data; never copy them into code, seeds or tests.

## Look and feel

- Use the **system font** (SF Pro) and native controls rather than recreating the web styling. Use monospaced digits (`.monospacedDigit()`) for every money column.
- **Dark only** (root §10, #247): `App/AppDelegate.swift` sets `NSApp.appearance` to `.darkAqua` at launch, so every window (Settings included) is dark, and there is no appearance setting. The brand colours are named colours in the asset catalog matching the web's dark tokens, one value each (no light variant); `BrandColorTests` checks them. The chart fallback palette (`ChartPalette`) is the web's dark `--chart-1…8`.

| Asset colour | Value | Used for |
|---|---|---|
| `Primary` | `#2F6BE0` | prominent buttons, selection |
| `Brand` | `#F97316` | app icon/logo, trend bars, unconfirmed dot |
| `Income` | `#5BD68A` | net income figures |
| `Saving` | `#3D78EA` | Saving bars and figures |
| `Spent` | `#8C9AB0` | spent bars, ordinary category bars |
| `Spending` | `#60A5FA` | redesign v2 spending blue (web `--spent`): the menu bar popover's spent figure |
| `Refund` | `#6EE7A0` text on `#0F2A1C` | refund rows and amounts |
| `Unconfirmed` | `#FDBA74` text on `#2B1D12` | template copies not yet confirmed |

- Prefer system semantic colours (`.primary`, `.secondary`, window and control backgrounds) for everything else.
- **Change indicators** (month over month, year over year): orange = worse (spent more), blue = better (spent less). For **Saving the colours flip**, so saving more is blue. Always pair the colour with an arrow (▲/▼ or SF Symbols `arrow.up`/`arrow.down`) and a +/− sign.
- Icons: SF Symbols. No emoji.

## Window, sidebar and menus

- Main window uses `NavigationSplitView`. Sidebar items in this order: Summary, Add entries, Transactions, Search, Yearly, Trends, Templates, Import. Categories & sources is a section of Settings (#247).
- The sidebar is **collapsible** with the standard toolbar sidebar button and ⌃⌘S. The window starts from Settings › Layout's "Start with sidebar collapsed" (`nav_collapsed`, stored on the server); the toggle lasts the visit, as on web.
- Account: the signed-in user's name/avatar sits in the sidebar footer and opens a menu with Settings, Export data and Sign out (no Import item: the sidebar has it, #320). **Settings** (⌘,) opens the Settings window: the sections of root §6.15 in a System Settings–style sidebar, including the Mac-only **Mac app** section (launch at login via `SMAppService`, menu bar quick add with a shortcut recorder) and **Server** (URL, connection status, versions), which can change the server URL. Mac-only settings live in `UserDefaults`.
- **Settings window, as built** (`Screens/Settings`, #259): the `Settings` scene hosts `SettingsView`, a `NavigationSplitView` whose sidebar is `SettingsSection` (each issue of #247 adds its section). `SettingsNavigator` (`Shared/Settings`) holds the selected section; the main window opens the window at a section through it (Summary's "Check your categories" step opens Categories & income). Signed out, every section but Mac app and Server shows "Sign in to change settings". An offline banner shows over every section while `/healthz` can't be reached.
  - **Account** (`AccountSettingsViewModel`): profile (display name, email; `PATCH /v1/me` sends only changed fields, an emptied one as `null`, and the sidebar footer follows), Change password (the same sheet as the account menu), Sign out, and **Active sessions** (`GET /v1/sessions`: each named by its client, "Web", "Mac app" or "Session", with a "This Mac" pill on the current one; signed in, ends, last used; Sign out one with `DELETE /v1/sessions/{id}`, this Mac's own row signs out; "Sign out all other sessions" confirms with the count, `DELETE /v1/sessions?others=true`).
  - **Preferences** (`PreferencesSettingsViewModel`, #260): currency symbol (the web's list plus the person's own; 1–4 characters), number format, date format, first day of week, default landing month and default income view, with a live preview line ("12/31/2026 · $1,234.56 · refund −$12.50 · week starts Sunday"). Each choice is saved at once through `PreferencesService`; a refused one is put back and its error shown. It also has "Open the app on" (`open_on`, applied once per account by `MainViewModel.applyStartPreferences` unless the person already moved; Summary if preferences can't load; the sidebar selection is not stored on the Mac), "Show cents" (`Formats.showCents`, display only: editable fields pass `keepCents`), "Compare with last month" (Summary's categories only) and "Show “Unconfirmed” flags" (the `showsUnconfirmed` environment value; the banner and Confirm stay).
    - **Formats app-wide:** `Money.format`/`parse`/`inputText`, `TaxRate`, `CalendarDate.shortDate`, counts and session/import dates read `Formats.current`. `space_comma` groups with a narrow no-break space (U+202F); `parse` also reads the decimal comma ("1.234,56", "12,5", a lone "12.50"). Short dates are "Oct 3" / "3 Oct" / "10-03"; date-times "12/31/2026, 3:04 PM". `MainView`'s detail and `SettingsView`'s detail take `.id(formats)`, so everything redraws when a format changes (the view models live in `Workspace`, so no state is lost), and the detail's calendar starts the week on the chosen day. Date pickers use `.pickerDateFormat()` (a locale in the date format's order, and that calendar).
    - **Summary** opens on the landing month: `SummaryViewModel.start()` (once per window, before the first load) loads the preferences and, for "Last viewed", moves the shared month to `last_viewed_month` if the window is still on the month it started on. The `income_view` preference picks the first tile and the source rows; Summary has no switch of its own (#320). The month on Summary, Add entries and Transactions is saved as `last_viewed_month` 800 ms after it settles (`MainViewModel.recordViewedMonth`, `.task(id:)` cancels the wait), only once the preferences are known, Summary has read them, and the month differs; errors are ignored.
  - **Categories & income** hosts `CategoriesView` (`Workspace.categories`, #261): each category has a colour swatch that opens the palette (`CategoryColor`, the chart palette plus Automatic; `PATCH /v1/categories/{id}` with `color`, `null` to clear, through `JSONNullMiddleware`). Saving's swatch is fixed. "Other" shows a lock with a tooltip and can be recoloured and moved but not renamed or deleted; the "Other" income source keeps its place (`ManagedRow.isLocked` vs `isPinned`). Deleting a category keeps its confirmation, then shows the shared `UndoBanner` (`POST /v1/categories/{id}/restore`; `restore_expired` drops the offer, `name_taken` keeps it for a retry). The banner owns ⌘Z, so a screen shows only one.
  - **Merchants** (`MerchantsSettingsViewModel`, #261): a `Table` from `GET /v1/merchants?match=contains&include_counts=true` (every page), searched from the toolbar's search field (the view's `.task(id:)` cancels a run while typing; 250 ms pause). ⌘-click selects several; the selection is kept across searches. Rename is a sheet (`name_taken` says to merge instead). Merge (2+) opens a sheet that keeps a selected name (default: most entries) or a new one, says how many entries change, and sends `POST /v1/merchants/merge` with the kept merchant's id first. Changes reload Transactions. After a merge an Undo banner (`UndoBanner`, ⌘Z) calls `POST /v1/merchants/merges/{undo_id}/undo` (#351); 404 or `restore_expired` drops the offer, other refusals keep it. A **Similar names** card (#352, `GET /v1/merchants/suggestions`) shows only when there are pairs: Merge… selects the two and opens the merge sheet, Dismiss (`POST .../suggestions/dismiss`) drops the pair for good; it reloads after a merge, rename or delete.
  - **Templates** (`TemplatesSettingsViewModel`, #261): name with a Default pill, item count, last edited; Set default (`is_default: true`), Rename (sheet), Duplicate (`POST /v1/templates/{id}/duplicate`; also in the Templates screen header, which selects the copy), and Delete at once with an Undo banner (`POST /v1/templates/{id}/restore`; `restore_expired` says it can't be restored). "Open template editor" shows the main window's Templates screen. Changes reload Templates and Summary.
  - **Data** (`DataSettingsViewModel`, #261): Export (its own `ExportViewModel`, inline) and the Danger zone (Import and its history are only on the sidebar's Import screen, #320): "Delete all data…" opens a sheet whose button works only once exactly `DELETE` is typed (`DELETE /v1/me/data`; `import_in_progress` gets its own message). Afterwards Summary, Transactions, Templates, Yearly and the import history reload (`Workspace.dataChanged()`).
  - Every list shows loading, empty (`ContentUnavailableView`) and error (`LoadFailedView` with Retry) states.
  - **Layout** (`LayoutSettingsViewModel`): the `nav_collapsed` switch, through `PreferencesService` (`Services/Preferences`, one per `Workspace`, shared by the main window and Settings; a change shows at once and is put back if refused).
  - **Server** (`ServerSettingsViewModel`): the address, Test connection (the typed address when valid), Connected / Database unavailable / Unreachable from `GET /healthz` (`HealthChecker`), app and API versions. Saving a new address checks it with `AppConfig`'s rules, confirms, then `AppContainer.changeServer` signs out (waiting for the token to be forgotten), keeps the address in `ServerURLStore` (`UserDefaults`, over the build's `PP_SERVER_URL`) and rebuilds the services.
  - **Mac app** (`MacAppSettingsViewModel`, #262; works signed out): kept on this Mac by `Services/MacApp/MacAppSettings` (one per app, in `AppContainer`, so it outlives a server change). **Launch at login** is `SMAppService.mainApp` behind `LoginItemService` (`SystemLoginItem`; tests use a fake). Nothing is stored: the switch shows what macOS reports, refreshed when the app becomes active; "requires approval" shows a notice with Open Login Items… (`SMAppService.openSystemSettingsLoginItems()`). **Menu bar quick add** (`macApp.quickAddEnabled`, off by default) and its **shortcut** (`macApp.quickAddShortcut`, `KeyShortcut` as JSON, none by default) are in `UserDefaults`; the shortcut is live only while quick add is on.
    - **Recorder:** `ShortcutRecorder` (`Models/`) holds the rules: Esc cancels (keeps the old one), Delete/Forward Delete clears, and a key needs at least one of ⌘ ⌃ ⌥ (⇧ alone shows a hint and keeps listening). Shown in macOS order (⌃⌥⇧⌘, "⌃⌥Space"). While recording, `KeyEventMonitor` (a local `NSEvent` monitor, behind `KeyCapturing`) feeds key presses to the view model and the live shortcut is let go, so pressing it records it.
    - **Global shortcut:** `Services/Shortcut/GlobalHotKey` uses Carbon `RegisterEventHotKey` (no Accessibility permission, works in the sandbox), re-registered through `MacAppSettings.onHotKeyChange`.
  - The generated client drops nil fields, so a `PATCH` that clears a field puts `JSONNullMiddleware.marker` in it and `JSONNullMiddleware` sends `null` (only `updateMe`, `updatePreferences` and `updateCategory`).
- **Menu bar quick add, as built** (`Screens/QuickAdd`, #262): a `MenuBarExtra(isInserted:)` (`.window` style) bound to the setting (⌘-dragging it out of the menu bar turns the switch off). SwiftUI can't open a `MenuBarExtra` from code, so the shortcut opens the same view and view model in `App/QuickAddPanel`, a floating non-activating `NSPanel` that takes the keyboard over any app without bringing the main window forward (Esc closes it). `QuickAddViewModel` reads `MainViewModel.quickAddTarget` (account, API, reload callback) on every use, so sign-out and server changes are picked up; signed out it shows a hint to sign in from the main window. Merchant (past merchants suggested; a known one brings its latest category), amount (`MoneyField`, integer cents), category, date (today by default), optional note; Return saves one expense (`createExpenses`), shows "Saved" briefly and resets. A network failure says nothing was saved and keeps the form; field errors show on their fields. A save calls `Workspace.entriesChanged()`, which reloads Summary and Transactions (an import's end uses it too). `ExpenseRow`/`ExpenseField` moved to `Shared/Entries` since both screens use them.
- **Menu bar popover, as built** (`Screens/MenuBar`, #348, redesign v2): the same `MenuBarExtra` now shows the current month's left over in the menu bar ("$1,234.56 left", `Money.format`; the icon alone when signed out or not loaded) and a popover with the month, left over (red when negative), net income (`Income`) and spent (`Spending`), then Add entry… (⌘N, opens `QuickAddPanel`), Open Penny Pincher (⌘O), Settings… (⌘,) and Quit Penny Pincher (⌘Q); signed out it offers only Open and Quit. `MenuBarViewModel` reads `GET /v1/summaries/monthly/{month}` through the quick add target (`QuickAddTarget.api` includes `SummariesAPI`) when the popover opens, after a quick add save and when the account changes (`start()`, an observation loop). Edits made in the main window show in the label the next time the popover opens.
- **Admin dashboard is web-only.** For admins, the account menu item opens the web admin page in the default browser.
- Use the menu bar for common commands: File ▸ New Expense (⌘N, opens Add entries on a blank row) and View ▸ Previous/Next Month (⌘[ and ⌘]; ⌘←/⌘→ would steal cursor movement in text fields). The month commands work on the screens that show a month (Summary, Add entries and Transactions, which share it).

## Screens (native mapping)

Behavior for each screen is defined in `/web/AGENTS.md`. Native equivalents:

- **Sign in:** replaces the main window's content until someone is signed in. Username and password (with a show/hide control) and Sign in; no Google and no "Forgot password?". Show one inline error for wrong credentials ("Wrong username or password. Check both and try again.") and a progress indicator while restoring a session. No sign-up; explain that an admin creates accounts and resets forgotten passwords. The web screen is the reference for copy and states.
- **Change password:** shown instead of the app when the user must choose a new password (temporary password set or reset by an admin): Temporary password, New password, Repeat new password, a live checklist (at least 12 characters, different from the current one, both match) and **Sign out**. The same form opens as a sheet from the account menu's **Change password** item, with **Cancel** in place of Sign out. Changing the password signs out other devices and replaces the stored token.
- **Admin:** the admin panel is web-only (root §6.12); the Mac app has no Users tab.
- **Summary:**
  - Four figures: net income, spent, saved & invested, left over.
  - Clicking an income source opens a **sheet or popover** with that month's entries and an "All sources combined" total.
  - Category spending uses Swift Charts ranked bars with a Bars/Donut segmented control. Selecting a category only highlights its row.
  - Shows an unconfirmed banner when template copies need a look.
  - As built (`Screens/Summary`): reads `GET /v1/summaries/monthly/{month}` through `SummariesAPI` and shares the month with Add entries and Transactions. Percent of income (of combined net) and every change come from the client (`Shared/Change`: `Change`, `ChangeTone`, which flips for Saving). Ranked bars are `Shared/View/Components/RankedBarsChart` (a tap only highlights; categories netting to zero or below get no bar); the donut and its legend are components of the screen. Changes show orange (worse) or blue (better) with ▲/▼ and a +/− sign. The banner is the shared `UnconfirmedBanner` (Review opens Transactions narrowed to unconfirmed entries). An empty month shows the shared `NewMonthOffer`. The welcome checklist shows only on the current month while it is empty; its "categories checked" step and Hide are kept in `UserDefaults` (a per-person convenience), the template step comes from the templates list and the entry step from the month having entries.
- **Add entries:** keyboard-first single entry plus a batch table. Return adds a row; Tab moves between fields. Merchant field autocompletes from past merchants. Supports adding a refund linked to an original expense.
- **Transactions:**
  - Use SwiftUI `Table` with sortable columns.
  - Category filter chips (or a picker) plus search over merchant and note. The refund filter (All, Refunds, Not linked) is a segmented control in the window toolbar, only in months with refunds (`RefundFilterPicker`). When the search matches nothing in the month, the empty state offers **Search all months for "…"** (`NoMatchView`, `TransactionsViewModel.openSearch`), which opens Search on the Transactions tab with that text.
  - Unconfirmed rows: orange tint, an "Unconfirmed" label and Confirm / Confirm All.
  - The refund tiles show only in a month with refunds.
  - The page scrolls: the expense table takes the height left below the header, at least 320 pt (#320).
- **Refunds:**
  - Rows show a negative amount in the refund colour and a "Refund for …" link to the original.
  - Tags: Full refund, Partial refund, From <Month>, or Not linked.
  - Originals show "Refunded in full" (amount struck through) or "Partly refunded · net …".
  - "Link…" opens a sheet with search and a suggested match.
- **Search and bulk edit** (`Screens/Search`, #296, root §6.16): sidebar item after Transactions; **⌘F** (Edit ▸ Find…) opens it with the toolbar search field focused (`SearchViewModel.wantsFocus`, `searchFocused`). `SearchViewModel` reads `GET /v1/search` by cursor (50 a page, "Load more"); the text (250 ms after typing stops) and the filters are the `SearchFilter`: the type as a segmented control (All, Transactions, Incomes, with counts; `SearchFilter.withKind` drops what a tab doesn't offer), `SearchPeriodMenu` (year, then optionally a month), a Filters popover (`SearchFiltersPopover`: category and refunds only on Transactions, source on Incomes, amount range on every tab) and a removable chip per active filter (`SearchViewModel.activeFilters`); Clear filters keeps the text and tab, and changing one clears the selection. A merchants strip shows stored merchants that match the text. Selection is `SearchSelection` (port of web's `selection.ts`): entries kept across pages (at most 1,000 per kind) or "Select all N matching" (a filter target, at most 20,000). "Edit selected" opens `BulkEditSheet`: it previews through `dry_run` (300 ms after the fields settle), shows "Creates a new merchant", before/after lines and problems, and **Apply stays disabled** until a preview of the current fields came back without problems. A mixed selection offers only Date and Note; a refund's amount is shown and sent as its size. After Apply, a banner offers Undo while that edit is still the newest; the toolbar's Edit history popover has Undo (newest not undone) and Redo (the one undone last), and ⌘Z / ⇧⌘Z use them on this screen when no text is being edited. Edits, undo and redo reload Summary and Transactions (`Workspace.entriesChanged`).
  - **Bulk delete** (#357): **Delete** in the selection bar first sends `delete: true` with `dry_run` (`SearchAPI.deleteEntries`); the destructive confirm (`PendingDeletion`) lists counts and totals per type, the refunds that lose their link, and that it can be undone. The banner, history popover ("Deleted N entries") and ⌘Z / ⇧⌘Z work as for edits.
  - A row's Edit opens the Transactions editors (`ExpenseEditorView` / `IncomeEditorView`), not the bulk sheet. The bulk sheet starts Date on Day of month when the selection may span months (day 0 keeps each date) and lists near stored merchants first (`MerchantsAPI.similarMerchants`).
- **Templates:** list plus editor. Expense items take name, category, amount and day of month; income items take source, label, gross, gross taxable and net. Apply to a chosen month; the backend moves days 29–31 to the month's last day when needed.
  - Items are added and edited in sheets. "Apply…" opens a sheet with a month switcher. The new-month offer, Apply and Undo are one shared `MonthTemplatesViewModel` (`Shared/Templates`), used by Summary, Transactions and the Apply sheet.
  - **Apply modes** (#360): it reads the month's expenses and income entries from the API first (a failed read applies nothing). An empty month applies at once; otherwise `ApplyChoiceDialog` offers **Add missing items** (the default) or **Replace the whole month** (destructive, says how many entries it deletes and that Undo restores them). The notice reports added, skipped and deleted.
  - **Undo** shows while the month's newest such apply has unconfirmed copies or is `restorable`, so it stays after "Confirm all as-is" (the banner then has Undo only; the Templates screen puts it on the apply's notice). Undoing a restorable apply confirms first (`UndoApplyDialog`); `apply_superseded` says to undo the newer apply first. The banner's Review narrows Transactions to unconfirmed entries.
- **Yearly:**
  - Income vs. spent paired bars per month (Swift Charts). Clicking a month opens its Summary.
  - Ranked bars of monthly category averages.
  - Month-by-month table.
  - As built (`Screens/Yearly`): reads `GET /v1/summaries/yearly/{year}`; the year switcher is the toolbar's own state (default: the current year). Tile averages and the average row are `total ÷ average_month_count` in integer cents, rounded half away from zero (`YearlyViewModel.averageCents`). Choosing a chart pair or a table row calls `openMonth`, which the window turns into that month's Summary. Months without entries show "—".
- **Trends:** a segmented control switches Custom trends and By category.
  - **Custom:** saved trends list, an Amount/Count toggle, summary figures, bars per month (selecting a bar lists its entries) and a New Trend sheet (match by merchant, category or note text; measure).
  - **By category:** category picker, figures vs. last month and vs. the same month last year, paired this-year/last-year bars, biggest movers, and the month-by-month change table.
  - As built (`Screens/Trends`): `TrendsViewModel` holds the mode (remembered in `UserDefaults`) and one view model per view; the showing view loads each time Trends appears. Both read `TrendsAPI` (`GET /v1/saved-trends`, `POST /v1/saved-trends`, `GET /v1/trends/custom`, `GET /v1/trends/by-category`); every comparison is computed in the client, as on web.
    - **Custom** (`CustomTrendsViewModel`): each trend charts the last twelve months, current month included (`TrendStats`: year to date, monthly average since the first month with a match, peak month, average per visit). The list's names come from `EntriesAPI.allMerchants()` and the categories. The toggle starts on the trend's own measure. Selecting a bar lists that month's matching expenses and refunds (`SavedTrend.matches`, mirroring the API's filter); "Open in Transactions" shows that month narrowed to the trend (the category filter, or a search for the merchant or note text). The New Trend sheet's merchant must be an existing one (autocompleted, matched case-insensitively); `name_taken` shows on the name field. Saved trends can't be edited or deleted here, as on web.
    - **By category** (`CategoryTrendsViewModel`): its own year switcher (the shared `YearSwitcher`, 2000–2100); a new year starts from All spending on its default month (the current month this year, else December). Changes use `Shared/Change` through `ChangeText`, so Saving flips. Choosing a paired-bar month or a table row selects the month; choosing a mover charts it, and choosing it again goes back to All spending. Months after today show "—" in the table.
- **Categories & sources** (a section of the Settings window, #247):
  - Reorder with drag; rename inline; recolour from the swatch.
  - Delete with a confirmation stating how many entries move to Other.
  - Other can never be renamed or deleted, so it shows a lock with why; the "Other" category can still be recoloured and reordered. Saving is badged "Counted as savings".
  - Income sources show entries, gross, net and tax rate. Every source except "Other" can be renamed. Delete is available only for a source with no entries (its template items move to "Other"); a source with entries can only be renamed.
- **Import (Excel):** same stages and rules as web (`/web/AGENTS.md`, Import). "Download template" saves with an `NSSavePanel`; upload uses `.fileImporter` (or a drop target) limited to `.xlsx`. Review uses a `Table` for the By year rows and grouped problem lists. Progress reads the SSE stream with `URLSession.bytes(for:)` and shows a `ProgressView`; while it runs, show a progress bar at the top of the main window's detail area, and post a user notification when it finishes if the app is in the background. Cancel and Undo use confirmation dialogs.
  - As built (`Screens/Import`): `ImportViewModel` runs template download (`FileSaver`), upload (`.fileImporter` and a drop target, `.xlsx`, 10 MB checked client-side), review, start, cancel, undo and history through `ImportsAPI`. A running import is followed by `ImportTracker` (one per `Workspace`, so it outlives the screen): `Services/Imports/ImportEventStream` reads `/v1/imports/{id}/events` with `URLSession.bytes(for:)` and `SSEParser`; if the stream drops, the tracker refetches the import and reconnects. `MainView` shows `ImportBanner` over the detail area on every screen (running / finished / stopped) and resumes a running import on load (`GET /v1/imports?status=running`). When an import ends, `FinishNotifier` posts a user notification only if the app is not active (permission is asked when the first import starts), and Summary and Transactions reload.
  - **Review list, bulk edit and history (#286):** while an import is in `review`, `ImportViewModel` owns an `ImportReviewViewModel` (made on upload, dropped on discard or start; it depends on `ImportReviewAPI` = `ImportsAPI & CategoriesAPI & MerchantsAPI`). `ImportRowsSection` sits between By year and Problems: filters (sheet, year, month, status, search debounced 250 ms), a `Table` of the rows (checkbox, row, date, category or source, merchant, amount with gross beneath for income, note, status as text with Edited and Possible duplicate, Edit button; server paging, 100 per page), a selection bar (Edit selected, Skip, Restore, Revert to file, Clear) and, after the page is selected, "Select all N rows matching these filters" (a filter target; a filter change clears the selection). **Merchants to check** reads every Expenses row (pages of 200) and groups spellings no stored merchant matches exactly, with "Use <closest merchant>". Unknown category and income source problem groups get **Map to…**, which selects those rows and opens the edit sheet on that field. `ImportEditRowsSheet` (`ImportEditDraft`): empty fields stay unchanged, a single row prefills and only differences are sent, merchant suggestions list stored merchants first and a new name is flagged "Creates a new merchant", Date has Exact date / Day of month with a preview line and a multi-month warning; a mixed Expenses and Income selection enables only Date and Note and is sent as one request per sheet (explicit lists are also split into groups of 1,000). Every action result (`ImportEditResult`) updates the footer counts from its summary, the history and an announcement (`AccessibilityNotification.Announcement`, also for selection counts); the tiles, By year and problems refetch the import. `409 import_wrong_status` makes `ImportViewModel` follow the server; other errors keep the selection. History: Undo and Redo buttons, a steps popover, and **Edit ▸ Undo / Redo** (`AppCommands`) step through the review while it is open and no text is being edited (otherwise they send the standard `undo:` / `redo:`). Focus returns to the table when the sheet closes. No Figma: these are native SwiftUI patterns.
- **Empty states** (use `ContentUnavailableView`):
  - **New account:** a welcome checklist (categories, template, first entry).
  - **New month:** offers to copy the template, with a preview of its items and totals and Start blank as the alternative. After copying, show a banner with Review and Undo.

Use `.confirmationDialog`/alerts for destructive actions, sheets for multi-field tasks, and a brief inline status message for background confirmations.

## Running it

```
cd mac
mise install                          # the pinned Tuist
cp Config/Local.example.xcconfig Config/Local.xcconfig   # then fill it in
tuist generate                        # creates and opens PennyPincher.xcworkspace
```

- Xcode asks once to **trust the OpenAPIGenerator plugin** ("Trust & Enable"). On the command line, pass `-skipPackagePluginValidation`.
- Build and test from the command line:

  ```
  xcodebuild test -workspace PennyPincher.xcworkspace -scheme PennyPincher \
    -destination 'platform=macOS' -skipPackagePluginValidation -allowProvisioningUpdates
  ```

  Unit tests don't need signing (add `CODE_SIGNING_ALLOWED=NO`). Running the app does: the Keychain needs the keychain access group, so set `DEVELOPMENT_TEAM`.
- **Signing in locally** (after #182): run the API on this Mac and create a test user with the CLI (it prompts for a password, so use a throwaway one):

  ```
  cd backend && go build -o /tmp/pp-api ./cmd/api
  PORT=8080 DB_PATH=/tmp/pp-dev.db /tmp/pp-api user add --username dev --role admin
  PORT=8080 DB_PATH=/tmp/pp-dev.db /tmp/pp-api
  ```

  The committed default for `PP_SERVER_URL` is already `http://localhost:8080`; then sign in as that user. To check as another user, add a second one and sign out and in.
- `SignInIntegrationTests` signs in for real against that setup. Its suite is disabled unless `TEST_RUNNER_PP_SERVER_URL`, `TEST_RUNNER_PP_TEST_USERNAME` and `TEST_RUNNER_PP_TEST_PASSWORD` are set on the `xcodebuild test` command.

## Quality

- Unit-test view models, money formatting, and change-indicator colour logic (including the Saving flip) with Swift Testing.
- Check the dark appearance and Full Keyboard Access; every control needs an accessibility label.
- Run `tuist generate`, then build and run the tests with `xcodebuild` (or `tuist test`) before finishing.
