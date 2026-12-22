import { QueryClient } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ApiProvider, createApiClient, meQueryKey } from "../../api";
import { AppRoutes } from "../../App";
import { createSession } from "../../auth";
import { SessionProvider } from "../../auth/SessionProvider";
import { fakeAuth, testMe } from "../../test/fakeAuth";
import { shellFetch } from "../../test/summary";

/**
 * Renders the whole app, signed in as the test user, at an address.
 * @param path - The address.
 * @returns A user to act with.
 */
function renderAt(path: string) {
  const auth = fakeAuth("test-token");
  const session = createSession(auth);
  const api = createApiClient({
    baseUrl: "http://api.test",
    getToken: auth.getToken,
    onSessionError: session.end,
    fetch: vi.fn(shellFetch(testMe)) as unknown as typeof fetch,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  queryClient.setQueryData(meQueryKey, testMe);
  render(
    <SessionProvider session={session}>
      <ApiProvider client={api} queryClient={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </ApiProvider>
    </SessionProvider>,
  );
  return userEvent.setup();
}

/**
 * The page's title.
 * @returns The element.
 */
const heading = () => screen.getByRole("heading", { level: 1 });
/**
 * The list of sections.
 * @returns The element.
 */
const sectionsNav = () => screen.getByRole("navigation", { name: "Settings sections" });
const SECTIONS = ["Account", "Preferences", "Keyboard shortcuts", "Categories & income", "Merchants", "Templates", "Data", "Server"];
const SECTION_LINKS = SECTIONS.length;

describe("Settings on a desktop", () => {
  it("opens on Account with a secondary nav of every section", () => {
    renderAt("/settings");
    expect(heading()).toHaveTextContent("Settings");
    const links = within(sectionsNav()).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([...SECTIONS.slice(0, 7), `Server · ${window.location.host} (read-only)`]);
    expect(within(sectionsNav()).getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("region", { name: "Account" })[0]).toHaveAttribute("data-section", "account");
  });

  it("shows no Admin or Backups tab to members", () => {
    renderAt("/settings");
    const names = within(sectionsNav()).getAllByRole("link").map((l) => l.textContent);
    expect(names).not.toContain("Admin");
    expect(names).not.toContain("Backups");
  });

  it("moves between sections", async () => {
    const user = renderAt("/settings/account");
    await user.click(within(sectionsNav()).getByRole("link", { name: "Categories & income" }));
    expect(within(sectionsNav()).getByRole("link", { name: "Categories & income" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("region", { name: "Expense categories" })).toBeInTheDocument();
  });

  it("sends the old Categories & sources address to its Settings section", async () => {
    renderAt("/categories");
    expect(within(sectionsNav()).getByRole("link", { name: "Categories & income" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("region", { name: "Income sources" })).toBeInTheDocument();
  });

  it("shows not found for an unknown section", () => {
    renderAt("/settings/appearance");
    expect(heading()).toHaveTextContent("Page not found");
  });

  it("has no Categories & sources item in the dock, and Settings is there", () => {
    renderAt("/settings");
    const main = screen.getByRole("navigation", { name: "Main" });
    expect(within(main).queryByRole("link", { name: /categories/i })).not.toBeInTheDocument();
    expect(within(main).getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  });
});

describe("Settings at phone width", () => {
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

  it("lists the sections in groups, then opens one with a way back", async () => {
    const user = renderAt("/settings");
    expect(heading()).toHaveTextContent("Settings");
    for (const group of ["You", "Your lists", "Data & server"]) {
      expect(screen.getByRole("list", { name: group })).toBeInTheDocument();
    }
    expect(within(sectionsNav()).getAllByRole("link")).toHaveLength(SECTION_LINKS + 1); // + the profile row

    expect(within(sectionsNav()).getByRole("link", { name: /^sam/ })).toHaveTextContent(/session|Signed in/);
    await user.click(screen.getByRole("link", { name: /^Server/ }));
    expect(heading()).toHaveTextContent("Server");
    await user.click(screen.getByRole("link", { name: "All settings" }));
    expect(heading()).toHaveTextContent("Settings");
    expect(screen.getByRole("list", { name: "You" })).toBeInTheDocument();
  });
});
