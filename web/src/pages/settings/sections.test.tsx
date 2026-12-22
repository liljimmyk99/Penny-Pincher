import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { Toaster } from "@/components/ui/sonner";
import { ApiProvider, createApiClient, DEFAULT_PREFERENCES, meQueryKey, type Schemas } from "../../api";
import { createSession } from "../../auth";
import { SessionProvider } from "../../auth/SessionProvider";
import { fakeAuth, testMe } from "../../test/fakeAuth";
import { AccountSection } from "./account/AccountSection";
import { PreferencesSection } from "./PreferencesSection";
import { ServerSection } from "./ServerSection";

type Handler = (req: Request, url: URL) => Response | Promise<Response | undefined> | undefined;
type Call = { method: string; path: string; search: string; body?: unknown };

/**
 * Renders a section signed in as the test user, "Sam", with toasts. A request nobody answers fails.
 * @param ui - The section.
 * @param handler - Answers a request, or returns undefined.
 * @returns The calls so far, the fake auth and a user to act with.
 */
function renderSection(ui: ReactElement, handler: Handler) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    const body = req.method === "GET" || req.method === "DELETE" ? undefined : await req.clone().json();
    calls.push({ method: req.method, path: url.pathname, search: url.search, body });
    const answer = await handler(req, url);
    if (answer) return answer;
    throw new Error(`unexpected ${req.method} ${url.pathname}`);
  });
  const auth = fakeAuth("test-token");
  const session = createSession(auth);
  const api = createApiClient({
    baseUrl: "http://api.test",
    getToken: auth.getToken,
    onSessionError: session.end,
    fetch: fetchMock as unknown as typeof fetch,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(meQueryKey, { ...testMe, display_name: "Sam", email: null });
  render(
    <SessionProvider session={session}>
      <ApiProvider client={api} queryClient={queryClient}>
        {ui}
        <Toaster />
      </ApiProvider>
    </SessionProvider>,
  );
  return { calls, auth, user: userEvent.setup() };
}

/**
 * A time in December 2026.
 * @param day - The day of the month.
 * @returns An ISO 8601 timestamp, 10:00 UTC.
 */
const stamp = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`;
/**
 * A session as the API returns it.
 * @param id - Its id, also the day it was created.
 * @param current - Whether it is this device.
 * @param client - The client that signed in.
 * @returns The session.
 */
const session = (id: string, current = false, client: Schemas["Session"]["client"] = "unknown"): Schemas["Session"] => ({
  id,
  client,
  created_at: stamp(Number(id)),
  ends_at: "2027-01-30T10:00:00Z",
  last_used_at: stamp(Number(id) + 1),
  current,
});

describe("Account", () => {
  /**
   * An in-memory API for the sessions and the profile.
   * @param sessions - The sessions to start with.
   * @returns A handler for `renderSection`.
   */
  function accountBackend(sessions: Schemas["Session"][]) {
    let list = [...sessions];
    return (req: Request, url: URL) => {
      if (url.pathname === "/v1/sessions" && req.method === "GET") return Response.json({ items: list });
      if (url.pathname === "/v1/sessions" && req.method === "DELETE") {
        const revoked = list.filter((s) => !s.current).length;
        list = list.filter((s) => s.current);
        return Response.json({ revoked });
      }
      if (url.pathname.startsWith("/v1/sessions/") && req.method === "DELETE") {
        list = list.filter((s) => s.id !== url.pathname.split("/").pop());
        return new Response(null, { status: 204 });
      }
      if (url.pathname === "/v1/me" && req.method === "PATCH") {
        return req.json().then((body) => Response.json({ ...testMe, display_name: "Sam", email: null, ...body }));
      }
      return undefined;
    };
  }

  it("saves only the changed profile fields", async () => {
    const { calls, user } = renderSection(<AccountSection />, accountBackend([session("1", true)]));
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: "Email" }), "sam@example.com");
    await user.click(save);

    await screen.findByText("Profile saved");
    expect(calls.find((c) => c.method === "PATCH")).toMatchObject({ path: "/v1/me", body: { email: "sam@example.com" } });
  });

  it("lists sessions and signs out one other session", async () => {
    const { calls, user } = renderSection(
      <AccountSection />,
      accountBackend([session("1", true, "web"), session("2", false, "mac"), session("3")]),
    );
    const table = await screen.findByRole("table", { name: "Active sessions" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByRole("rowheader")).toHaveTextContent("Web Current");
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("Mac app");
    expect(within(rows[2]).getByRole("rowheader")).toHaveTextContent("Session");
    expect(within(rows[0]).queryByRole("button")).not.toBeInTheDocument();
    expect(within(rows[0]).getByText("Active now")).toBeInTheDocument();

    await user.click(within(rows[1]).getByRole("button", { name: /^Sign out Mac app, signed in / }));
    await screen.findByText("Mac app session signed out");
    expect(calls).toContainEqual(expect.objectContaining({ method: "DELETE", path: "/v1/sessions/2" }));
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(3));
  });

  it("signs out every other session after a confirm", async () => {
    const { calls, user } = renderSection(
      <AccountSection />,
      accountBackend([session("1", true), session("2"), session("3")]),
    );
    await screen.findByRole("table", { name: "Active sessions" });
    await user.click(screen.getByRole("button", { name: "Sign out all other sessions" }));

    const dialog = screen.getByRole("alertdialog", { name: "Sign out all other sessions?" });
    expect(dialog).toHaveTextContent("2 other sessions will be signed out right away. This browser stays signed in.");
    await user.click(within(dialog).getByRole("button", { name: "Sign out others" }));

    await screen.findByText("2 sessions signed out");
    expect(calls).toContainEqual(expect.objectContaining({ method: "DELETE", path: "/v1/sessions", search: "?others=true" }));
    expect(await screen.findByText(/No other sessions/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out all other sessions" })).not.toBeInTheDocument();
  });

  it("shows an error with Try again when sessions fail to load", async () => {
    let fail = true;
    const { user } = renderSection(<AccountSection />, (_req, url) => {
      if (url.pathname === "/v1/sessions") {
        return fail ? Response.json({ error: { code: "internal", message: "boom" } }, { status: 500 }) : Response.json({ items: [session("1", true)] });
      }
      return undefined;
    });
    expect(await screen.findByText(/Couldn’t load sessions/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Active sessions" })).toBeInTheDocument();
  });

  it("signs out of this browser", async () => {
    const { auth, user } = renderSection(<AccountSection />, accountBackend([session("1", true)]));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
});

describe("Preferences", () => {
  /**
   * An in-memory API for the preferences.
   * @param start - Fields that differ from the defaults.
   * @returns A handler for `renderSection`.
   */
  function prefsBackend(start: Partial<Schemas["Preferences"]> = {}) {
    let prefs = { ...DEFAULT_PREFERENCES, ...start };
    return async (req: Request, url: URL) => {
      if (url.pathname !== "/v1/me/preferences") return undefined;
      if (req.method === "PATCH") prefs = { ...prefs, ...((await req.json()) as object) };
      return Response.json(prefs);
    };
  }
  /**
   * The live preview of the formats.
   * @returns The element.
   */
  const preview = () => screen.getByTestId("format-preview");

  it("previews the chosen formats before saving", async () => {
    const { calls, user } = renderSection(<PreferencesSection />, prefsBackend());
    await waitFor(() => expect(preview()).toHaveTextContent("12/31/2026 · $1,234.56 · refund −$12.50 · week starts Sunday"));

    await user.click(screen.getByRole("combobox", { name: "Currency symbol" }));
    await user.click(screen.getByRole("option", { name: "€ Euro" }));
    await user.click(screen.getByRole("combobox", { name: "Number format" }));
    await user.click(screen.getByRole("option", { name: "1.234,56" }));
    await user.click(screen.getByRole("combobox", { name: "Date format" }));
    await user.click(screen.getByRole("option", { name: "DD/MM/YYYY" }));
    await user.click(screen.getByRole("combobox", { name: "First day of week" }));
    await user.click(screen.getByRole("option", { name: "Monday" }));

    expect(preview()).toHaveTextContent("31/12/2026 · €1.234,56 · refund −€12,50 · week starts Monday");
    expect(calls.filter((c) => c.method === "PATCH")).toEqual([]);
  });

  it("saves only what changed", async () => {
    const { calls, user } = renderSection(<PreferencesSection />, prefsBackend());
    const views = await screen.findByRole("radiogroup", { name: "Default income view on Summary" });
    await user.click(within(views).getByRole("radio", { name: "Gross" }));
    await user.click(
      within(screen.getByRole("radiogroup", { name: "Default landing month" })).getByRole("radio", { name: "Last viewed" }),
    );
    await user.click(screen.getByRole("button", { name: "Save preferences" }));

    expect(await screen.findByText("Preferences saved")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "PATCH").map((c) => c.body)).toEqual([
      { landing_month: "last_viewed", income_view: "gross" },
    ]);
  });

  it("saves what to open on and the three switches", async () => {
    const { calls, user } = renderSection(<PreferencesSection />, prefsBackend());
    const openOn = await screen.findByRole("radiogroup", { name: "Open the app on" });
    await user.click(within(openOn).getByRole("radio", { name: "Trends" }));
    await user.click(screen.getByRole("switch", { name: "Show cents" }));
    expect(preview()).toHaveTextContent("$1,235 · refund −$13");
    await user.click(screen.getByRole("switch", { name: "Compare with last month" }));
    await user.click(screen.getByRole("switch", { name: "Show “Unconfirmed” flags" }));
    await user.click(screen.getByRole("button", { name: "Save preferences" }));

    await screen.findByText("Preferences saved");
    expect(calls.filter((c) => c.method === "PATCH").map((c) => c.body)).toEqual([
      { open_on: "trends", show_cents: false, compare_last_month: false, show_unconfirmed: false },
    ]);
  });

  it("resets the form to the defaults", async () => {
    const { calls, user } = renderSection(
      <PreferencesSection />,
      prefsBackend({ currency_symbol: "£", date_format: "iso", nav_collapsed: true }),
    );
    await waitFor(() => expect(preview()).toHaveTextContent("2026-12-31 · £1,234.56"));
    await user.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(preview()).toHaveTextContent("12/31/2026 · $1,234.56");
    expect(screen.getByRole("button", { name: "Reset to defaults" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await screen.findByText("Preferences saved");
    expect(calls.filter((c) => c.method === "PATCH").map((c) => c.body)).toEqual([
      { currency_symbol: "$", date_format: "mdy" },
    ]);
  });
});

describe("Server", () => {
  it("shows Connected and the API version", async () => {
    renderSection(<ServerSection />, (_req, url) =>
      url.pathname === "/healthz" ? Response.json({ status: "ok", version: "1.2.3", uptime_seconds: 5 }) : undefined,
    );
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("1.2.3")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Server URL" })).toHaveAttribute("readonly");
  });

  it("shows Unreachable when the server can't be reached, and tests again", async () => {
    let down = true;
    const { user } = renderSection(<ServerSection />, (_req, url) => {
      if (url.pathname !== "/healthz") return undefined;
      if (down) return Promise.reject(new TypeError("Failed to fetch"));
      return Response.json({ status: "ok", version: "1.2.3", uptime_seconds: 5 });
    });
    expect(await screen.findByText("Unreachable")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Can’t reach the server");

    down = false;
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText("Connected")).toBeInTheDocument();
  });
});
