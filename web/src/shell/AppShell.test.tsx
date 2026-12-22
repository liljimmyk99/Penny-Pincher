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

const DOCK_ORDER = ["Summary", "Transactions", "Trends", "Yearly", "Import", "Search", "Settings"];
const TAB_ORDER = ["Summary", "Transactions", "Trends", "More"];

/**
 * Renders every route in the shell for a signed-in user, with a fake API.
 * @param options - The user, the first address, and preferences to have loaded already.
 * @returns The fakes and a user to act with. `remount` renders the same app again, as a reload
 *   would, with its cache kept.
 */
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

/**
 * The main navigation: the dock or the tab bar.
 * @returns The element.
 */
const nav = () => screen.getByRole("navigation", { name: "Main" });
/**
 * The page's title.
 * @returns The `h1`.
 */
const heading = () => screen.getByRole("heading", { level: 1 });
/**
 * The button that opens the account menu.
 * @returns The element.
 */
const accountButton = () => screen.getByRole("button", { name: /member|admin/i });

/**
 * Opens the account menu from the keyboard.
 * @param user - The user to act as.
 * @returns The open menu.
 */
async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  accountButton().focus();
  await user.keyboard("{Enter}");
  return screen.findByRole("menu", { name: "Account" });
}

describe("dock navigation", () => {
  it.each([
    ["transactions", "Transactions"],
    ["trends", "Trends"],
    ["yearly", "Yearly"],
  ] as const)("opens on %s when Preferences says so", async (open_on, title) => {
    renderShell({ preferences: { open_on } });
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });

  it("waits for the preferences before leaving /, showing no screen first", async () => {
    renderShell();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "Summary" })).toBeInTheDocument();
  });

  it("lists the screens in order and lands on Summary", () => {
    renderShell({ preferences: {} });
    const links = within(nav()).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(DOCK_ORDER);
    expect(within(nav()).getByRole("button", { name: "Add" })).toBeInTheDocument();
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

describe("no sidebar on desktop", () => {
  it("has no collapse control", () => {
    renderShell();
    expect(screen.queryByRole("button", { name: /sidebar/i })).not.toBeInTheDocument();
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

  it("shows the tab bar, with More active on pages reached from it", async () => {
    const { user } = renderShell({ path: "/summary" });
    expect(within(nav()).getAllByRole("link").map((l) => l.textContent || l.getAttribute("aria-label"))).toEqual(TAB_ORDER);
    expect(within(nav()).getByRole("link", { name: "Summary" })).toHaveAttribute("aria-current", "page");

    await user.click(within(nav()).getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("dialog", { name: "Add entry" })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(within(nav()).getByRole("link", { name: "More" }));
    expect(heading()).toHaveTextContent("More");
    expect(within(nav()).getByRole("link", { name: "More" })).toHaveAttribute("aria-current", "page");
    await user.click(screen.getByRole("link", { name: /Yearly/ }));
    expect(heading()).toHaveTextContent("Yearly");
    expect(within(nav()).getByRole("link", { name: "More" })).toHaveAttribute("aria-current", "page");
    await user.click(screen.getAllByRole("link", { name: "More" }).find((l) => !nav().contains(l))!);
    expect(heading()).toHaveTextContent("More");
  });

  it("lists Admin on More for admins only", () => {
    const first = renderShell({ path: "/more" });
    expect(screen.getByRole("link", { name: /Settings/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Admin/ })).not.toBeInTheDocument();
    first.unmount();
    renderShell({ me: admin, path: "/more" });
    expect(screen.getByRole("link", { name: /Admin/ })).toBeInTheDocument();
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
    expect(heading()).toHaveTextContent("Settings");
    expect(document.querySelector('section[data-section="admin"]')).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("hides the admin sections from members who type their address", () => {
    const first = renderShell({ path: "/settings/admin" });
    expect(heading()).toHaveTextContent("Page not found");
    first.unmount();
    renderShell({ path: "/settings/backups" });
    expect(heading()).toHaveTextContent("Page not found");
  });

  it("sends /admin to Settings › Admin", () => {
    renderShell({ me: admin, path: "/admin" });
    expect(document.querySelector('section[data-section="admin"]')).toBeInTheDocument();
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
