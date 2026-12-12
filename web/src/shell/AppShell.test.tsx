import { QueryClient } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ApiProvider, createApiClient, DEFAULT_PREFERENCES, meQueryKey, preferencesQueryKey, type Schemas } from "../api";
import { AppRoutes } from "../App";
import { createSession } from "../auth";
import { SessionProvider } from "../auth/SessionProvider";
import { fakeAuth, testMe } from "../test/fakeAuth";
import { shellFetch } from "../test/summary";

const member: Schemas["Me"] = { ...testMe };
const admin: Schemas["Me"] = {
  id: "2",
  username: "alex",
  email: "admin@example.com",
  display_name: "Alex Admin",
  role: "admin",
  must_change_password: false,
};

const NAV_ORDER = [
  "Summary",
  "Add entries",
  "Transactions",
  "Search",
  "Yearly",
  "Trends",
  "Templates",
  "Import",
];

function renderShell({
  me = member,
  path = "/",
  preferences,
}: { me?: Schemas["Me"]; path?: string; preferences?: Partial<Schemas["Preferences"]> } = {}) {
  const auth = fakeAuth("test-token");
  const session = createSession(auth);
  const api = createApiClient({
    baseUrl: "http://api.test",
    getToken: auth.getToken,
    onSessionError: session.end,
    fetch: vi.fn(shellFetch(me)) as unknown as typeof fetch,
  });
  // AuthGate has loaded /v1/me before the shell renders.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  queryClient.setQueryData(meQueryKey, me);
  if (preferences) queryClient.setQueryData(preferencesQueryKey, { ...DEFAULT_PREFERENCES, ...preferences });

  const ui = (
    <SessionProvider session={session}>
      <ApiProvider client={api} queryClient={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </ApiProvider>
    </SessionProvider>
  );
  let result = render(ui);
  const remount = () => {
    result.unmount();
    result = render(ui);
  };
  return { auth, queryClient, user: userEvent.setup(), remount, unmount: () => result.unmount() };
}

const nav = () => screen.getByRole("navigation", { name: "Main" });
const heading = () => screen.getByRole("heading", { level: 1 });
const accountButton = () => screen.getByRole("button", { name: /member|admin/i });

async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  accountButton().focus();
  await user.keyboard("{Enter}");
  return screen.findByRole("menu", { name: "Account" });
}

