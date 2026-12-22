import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { ApiProvider, createApiClient, DEFAULT_PREFERENCES, type Schemas } from "../../api";
import { TransactionsPage } from "./TransactionsPage";
import { Toaster } from "../../components/ui/sonner";

const MONTH = "2020-03";
const stamp = "2020-01-01T00:00:00Z";

/**
 * A category as the API returns it.
 * @param id - Its id, also used as its sort order.
 * @param name - Its name.
 * @param extra - Fields to change.
 * @returns The category.
 */
const category = (id: string, name: string, extra: Partial<Schemas["Category"]> = {}): Schemas["Category"] => ({
  id,
  name,
  color: null,
  is_saving: false,
  is_protected: false,
  sort_order: Number(id),
  created_at: stamp,
  updated_at: stamp,
  ...extra,
});

/**
 * An income source as the API returns it. Id "9" is protected.
 * @param id - Its id, also used as its sort order.
 * @param name - Its name.
 * @returns The source.
 */
const source = (id: string, name: string): Schemas["IncomeSource"] => ({
  id,
  name,
  is_protected: id === "9",
  has_entries: true,
  sort_order: Number(id),
  created_at: stamp,
  updated_at: stamp,
});

const coffee = { id: "m1", name: "Corner Coffee" };
const store = { id: "m2", name: "Corner Store" };
const bank = { id: "m3", name: "Brokerage" };

/**
 * A confirmed expense as the API returns it; a negative amount makes it a refund.
 * @param id - Its id.
 * @param merchant - Its merchant.
 * @param extra - Fields to change.
 * @returns The expense.
 */
function expense(id: string, merchant: Schemas["Merchant"], extra: Partial<Schemas["Expense"]>): Schemas["Expense"] {
  const amount = extra.amount_cents ?? 1000;
  return {
    id,
    date: "2020-03-10",
    amount_cents: amount,
    type: amount < 0 ? "refund" : "expense",
    category_id: "2",
    merchant,
    note: null,
    refunded_expense_id: null,
    refunded_total_cents: 0,
    last_refund_date: null,
    label_ids: [],
    confirmed: true,
    template_apply_id: null,
    import_id: null,
    created_at: stamp,
    updated_at: stamp,
    ...extra,
  };
}

/**
 * A confirmed paycheck as the API returns it.
 * @param id - Its id.
 * @param extra - Fields to change.
 * @returns The entry.
 */
function income(id: string, extra: Partial<Schemas["IncomeEntry"]>): Schemas["IncomeEntry"] {
  return {
    id,
    date: "2020-03-15",
    income_source_id: "1",
    gross_cents: 300000,
    gross_taxable_cents: 280000,
    net_cents: 210000,
    note: "Paycheck",
    confirmed: true,
    template_apply_id: null,
    import_id: null,
    created_at: stamp,
    updated_at: stamp,
    ...extra,
  };
}

type State = ReturnType<typeof fakeBackend>["state"];

/**
 * An in-memory API for the routes this screen uses. Set `state.patchError` to make every edit fail.
 * @param setup - Changes the starting state.
 * @returns Its state, the calls that changed something, and the `fetch` to use.
 */
