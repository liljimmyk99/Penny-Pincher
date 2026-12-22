import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import readme from "../../README.md?raw";
import { ApiProvider, createApiClient, meQueryKey } from "../api";
import { AppRoutes } from "../App";
import { createSession } from "../auth";
import { SessionProvider } from "../auth/SessionProvider";
import { monthOf, todayISO } from "../lib/dates";
import { fakeAuth, testMe } from "../test/fakeAuth";
import { shellFetch } from "../test/summary";
import { displayKey, SHORTCUTS } from "./registry";
import { keyName } from "./useShortcuts";

const month = monthOf(todayISO());
const expense = (n: number, merchant: string) => ({
  id: `e${n}`,
  date: `${month}-0${n}`,
  amount_cents: 1000 * n,
  category_id: "c1",
  merchant: { id: `m${n}`, name: merchant },
  note: null,
  type: "expense",
  confirmed: true,
  refunded_expense_id: null,
  refunded_total_cents: 0,
  last_refund_date: null,
  label_ids: [],
});

/**
 * Renders the signed-in app with a fake API that has two expenses this month.
 * @param path - The first address.
 * @returns A user to act with.
 */
function renderApp(path = "/summary") {
  const auth = fakeAuth("test-token");
  const session = createSession(auth);
  const shell = shellFetch(testMe);
  const api = createApiClient({
    baseUrl: "http://api.test",
    getToken: auth.getToken,
    onSessionError: session.end,
    fetch: (async (req: Request) =>
      new URL(req.url).pathname === "/v1/expenses"
        ? Response.json({ items: [expense(1, "Corner Store"), expense(2, "Book Shop")], next_cursor: null })
        : shell(req)) as unknown as typeof fetch,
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
 * Waits for the page with this title.
 * @param name - The h1.
 * @returns The heading.
 */
const page = (name: string) => screen.findByRole("heading", { level: 1, name });

test("n, i and r open the Add entry dialog as an expense, income or refund", async () => {
  const user = renderApp();
  await page("Summary");

  await user.keyboard("n");
  expect(within(screen.getByRole("dialog")).getByRole("switch", { name: "This is a refund" })).not.toBeChecked();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.keyboard("i");
  expect(within(screen.getByRole("dialog")).getByRole("radio", { name: "Income" })).toBeChecked();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.keyboard("r");
  expect(within(screen.getByRole("dialog")).getByRole("switch", { name: "This is a refund" })).toBeChecked();
});

test("g then a letter changes page; single keys are ignored while typing", async () => {
  const user = renderApp();
  await page("Summary");

  await user.keyboard("gt");
  await page("Transactions");

  await user.click(screen.getByRole("searchbox", { name: /filter/i }));
  await user.keyboard("gsn");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Transactions" })).toBeInTheDocument();
});

test("rows: j and k move, e edits, Shift+Backspace asks before deleting", async () => {
  const user = renderApp("/transactions");
  await screen.findByRole("button", { name: /^Edit expense Corner Store/ });

  await user.keyboard("j");
  const first = document.activeElement as HTMLElement;
  await user.keyboard("j");
  expect(document.activeElement).not.toBe(first);
  await user.keyboard("k");
  expect(document.activeElement).toBe(first);

  await user.keyboard("{Shift>}{Backspace}{/Shift}");
  expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

  first.focus();
  await user.keyboard("e");
  expect(await screen.findByRole("dialog", { name: /edit expense/i })).toBeInTheDocument();
});

test("? lists the shortcuts and Mod+K runs one", async () => {
  const user = renderApp();
  await page("Summary");

  await user.keyboard("?");
  const help = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
  await user.type(within(help).getByRole("searchbox", { name: "Search shortcuts" }), "refund");
  expect(within(help).getAllByRole("listitem")).toHaveLength(1);
  await user.keyboard("{Escape}{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.keyboard("{Control>}k{/Control}");
  await user.type(screen.getByPlaceholderText("Find an action"), "trends");
  await user.keyboard("{Enter}");
  await page("Trends");
});

test("switched off in Settings, single keys do nothing but Mod+K still works", async () => {
  const user = renderApp("/settings/shortcuts");
  await user.click(await screen.findByRole("switch", { name: "Keyboard shortcuts" }));
  (document.activeElement as HTMLElement).blur();

  await user.keyboard("n?");
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.keyboard("{Control>}k{/Control}");
  expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
});

test("AltGr characters are not read as Ctrl combinations", () => {
  const event = { key: "[", ctrlKey: true, metaKey: false, shiftKey: false, getModifierState: () => true };
  expect(keyName(event as unknown as KeyboardEvent)).toBe("[");
  fireEvent.keyDown(window, { key: "n", repeat: true });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("web/README.md lists every shortcut", () => {
  const rows = readme.split("\n");
  for (const s of SHORTCUTS) {
    const keys = s.keys.map((k) => `\`${displayKey(k, false)}\``).join(" or ");
    expect(rows, s.id).toContain(`| ${keys} | ${s.label} |`);
  }
});
