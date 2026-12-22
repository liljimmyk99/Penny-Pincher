import type { ReactElement } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { LoadingSection } from "@/components/LoadingSection";
import { usePreferences } from "./api";
import { AddEntriesPage } from "./pages/add/AddEntriesPage";
import { ImportPage } from "./pages/import/ImportPage";
import { MorePage } from "./pages/more/MorePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SearchPage } from "./pages/search/SearchPage";
import { SummaryPage } from "./pages/summary/SummaryPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { TrendsPage } from "./pages/trends/TrendsPage";
import { YearlyPage } from "./pages/yearly/YearlyPage";
import { TransactionsPage } from "./pages/transactions/TransactionsPage";
import { AppShell } from "./shell/AppShell";
import { ADD_ITEM, ADMIN_PATH, EXPORT_PATH, MORE_PATH, NAV_ITEMS, SETTINGS_PATH } from "./shell/navigation";

/** What each placeholder says until its screen is built. */
const DESCRIPTIONS: Record<string, string> = {};

/** Screens that are built; every other nav item shows its placeholder. */
const SCREENS: Record<string, ReactElement> = {
  "/add": <AddEntriesPage />,
  "/import": <ImportPage />,
  "/search": <SearchPage />,
  "/summary": <SummaryPage />,
  "/transactions": <TransactionsPage />,
  "/trends": <TrendsPage />,
  "/yearly": <YearlyPage />,
};

/**
 * The signed-in app (AuthGate has already loaded `/v1/me`).
 * @returns The routes inside a router based at the path the app is served under.
 */
export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppRoutes />
    </BrowserRouter>
  );
}

/**
 * Every route, inside the app shell. Tests render this in a MemoryRouter.
 * @returns The route table.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OpenOn />} />
        {/* Settings has its own routes below; /add is not a dock item. */}
        {[...NAV_ITEMS.filter(({ path }) => path !== SETTINGS_PATH), ADD_ITEM].map(
          ({ path, label }) => (
            <Route
              key={path}
              path={path}
              element={SCREENS[path] ?? <PlaceholderPage title={label} description={DESCRIPTIONS[path]} />}
            />
          ),
        )}
        <Route path={MORE_PATH} element={<MorePage />} />
        <Route path={SETTINGS_PATH} element={<SettingsPage />} />
        <Route path={`${SETTINGS_PATH}/:section`} element={<SettingsPage />} />
        {/* Templates moved into Settings (#345); keep ?template= for old links. */}
        <Route path="/templates" element={<TemplatesRedirect />} />
        {/* Categories & sources moved into Settings (#254). */}
        <Route path="/categories" element={<Navigate to={`${SETTINGS_PATH}/categories`} replace />} />
        {/* Export moved into Settings › Data (#258). */}
        <Route path="/export" element={<Navigate to={EXPORT_PATH} replace />} />
        <Route path="/admin" element={<Navigate to={ADMIN_PATH} replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

/**
 * "/" goes to the screen chosen in Preferences; Summary if they can't be read.
 * @returns A loading placeholder until the preferences load, then a redirect.
 */
function OpenOn() {
  const prefs = usePreferences();
  if (prefs.isPending) return <LoadingSection label="preferences" rows={4} />;
  return <Navigate to={`/${prefs.data?.open_on ?? "summary"}`} replace />;
}

/**
 * Sends `/templates` to Settings › Templates with its query string.
 * @returns The redirect.
 */
function TemplatesRedirect() {
  const { search } = useLocation();
  return <Navigate to={`${SETTINGS_PATH}/templates${search}`} replace />;
}