function fakeBackend(setup?: (state: State) => void) {
  const state = {
    categories: [category("1", "Saving", { is_saving: true }), category("2", "Food"), category("3", "Household"), category("9", "Other", { is_protected: true })],
    sources: [source("1", "Employer A"), source("2", "Side job"), source("9", "Other")],
    expenses: [
      expense("e1", coffee, { date: "2020-03-20", amount_cents: 450, note: "Latte" }),
      expense("e2", store, { date: "2020-03-12", category_id: "3", amount_cents: 5000, note: "Lamp", refunded_total_cents: -2000 }),
      expense("e3", store, { date: "2020-03-14", category_id: "3", amount_cents: -2000, refunded_expense_id: "e2" }),
      expense("e4", bank, { date: "2020-03-01", category_id: "1", amount_cents: 30000, confirmed: false }),
      expense("e5", coffee, { date: "2020-02-11", amount_cents: 700 }),
    ],
    income: [
      income("i1", {}),
      income("i2", { date: "2020-03-05", income_source_id: "2", gross_cents: 50000, gross_taxable_cents: 0, net_cents: 50000, note: null, confirmed: false }),
      income("i3", { date: "2020-02-15" }),
    ],
    patchError: null as null | { status: number; body: unknown },
    showUnconfirmed: true,
  };
  setup?.(state as State);
  const calls: { method: string; path: string; body?: unknown }[] = [];

  /** Like the API: an expense's refund total and latest refund date are computed when read. */
  function view(e: Schemas["Expense"]): Schemas["Expense"] {
    if (e.amount_cents < 0) return { ...e, refunded_total_cents: 0, last_refund_date: null };
    const refunds = state.expenses.filter((r) => r.refunded_expense_id === e.id);
    return {
      ...e,
      refunded_total_cents: refunds.reduce((sum, r) => sum + r.amount_cents, 0),
      last_refund_date: refunds.map((r) => r.date).sort().at(-1) ?? null,
    };
  }

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const q = url.searchParams;
    const body = req.method === "PATCH" || req.method === "PUT" ? await req.json() : undefined;
    if (req.method !== "GET") calls.push({ method: req.method, path, body });

    if (req.method === "GET" && path === "/v1/me/preferences") return Response.json({ ...DEFAULT_PREFERENCES, show_unconfirmed: state.showUnconfirmed });
    if (req.method === "GET" && path === "/v1/labels") return Response.json({ items: [{ id: "l1", name: "Unnecessary", expense_count: 0 }] });
    const labelled = /^\/v1\/expenses\/(\w+)\/labels$/.exec(path);
    if (labelled && req.method === "PUT") {
      const e = state.expenses.find((x) => x.id === labelled[1])!;
      Object.assign(e, { label_ids: (body as { label_ids: string[] }).label_ids });
      return Response.json(view(e));
    }
    if (req.method === "GET" && path === "/v1/categories") return Response.json({ items: state.categories });
    if (req.method === "GET" && path === "/v1/income-sources") return Response.json({ items: state.sources });
    if (req.method === "GET" && path === "/v1/merchants") return Response.json({ items: [], next_cursor: null });
    if (req.method === "GET" && path === "/v1/expenses") {
      const month = q.get("month");
      const from = q.get("from") ?? "";
      const to = q.get("to") ?? "9999";
      const type = q.get("type");
      const items = state.expenses
        .filter((e) => (month ? e.date.startsWith(month) : e.date >= from && e.date <= to))
        .filter((e) => !type || (type === "refund") === e.amount_cents < 0)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map(view);
      return Response.json({ items, next_cursor: null });
    }
    if (req.method === "GET" && path === "/v1/income-entries") {
      const items = state.income.filter((e) => e.date.startsWith(q.get("month")!)).sort((a, b) => b.date.localeCompare(a.date));
      return Response.json({ items, next_cursor: null });
    }
    const m = /^\/v1\/(expenses|income-entries)\/(\w+)$/.exec(path);
    if (m) {
      const list = (m[1] === "expenses" ? state.expenses : state.income) as { id: string }[];
      const index = list.findIndex((e) => e.id === m[2]);
      if (index < 0) return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
      if (req.method === "GET") return Response.json(view(state.expenses[index]));
      if (req.method === "DELETE") {
        list.splice(index, 1);
        for (const e of state.expenses) if (e.refunded_expense_id === m[2]) e.refunded_expense_id = null;
        return new Response(null, { status: 204 });
      }
      if (req.method === "PATCH") {
        if (state.patchError) return Response.json(state.patchError.body, { status: state.patchError.status });
        const patch = body as Record<string, unknown>;
        if ("merchant_name" in patch) patch.merchant = { id: "mx", name: patch.merchant_name };
        list[index] = { ...list[index], confirmed: true, ...patch } as { id: string };
        return Response.json(m[1] === "expenses" ? view(list[index] as Schemas["Expense"]) : list[index]);
      }
    }
    return Response.json({ error: { code: "not_found", message: `No route ${req.method} ${path}` } }, { status: 404 });
  }

  return { state, calls, fetch: vi.fn((req: Request) => handle(req)) };
}

/**
 * Shows the current address, so a test can read it.
 * @returns A line of text.
 */
function LocationProbe() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search + loc.hash}</p>;
}

/**
 * Renders Transactions on a fresh fake API, with toasts.
 * @param path - The address to open.
 * @param setup - Changes the starting state.
 * @returns The fake API and a user to act with.
 */
