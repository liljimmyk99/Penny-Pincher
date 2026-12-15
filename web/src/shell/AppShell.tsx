import { Menu } from "lucide-react";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useIsMobile } from "@/hooks/use-mobile";
import { Toaster } from "@/components/ui/sonner";
import { usePreferences } from "../api";
import { Brand } from "../components/Brand";
import { formatsFrom, formatsKey, getFormats, setFormats } from "../lib/format";
import { SETTINGS_PATH } from "./navigation";
import { ImportBanner } from "./importBanner/ImportBanner";
import { AccountMenu } from "./AccountMenu";
import { Dock } from "./Dock";
import { AppSidebar } from "./Sidebar";

/**
 * The frame every signed-in screen lives in: the floating dock on desktop (#334),
 * the navigation sheet below 768px (until the tab bar, #335), plus fluid main content.
 */
export function AppShell() {
  const isMobile = useIsMobile();
  const mainRef = useMainFocusOnNavigation();
  useSettingsShortcut();
  useSearchShortcut();

  return (
    <SidebarProvider>
      <a
        href="#main"
        className="absolute top-2 left-2 z-[100] -translate-y-[200%] rounded-md bg-card px-4 py-2 font-bold text-link focus:translate-y-0 inline-flex min-h-11 items-center"
      >
        Skip to content
      </a>
      {isMobile ? <AppSidebar /> : <Dock />}
      <div className="flex min-w-0 flex-1 flex-col">
        {isMobile ? (
          <PhoneTopBar />
        ) : (
          <div className="fixed top-3 right-4 z-40">
            <AccountMenu compact />
          </div>
        )}
        {/* min-w-0 lets wide cards scroll inside themselves, never the page. */}
        <main
          id="main"
          tabIndex={-1}
          ref={mainRef}
          className="min-w-0 flex-1 px-[clamp(1rem,4vw,2.5rem)] pt-8 pb-12 md:pb-28 focus:outline-none"
        >
          <FormatScope>
            <ImportBanner />
            <Outlet />
          </FormatScope>
        </main>
      </div>
      <Toaster />
    </SidebarProvider>
  );
}

/**
 * Applies the user's display formats (Settings › Preferences, #256) to
 * everything inside it: sets lib/format.ts's current formats before the
 * screens render, and remounts them when a format changes, so every amount
 * and date is redrawn (their data stays cached). Defaults until the
 * preferences load.
 */
function FormatScope({ children }: { children: ReactNode }) {
  const prefs = usePreferences().data;
  const next = prefs?.currency_symbol ? formatsFrom(prefs) : getFormats();
  const key = formatsKey(next);
  if (key !== formatsKey(getFormats())) setFormats(next);
  return <Fragment key={key}>{children}</Fragment>;
}

/** Below 768px: the brand and the button that opens the navigation sheet. */
function PhoneTopBar() {
  return (
    <header className="flex items-center gap-3 border-b border-sidebar-border bg-sidebar px-4 py-2 text-sidebar-foreground">
      <SidebarTrigger
        aria-label="Open navigation"
        aria-haspopup="dialog"
        className="text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-foreground focus-visible:ring-sidebar-ring"
      >
        <Menu className="size-5" />
      </SidebarTrigger>
      <Brand size="sm" />
    </header>
  );
}

/**
 * After moving to another page, focus its heading so keyboard and screen
 * reader users land on the new content. Not on first load.
 */
function useMainFocusOnNavigation() {
  const { pathname, state } = useLocation();
  const previous = useRef(pathname);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    // A screen asked to focus its own control ("/" to Search's box): leave focus there.
    if ((state as { focus?: boolean } | null)?.focus) return;
    const main = mainRef.current;
    (main?.querySelector<HTMLElement>("h1[tabindex]") ?? main)?.focus();
  }, [pathname, state]);

  return mainRef;
}

/** ⌘, (Ctrl+, elsewhere) opens Settings, as the account menu advertises. */
function useSettingsShortcut() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "," || event.altKey || event.shiftKey) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      navigate(SETTINGS_PATH);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);
}

/** True while typing in a field or with a dialog open, where "/" is just a character. */
function typingOrModal(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (el?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return true;
  return document.querySelector("[role='dialog'], [role='alertdialog']") !== null;
}

/** "/" jumps to Search with the box focused (#295). */
function useSearchShortcut() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (typingOrModal(event.target)) return;
      event.preventDefault();
      const box = document.getElementById("search-q");
      if (box) box.focus();
      else navigate("/search", { state: { focus: true } });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);
}