describe("sidebar navigation", () => {
  it("lists the screens in order and lands on Summary", () => {
    renderShell();
    const links = within(nav()).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(NAV_ORDER);
    expect(heading()).toHaveTextContent("Summary");
    expect(within(nav()).getByRole("link", { name: "Summary" })).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe("Summary · Penny Pincher");
  });

  it("navigates by keyboard and moves aria-current and focus", async () => {
    const { user } = renderShell({ path: "/summary" });
    within(nav()).getByRole("link", { name: "Transactions" }).focus();
    await user.keyboard("{Enter}");

    expect(heading()).toHaveTextContent("Transactions");
    expect(heading()).toHaveFocus();
    expect(within(nav()).getByRole("link", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
    expect(within(nav()).getByRole("link", { name: "Summary" })).not.toHaveAttribute("aria-current");
  });

  it("shows a not-found page for unknown addresses", () => {
    renderShell({ path: "/nowhere" });
    expect(heading()).toHaveTextContent("Page not found");
    expect(screen.getByRole("link", { name: "Go to Summary" })).toHaveAttribute("href", "/summary");
  });
});

describe("collapsing the sidebar", () => {
  it("collapses by keyboard and keeps link names, for this visit only", async () => {
    const { user, remount } = renderShell({ preferences: { nav_collapsed: false } });
    const toggle = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    toggle.focus();
    await user.keyboard("{Enter}");

    const expand = screen.getByRole("button", { name: "Expand sidebar" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(expand).toHaveFocus();
    for (const name of NAV_ORDER) expect(within(nav()).getByRole("link", { name })).toBeInTheDocument();

    // The next load starts from the saved preference again; nothing is kept in the browser.
    remount();
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    expect(document.cookie).toBe("");
    expect(window.localStorage.length).toBe(0);
  });

  it("starts collapsed when Start with nav collapsed is on", async () => {
    renderShell({ preferences: { nav_collapsed: true } });
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
  });

  it("applies the preference once it loads", async () => {
    renderShell(); // preferences come from the server (defaults: expanded)
    await waitFor(() => expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument());
  });
});

describe("format preferences (#256)", () => {
  it("redraws amounts when the formats change", async () => {
    const { queryClient } = renderShell({ path: "/summary?month=2020-03", preferences: {} });
    const tiles = await screen.findByRole("group", { name: "March 2020 totals" });
    await waitFor(() => expect(tiles).toHaveTextContent("$0.00"));

    act(() =>
      queryClient.setQueryData(preferencesQueryKey, {
        ...DEFAULT_PREFERENCES,
        currency_symbol: "€",
        number_format: "dot_comma",
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole("group", { name: "March 2020 totals" })).toHaveTextContent("€0,00"),
    );
    expect(screen.getByRole("group", { name: "March 2020 totals" })).not.toHaveTextContent("$");
  });
});

describe("phone width", () => {
  const desktop = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = (query: string) =>
      ({
        matches: query === "(max-width: 767px)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList;
  });
  afterEach(() => {
    window.matchMedia = desktop;
  });

  // The sheet hides the rest of the page from assistive tech while open, hence `hidden`.
  const openButton = () => screen.getByRole("button", { name: "Open navigation", hidden: true });

  it("opens the navigation in a sheet and closes it after picking a page", async () => {
    const { user } = renderShell({ path: "/summary" });
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /collapse sidebar/i })).not.toBeInTheDocument();
    expect(openButton()).toHaveAttribute("aria-expanded", "false");

    await user.click(openButton());
    const sheet = await screen.findByRole("dialog", { name: "Navigation" });
    expect(openButton()).toHaveAttribute("aria-expanded", "true");
    expect(within(nav()).getAllByRole("link").map((link) => link.textContent)).toEqual(NAV_ORDER);
    expect(within(sheet).getByRole("button", { name: /member/i })).toBeInTheDocument();

    await user.click(within(nav()).getByRole("link", { name: "Transactions" }));
    expect(heading()).toHaveTextContent("Transactions");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it("closes with Escape and returns focus to the menu button", async () => {
    const { user } = renderShell();
    await user.click(openButton());
    await screen.findByRole("dialog", { name: "Navigation" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(openButton()).toHaveFocus());
  });
});

describe("account menu", () => {
  it("shows who is signed in and the member's items", async () => {
    const { user } = renderShell();
    const menu = await openAccountMenu(user);

    expect(within(menu).getAllByText("sam")).toHaveLength(1); // no display name: the username once
    const items = within(menu).getAllByRole("menuitem").map((item) => item.textContent);
    expect(items).toEqual([
      expect.stringContaining("Settings"),
      expect.stringContaining("Import transactions"),
      expect.stringContaining("Export data"),
      "Change password",
      "Sign out",
    ]);
    expect(within(menu).queryByRole("menuitem", { name: /admin dashboard/i })).not.toBeInTheDocument();
  });

  it("offers the admin dashboard to admins", async () => {
    const { user } = renderShell({ me: admin });
    expect(accountButton()).toHaveTextContent("Alex Admin");
    const menu = await openAccountMenu(user);
    expect(within(menu).getByText("Alex Admin")).toBeInTheDocument();
    expect(within(menu).getByText("alex")).toBeInTheDocument(); // the username

    await user.click(within(menu).getByRole("menuitem", { name: "Admin dashboard" }));
    expect(heading()).toHaveTextContent("Admin dashboard");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("hides the admin dashboard from members who type its address", () => {
    renderShell({ path: "/admin" });
    expect(heading()).toHaveTextContent("Page not found");
  });

  it("offers no theme choice: the app is always dark", async () => {
    const { user } = renderShell();
    const menu = await openAccountMenu(user);
    expect(within(menu).queryByRole("group", { name: "Appearance" })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("menuitemradio")).not.toBeInTheDocument();
  });

  it("opens Settings from the menu and with the keyboard shortcut", async () => {
    const { user } = renderShell();
    const menu = await openAccountMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Settings" }));
    expect(heading()).toHaveTextContent("Settings");

    await user.click(within(nav()).getByRole("link", { name: "Yearly" }));
    expect(heading()).toHaveTextContent("Yearly");
    await user.keyboard("{Control>},{/Control}");
    expect(heading()).toHaveTextContent("Settings");
  });

  it("closes with Escape and returns focus to the account button", async () => {
    const { user } = renderShell();
    await openAccountMenu(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(accountButton()).toHaveFocus();
  });

  it("signs out", async () => {
    const { user, auth } = renderShell();
    const menu = await openAccountMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
});