function renderPage(path = `/transactions?month=${MONTH}`, setup?: (state: State) => void) {
  const backend = fakeBackend(setup);
  const client = createApiClient({
    baseUrl: "http://api.test",
    getToken: () => "tok",
    fetch: backend.fetch as unknown as typeof fetch,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/transactions"
            element={
              <>
                <TransactionsPage />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
      <Toaster />
    </ApiProvider>,
  );
  return { backend, user: userEvent.setup() };
}

const INCOME = `/transactions?month=${MONTH}&tab=income`;
/**
 * The income table.
 * @returns The element.
 */
const incomeTable = () => within(screen.getByRole("region", { name: /^Income/ })).getByRole("table");
/**
 * The expenses table.
 * @returns The element.
 */
const expenseTable = () => within(screen.getByRole("region", { name: /^Expenses/ })).getByRole("table");
/**
 * The expenses table's rows, without its heading.
 * @returns The elements.
 */
const expenseRows = () => within(expenseTable()).getAllByRole("row").slice(1);
/**
 * The text of each row's merchant cell, badges included.
 * @returns The texts, in order.
 */
const merchantsShown = () => expenseRows().map((r) => within(r).getAllByRole("cell")[1].textContent);
/**
 * Picks a category (or "All categories") in the page's category select.
 * @param user - The user to act as.
 * @param option - The option's name.
 */
async function pickCategory(user: ReturnType<typeof userEvent.setup>, option: string | RegExp) {
  await user.click(screen.getByRole("combobox", { name: "Category" }));
  await user.click(await screen.findByRole("option", { name: option }));
}
/**
 * The expenses' count and total.
 * @returns The element.
 */
const footer = () => within(screen.getByRole("region", { name: /^Expenses/ })).getByRole("status");
/**
 * The income entries' count and total.
 * @returns The element.
 */
const incomeCount = () => within(screen.getByRole("region", { name: /^Income/ })).getByRole("status");

/** Waits until the expenses have loaded. */
async function ready() {
  await screen.findAllByRole("cell", { name: /Corner Coffee/ });
}
/** Waits until the income entries have loaded. */
async function readyIncome() {
  await screen.findByRole("cell", { name: "Paycheck" });
}

describe("TransactionsPage: tabs", () => {
  it("drops the unconfirmed flags, but keeps Confirm, when Preferences turns them off", async () => {
    renderPage(INCOME, (s) => {
      s.showUnconfirmed = false;
    });
    await readyIncome();
    await waitFor(() => expect(within(incomeTable()).queryByText("Unconfirmed")).not.toBeInTheDocument());
    expect(within(incomeTable()).getAllByRole("row")[2]).toHaveAttribute("data-variant", "default");
    expect(within(incomeTable()).getByRole("button", { name: /^Confirm/ })).toBeInTheDocument();
  });

  it("lists the month's income on the Income tab with a count and net total", async () => {
    renderPage(INCOME);
    await readyIncome();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Transactions");
    expect(screen.getByRole("group", { name: "Month" })).toHaveTextContent("March 2020");
    const rows = within(incomeTable()).getAllByRole("row");
    expect(rows).toHaveLength(3); // header, two entries
    expect(within(incomeTable()).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Date", "Source", "Note", "Gross", "Net", "Actions"]);
    expect(rows[1]).toHaveTextContent("Mar 15Employer APaycheck$3,000.00$2,100.00");
    expect(rows[2]).toHaveTextContent("Mar 5Side job—Unconfirmed$500.00$500.00");
    expect(rows[2]).toHaveAttribute("data-variant", "unconfirmed");
    expect(incomeCount()).toHaveTextContent("2 entries · $2,600.00 net");
    expect(screen.queryByRole("table", { name: "Expenses" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Category" })).not.toBeInTheDocument();
  });

  it("switches between Expenses and Income and keeps the tab in the address", async () => {
    const { user } = renderPage();
    await ready();
    expect(screen.getByRole("radio", { name: "Expenses" })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Income" }));
    await readyIncome();
    expect(screen.getByTestId("location")).toHaveTextContent("tab=income");

    await user.click(screen.getByRole("radio", { name: "Expenses" }));
    await ready();
    expect(screen.getByTestId("location")).not.toHaveTextContent("tab=");
  });

  it("filters and sorts income, and opens the editor from a row click", async () => {
    const { user } = renderPage(INCOME);
    await readyIncome();

    await user.type(screen.getByRole("searchbox", { name: "Filter by merchant or note" }), "side");
    expect(within(incomeTable()).getAllByRole("row")).toHaveLength(2);
    expect(incomeCount()).toHaveTextContent("Showing 1 of 2 entries · $500.00 net");
    await user.clear(screen.getByRole("searchbox"));

    await user.click(within(incomeTable()).getByRole("button", { name: "Date" }));
    expect(within(incomeTable()).getAllByRole("row")[1]).toHaveTextContent("Side job");
    expect(screen.getByTestId("location")).toHaveTextContent("sort=date&order=asc");

    await user.click(within(incomeTable()).getByText("Mar 15"));
    expect(await screen.findByRole("dialog", { name: "Edit income entry" })).toBeInTheDocument();
  });
});

describe("TransactionsPage: spending", () => {
  it("offers a category select with a count for each category that has entries, and no category chart", async () => {
    const { user } = renderPage();
    await ready();

    await user.click(screen.getByRole("combobox", { name: "Category" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["All categories", "Saving · 1", "Food · 1", "Household · 2"]);
    expect(screen.queryByRole("region", { name: "Spending by category" })).not.toBeInTheDocument();
  });

  it("shows no refund tiles in a month without refunds", async () => {
    renderPage(undefined, (state) => {
      state.expenses = state.expenses.filter((e) => e.amount_cents > 0);
    });
    await ready();

    expect(screen.queryByRole("region", { name: "Refunds this month" })).not.toBeInTheDocument();
  });

  it("styles refunds and flags unconfirmed template copies", async () => {
    renderPage();
    await ready();

    expect(merchantsShown()).toEqual([
      "Corner Coffee",
      "Corner StorePartial refundRefund for Corner Store · Mar 12 · $50.00",
      "Corner StorePartly refunded · −$20.00 on Mar 14 · net $30.00",
      "BrokerageUnconfirmed",
    ]);
    const [, refund, original, unconfirmed] = expenseRows();
    expect(refund).toHaveAttribute("data-refund");
    expect(refund).toHaveAttribute("data-variant", "refund");
    expect(within(refund).getByText("−$20.00")).toHaveClass("text-refund-text");
    expect(within(refund).getByText("Partial refund")).toHaveAttribute("data-tag", "partial");
    expect(within(refund).getByText("Partial refund")).toHaveAttribute("data-variant", "refund");
    expect(original).not.toHaveAttribute("data-refund");
    expect(original).toHaveAttribute("data-variant", "default");
    // Partly refunded: the amount stays as logged; the net is display-only.
    expect(within(original).getByText("$50.00").tagName).not.toBe("S");
    expect(unconfirmed).toHaveAttribute("data-variant", "unconfirmed");
  });

  it("filters the expense list from the category select, and clears it again", async () => {
    const { user } = renderPage();
    await ready();

    await pickCategory(user, "Household · 2");
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveTextContent("Household · 2");
    expect(merchantsShown()).toEqual([
      "Corner StorePartial refundRefund for Corner Store · Mar 12 · $50.00",
      "Corner StorePartly refunded · −$20.00 on Mar 14 · net $30.00",
    ]);
    expect(footer()).toHaveTextContent("Showing 2 of 4 entries · $30.00");
    expect(screen.getByTestId("location")).toHaveTextContent("category=3");

    await pickCategory(user, "Saving · 1");
    expect(merchantsShown()).toEqual(["BrokerageUnconfirmed"]);
    await pickCategory(user, "All categories");
    expect(merchantsShown()).toHaveLength(4);
    expect(footer()).toHaveTextContent("4 entries · $334.50");
  });

  it("sorts expenses and keeps the sort in the address", async () => {
    const { user } = renderPage();
    await ready();
    expect(merchantsShown()[0]).toBe("Corner Coffee"); // newest first: Mar 20

    expect(screen.queryByRole("combobox", { name: "Sort" })).not.toBeInTheDocument(); // desktop sorts from the headings
    /**
     * A column's sort button.
     * @param name - The column's name.
     * @returns The element.
     */
    const heading = (name: string) => within(screen.getByRole("table", { name: "Expenses" })).getByRole("button", { name });

    await user.click(heading("Date"));
    expect(merchantsShown()[0]).toBe("BrokerageUnconfirmed"); // Mar 1
    expect(screen.getByTestId("location")).toHaveTextContent("sort=date&order=asc");
    expect(heading("Date").closest("th")).toHaveAttribute("aria-sort", "ascending");

    await user.click(heading("Amount"));
    expect(merchantsShown()[0]).toBe("BrokerageUnconfirmed"); // $300.00
    expect(merchantsShown().at(-1)).toContain("Partial refund"); // −$20.00 last
    expect(screen.getByTestId("location")).toHaveTextContent("sort=amount");
    expect(screen.getByTestId("location")).not.toHaveTextContent("order=");

    await user.click(heading("Amount"));
    expect(merchantsShown()[0]).toContain("Partial refund"); // smallest first
    expect(screen.getByTestId("location")).toHaveTextContent("sort=amount&order=asc");

    await user.click(heading("Merchant"));
    const names = merchantsShown();
    expect(names).toEqual([...names].sort((a, b) => a!.localeCompare(b!)));
  });

  it("opens the editor from a row click, but not from its Delete button", async () => {
    const { user } = renderPage();
    await ready();

    await user.click(within(expenseRows()[0]).getByText("Mar 20"));
    expect(await screen.findByRole("dialog", { name: "Edit expense" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Delete expense Corner Coffee, Mar 20" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Edit expense" })).not.toBeInTheDocument();
  });

  it("groups rows by day on a phone", async () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...matchMedia(q), matches: q.includes("max-width") })) as typeof window.matchMedia;
    try {
      const { user } = renderPage();
      await screen.findByText("Corner Coffee");

      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      const days = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
      expect(days).toEqual(["Fri, Mar 20", "Sat, Mar 14", "Thu, Mar 12", "Sun, Mar 1"]);
      const day = within(screen.getByRole("region", { name: "Sat, Mar 14" }));
      expect(day.getByText("Household")).toBeInTheDocument();
      await user.click(screen.getByText("Corner Coffee"));
      expect(await screen.findByRole("dialog", { name: "Edit expense" })).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      // Any sort but date drops the day headings.
      await user.click(screen.getByRole("combobox", { name: "Sort" }));
      await user.click(await screen.findByRole("option", { name: "Amount: largest first" }));
      expect(screen.getByTestId("location")).toHaveTextContent("sort=amount");
      expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it("searches merchants and notes", async () => {
    const { user } = renderPage();
    await ready();

    await user.type(screen.getByRole("searchbox", { name: "Filter by merchant or note" }), "lamp");
    expect(merchantsShown()).toEqual(["Corner StorePartly refunded · −$20.00 on Mar 14 · net $30.00"]);
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "COFFEE");
    expect(merchantsShown()).toEqual(["Corner Coffee"]);
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText(/No expenses match this month/)).toBeInTheDocument();
    // The text filter carries on in Search, across every month.
    expect(screen.getByRole("link", { name: "Search all months for “COFFEEzzz”" })).toHaveAttribute("href", "/search?q=COFFEEzzz&type=expense");
  });
});

describe("TransactionsPage: months", () => {
  it("browses a past month with the month switcher", async () => {
    const { user } = renderPage();
    await ready();

    await user.click(screen.getByRole("button", { name: "Previous month, February 2020" }));
    await waitFor(() => expect(screen.getByRole("group", { name: "Month" })).toHaveTextContent("February 2020"));
    await waitFor(() => expect(merchantsShown()).toEqual(["Corner Coffee"]));
    expect(screen.getByTestId("location")).toHaveTextContent("month=2020-02");
  });

  it("shows empty months plainly, with a link to add entries", async () => {
    const { user } = renderPage("/transactions?month=2019-01");
    expect(await screen.findByText(/No expenses logged in January/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Income" }));
    expect(await screen.findByText(/No income logged in January/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add entries" })).toHaveAttribute("href", "/add?month=2019-01");
  });
});

describe("TransactionsPage: edit and delete", () => {
  it("edits an expense, sending only what changed, and refreshes the totals", async () => {
    const { backend, user } = renderPage();
    await ready();

    await user.click(screen.getByRole("button", { name: "Edit expense Corner Coffee, Mar 20" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit expense" });
    const amount = within(dialog).getByLabelText("Amount");
    expect(amount).toHaveValue("4.50");
    await user.clear(amount);
    await user.type(amount, "12.05");
    await user.click(within(dialog).getByRole("combobox", { name: "Category" }));
    await user.click(await screen.findByRole("option", { name: "Household" }));
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(backend.calls).toEqual([{ method: "PATCH", path: "/v1/expenses/e1", body: { amount_cents: 1205, category_id: "3" } }]);
    await user.click(screen.getByRole("combobox", { name: "Category" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["All categories", "Saving · 1", "Household · 3"]);
    await user.keyboard("{Escape}");
    expect(footer()).toHaveTextContent("4 entries · ");
  });

  it("validates before saving and shows the server's refusal", async () => {
    const { backend, user } = renderPage();
    await ready();
    backend.state.patchError = {
      status: 409,
      body: { error: { code: "has_linked_refunds", message: "Refunds point at this expense." } },
    };

    await user.click(screen.getByRole("button", { name: "Edit expense Corner Store, Mar 12" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit expense" });
    const amount = within(dialog).getByLabelText("Amount");
    await user.clear(amount);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription("Enter an amount.");
    expect(backend.calls).toEqual([]);

    await user.type(amount, "-50");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Nothing was saved. Refunds point at this expense.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("deletes an expense after confirming", async () => {
    const { backend, user } = renderPage();
    await ready();

    await user.click(screen.getByRole("button", { name: "Delete expense Corner Store, Mar 12" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this expense?" });
    expect(dialog).toHaveTextContent("Corner Store · Mar 12 · $50.00. This can’t be undone.");
    expect(dialog).toHaveTextContent("Its refunds stay, but they will no longer be linked to it.");
    await user.click(within(dialog).getByRole("button", { name: "Delete expense" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(backend.calls).toEqual([{ method: "DELETE", path: "/v1/expenses/e2", body: undefined }]);
    await waitFor(() => expect(merchantsShown()).toHaveLength(3));
    await pickCategory(user, /^Household/);
    expect(footer()).toHaveTextContent("−$20.00");
  });

  it("cancels a delete without calling the API", async () => {
    const { backend, user } = renderPage();
    await ready();

    await user.click(screen.getByRole("button", { name: "Delete refund Corner Store, Mar 14" }));
    await screen.findByRole("alertdialog", { name: "Delete this refund?" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(backend.calls).toEqual([]);
  });

  it("edits an income entry, keeping net within gross", async () => {
    const { backend, user } = renderPage(INCOME);
    await readyIncome();

    await user.click(screen.getByRole("button", { name: "Edit income Employer A Paycheck, Mar 15" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit income entry" });
    const net = within(dialog).getByLabelText("Net");
    await user.clear(net);
    await user.type(net, "4000");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(net).toHaveAccessibleDescription("Net can’t be more than gross.");
    expect(backend.calls).toEqual([]);

    await user.clear(net);
    await user.type(net, "2240");
    expect(within(dialog).getByText("20.0%")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(backend.calls).toEqual([{ method: "PATCH", path: "/v1/income-entries/i1", body: { net_cents: 224000 } }]);
    await waitFor(() => expect(incomeCount()).toHaveTextContent("2 entries · $2,740.00 net"));
  });

  it("deletes an income entry after confirming", async () => {
    const { backend, user } = renderPage(INCOME);
    await readyIncome();

    await user.click(screen.getByRole("button", { name: "Delete income Side job, Mar 5" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this income entry?" });
    expect(dialog).toHaveTextContent("Side job · Mar 5 · $500.00 net.");
    await user.click(within(dialog).getByRole("button", { name: "Delete income entry" }));

    await waitFor(() => expect(within(incomeTable()).getAllByRole("row")).toHaveLength(2));
    expect(backend.calls).toEqual([{ method: "DELETE", path: "/v1/income-entries/i2", body: undefined }]);
  });
});

describe("TransactionsPage: refunds", () => {
  /**
   * A full refund in March of February's coffee, and an unlinked refund.
   * @param state - The fake API's state.
   */
  const withMoreRefunds = (state: State) => {
    state.expenses.push(
      expense("e6", coffee, { date: "2020-03-08", amount_cents: -700, refunded_expense_id: "e5", note: "Wrong order" }),
      expense("e7", store, { date: "2020-03-25", category_id: "3", amount_cents: -1000, note: "Price match" }),
    );
  };
  /**
   * The first row that contains a text.
   * @param text - The text.
   * @returns The row.
   */
  const rowFor = (text: string) => expenseRows().find((r) => r.textContent?.includes(text))!;

  it("tags refunds and links each to its original, even in an earlier month", async () => {
    renderPage(undefined, withMoreRefunds);
    await ready();

    const fromEarlier = rowFor("Wrong order");
    expect(fromEarlier).toHaveAttribute("data-refund");
    expect(await within(fromEarlier).findByText("From February")).toHaveAttribute("data-tag", "earlier");
    const link = within(fromEarlier).getByRole("link", { name: "Corner Coffee · Feb 11 · $7.00" });
    expect(link).toHaveAttribute("href", "/transactions?month=2020-02#expense-e5");
    expect(within(fromEarlier).getByText("−$7.00")).toHaveClass("text-refund-text");

    const unlinked = rowFor("Price match");
    expect(within(unlinked).getByText("Not linked")).toHaveAttribute("data-tag", "unlinked");
    expect(within(unlinked).queryByRole("link")).not.toBeInTheDocument();
    expect(within(unlinked).getByRole("button", { name: "Link refund Corner Store, Mar 25" })).toBeInTheDocument();
    // Linked refunds and expenses have no Link… button.
    expect(screen.getAllByRole("button", { name: /^Link / })).toHaveLength(1);
  });

  it("strikes through an original refunded in full and shows its net", async () => {
    const { user } = renderPage(undefined, withMoreRefunds);
    await ready();

    await user.click(await within(rowFor("Wrong order")).findByRole("link", { name: /Corner Coffee/ }));
    await waitFor(() => expect(screen.getByRole("group", { name: "Month" })).toHaveTextContent("February 2020"));
    expect(screen.getByTestId("location")).toHaveTextContent("/transactions?month=2020-02#expense-e5");
    const original = await screen.findByText("Refunded in full on Mar 8 · net $0.00");
    const row = original.closest("tr")!;
    expect(row).toHaveAttribute("data-target");
    await waitFor(() => expect(row).toHaveFocus());
    const amount = within(row).getByText("$7.00");
    expect(amount.tagName).toBe("S");
    expect(amount.closest("td")).toHaveClass("text-muted-foreground");
    expect(amount.closest("td")).toHaveTextContent("$7.00 (refunded in full)");
  });

  it("shows a full refund of an expense in the same month", async () => {
    renderPage(undefined, (state) => {
      state.expenses.push(expense("e8", coffee, { date: "2020-03-21", amount_cents: -450, refunded_expense_id: "e1" }));
    });
    await ready();

    expect(await screen.findByText("Full refund")).toHaveAttribute("data-tag", "full");
    expect(screen.getByText("Refunded in full on Mar 21 · net $0.00")).toBeInTheDocument();
  });

  it("totals refunds and spending before and after them", async () => {
    renderPage(undefined, withMoreRefunds);
    await ready();

    const tiles = within(screen.getByRole("region", { name: "Refunds this month" }));
    expect(tiles.getByText("Refunds this month").parentElement).toHaveTextContent("−$37.003 refunds · 2 linked to an expense");
    expect(tiles.getByText("Spent before refunds").parentElement).toHaveTextContent("$354.50Every expense logged in March");
    expect(tiles.getByText("Spent after refunds").parentElement).toHaveTextContent("$317.50What Summary and Trends show");
  });

  it("filters to refunds or to unlinked refunds", async () => {
    const { user } = renderPage(undefined, withMoreRefunds);
    await ready();

    const chips = within(screen.getByRole("group", { name: "Filter by refund" }));
    expect(chips.getAllByRole("button").map((b) => b.textContent)).toEqual(["All 6", "Refunds 3", "Not linked 1"]);
    expect(chips.getByRole("button", { name: "All 6" })).toHaveAttribute("aria-pressed", "true");

    await user.click(chips.getByRole("button", { name: "Refunds 3" }));
    expect(expenseRows()).toHaveLength(3);
    expect(expenseRows().every((r) => r.hasAttribute("data-refund"))).toBe(true);
    expect(screen.getByTestId("location")).toHaveTextContent("show=refunds");
    expect(footer()).toHaveTextContent("Showing 3 of 6 entries · −$37.00");

    await user.click(chips.getByRole("button", { name: "Not linked 1" }));
    expect(merchantsShown()).toEqual(["Corner StoreNot linked"]);

    await user.click(chips.getByRole("button", { name: "All 6" }));
    expect(expenseRows()).toHaveLength(6);
    expect(screen.getByTestId("location")).not.toHaveTextContent("show=");
  });

  it("links a refund to the suggested expense and confirms with a toast", async () => {
    const { backend, user } = renderPage(undefined, withMoreRefunds);
    await ready();

    await user.click(screen.getByRole("button", { name: "Link refund Corner Store, Mar 25" }));
    const dialog = await screen.findByRole("dialog", { name: "Link refund to an expense" });
    expect(dialog).toHaveAccessibleDescription("Corner Store · Mar 25 · −$10.00 · Household · Price match");
    expect(dialog).toHaveTextContent("An unlinked refund still lowers Household spending for March.");

    // Same category, closest before the refund, with enough left to cover it.
    const options = await within(dialog).findAllByRole("radio");
    expect(options[0]).toBeChecked();
    expect(options[0].closest("label")).toHaveTextContent("Corner StoreSuggestedMar 12 · Household · Lamp · net $30.00$50.00");
    expect(options.map((o) => o.closest("label")!.querySelector("strong")!.textContent)).toEqual([
      "Corner Store",
      "Corner Coffee",
      "Brokerage",
      "Corner Coffee",
    ]);

    await user.click(within(dialog).getByRole("button", { name: "Link refund" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(backend.calls).toEqual([{ method: "PATCH", path: "/v1/expenses/e7", body: { refunded_expense_id: "e2" } }]);
    expect(screen.getByText("Refund linked to Corner Store · Mar 12")).toBeInTheDocument();
    await waitFor(() => expect(rowFor("Price match")).toHaveTextContent("Refund for Corner Store · Mar 12 · $50.00"));
    expect(screen.getByText("Partly refunded · −$30.00 on Mar 25 · net $20.00")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByText(/Refund linked/)).not.toBeInTheDocument());
  });

  it("searches the linking dialog and lets the user pick another expense", async () => {
    const { backend, user } = renderPage(undefined, withMoreRefunds);
    await ready();

    await user.click(screen.getByRole("button", { name: "Link refund Corner Store, Mar 25" }));
    const dialog = await screen.findByRole("dialog", { name: "Link refund to an expense" });
    await within(dialog).findAllByRole("radio");
    await user.type(within(dialog).getByRole("searchbox", { name: "Search expenses" }), "coffee");
    const options = within(dialog).getAllByRole("radio");
    expect(options).toHaveLength(2);
    await user.click(options[1]);
    expect(options[1]).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Link refund" }));

    await waitFor(() => expect(backend.calls).toHaveLength(1));
    expect(backend.calls[0]).toEqual({ method: "PATCH", path: "/v1/expenses/e7", body: { refunded_expense_id: "e5" } });
  });

  it("keeps the dialog open and explains when linking fails", async () => {
    const { backend, user } = renderPage(undefined, withMoreRefunds);
    await ready();
    backend.state.patchError = {
      status: 400,
      body: { error: { code: "invalid_refund_link", message: "That expense can’t take a refund." } },
    };

    await user.click(screen.getByRole("button", { name: "Link refund Corner Store, Mar 25" }));
    const dialog = await screen.findByRole("dialog", { name: "Link refund to an expense" });
    await within(dialog).findAllByRole("radio");
    await user.click(within(dialog).getByRole("button", { name: "Link refund" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/^Not linked\./);
    expect(screen.queryByText(/Refund linked/)).not.toBeInTheDocument();
  });
});

describe("TransactionsPage: labels", () => {
  it("labels an expense from its row, and offers no labels on a refund", async () => {
    const { user, backend } = renderPage();
    await user.click(await screen.findByRole("button", { name: "Labels for expense Corner Coffee, Mar 20" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Unnecessary" }));
    await waitFor(() => expect(backend.calls).toContainEqual({ method: "PUT", path: "/v1/expenses/e1/labels", body: { label_ids: ["l1"] } }));
    expect(screen.queryByRole("button", { name: /^Labels for refund/, hidden: true })).toBeNull();
  });

  it("shows only the labelled expenses for ?label=", async () => {
    renderPage(`/transactions?month=${MONTH}&label=l1`, (state) => {
      state.expenses[1].label_ids.push("l1");
    });
    await screen.findByRole("button", { name: /^Edit expense Corner Store/ });
    expect(screen.queryByRole("button", { name: /^Edit expense Corner Coffee/ })).toBeNull();
  });
});
