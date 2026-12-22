import { QueryClient } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ApiProvider, createApiClient, DEFAULT_PREFERENCES, type Schemas } from "../../api";
import { emptySummary } from "../../test/summary";
import { SummaryPage } from "./SummaryPage";

const MONTH = "2020-03";
const stamp = "2020-01-01T00:00:00Z";

type Summary = Schemas["MonthlySummary"];
type SummaryCategory = Summary["spending"]["categories"][number];

/**
 * A category in the month's spending. It has one expense, or none when its total is 0.
 * @param id - Its id.
 * @param name - Its name.
 * @param total - This month's total in integer cents.
 * @param previous - Last month's total in integer cents.
 * @param extra - Fields to change.
 * @returns The category.
 */
const cat = (id: string, name: string, total: number, previous: number, extra: Partial<SummaryCategory> = {}): SummaryCategory => ({
  category_id: id,
  name,
  color: null,
  is_saving: false,
  is_protected: false,
  total_cents: total,
  expense_count: total === 0 ? 0 : 1,
  refund_count: 0,
  previous_month_total_cents: previous,
  ...extra,
});

/**
 * A month with two income sources and three categories with spending.
 * @returns A fresh copy.
 */
function filledSummary(): Summary {
  return {
    ...emptySummary(MONTH),
    is_empty: false,
    income: {
      sources: [
        { income_source_id: "s1", name: "Employer A", is_protected: false, gross_cents: 300000, gross_taxable_cents: 280000, net_cents: 210000, entry_count: 1 },
        { income_source_id: "s2", name: "Side job", is_protected: false, gross_cents: 50000, gross_taxable_cents: 0, net_cents: 50000, entry_count: 1 },
        { income_source_id: "s9", name: "Other", is_protected: true, gross_cents: 0, gross_taxable_cents: 0, net_cents: 0, entry_count: 0 },
      ],
      combined: { gross_cents: 350000, gross_taxable_cents: 280000, net_cents: 260000, entry_count: 2 },
    },
    spending: {
      categories: [
        cat("c1", "Saving", 30000, 20000, { is_saving: true }),
        cat("c2", "Food", 45000, 40000),
        cat("c3", "Housing", 100000, 120000),
        cat("c4", "Utilities", 0, 0),
        cat("c9", "Other", 0, 0, { is_protected: true }),
      ],
      total_cents: 175000,
      saving_cents: 30000,
      previous_month_total_cents: 180000,
    },
    left_over_cents: 85000,
  };
}

/**
 * A confirmed paycheck as the API returns it.
 * @param id - Its id.
 * @param source - Its income source's id.
 * @param extra - Fields to change.
 * @returns The entry.
 */
const incomeEntry = (id: string, source: string, extra: Partial<Schemas["IncomeEntry"]> = {}): Schemas["IncomeEntry"] => ({
  id,
  date: "2020-03-15",
  income_source_id: source,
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
});

/**
 * Renders Summary with a fake API that gives every month the same summary.
 * @param summary - The summary.
 * @param options - The address, whether the income entries are unconfirmed, preferences that differ
 *   from the defaults, and whether the month has a recent expense.
 * @returns A user to act with and the `fetch` mock.
 */
function renderPage(
  summary: Summary,
  {
    path = `/summary?month=${MONTH}`,
    unconfirmed = false,
    preferences,
    recent = false,
  }: { path?: string; unconfirmed?: boolean; preferences?: Partial<Schemas["Preferences"]>; recent?: boolean } = {},
) {
  const incomeEntries = [
    incomeEntry("i1", "s1"),
    incomeEntry("i2", "s2", { date: "2020-03-05", gross_cents: 50000, gross_taxable_cents: 0, net_cents: 50000, note: null }),
  ];
  const fetchMock = vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/v1/summaries/monthly/")) return Response.json({ ...summary, month: url.pathname.split("/").pop() });
    if (url.pathname === "/v1/me/preferences" && preferences) return Response.json({ ...DEFAULT_PREFERENCES, ...preferences });
    if (url.pathname === "/v1/income-entries") {
      const items = incomeEntries.map((e) => (unconfirmed ? { ...e, confirmed: false } : e));
      return Response.json({ items, next_cursor: null });
    }
    if (url.pathname === "/v1/expenses" && recent) {
      const item = { id: "e1", date: "2020-03-02", category_id: "c2", merchant: { id: "m1", name: "Corner Coffee" }, amount_cents: 450, type: "expense", confirmed: false };
      return Response.json({ items: [item], next_cursor: null });
    }
    return Response.json({ items: [], next_cursor: null });
  });
  const client = createApiClient({ baseUrl: "http://api.test", getToken: () => "tok", fetch: fetchMock as unknown as typeof fetch });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/summary" element={<SummaryPage />} />
        </Routes>
      </MemoryRouter>
    </ApiProvider>,
  );
  return { user: userEvent.setup(), fetchMock };
}

/**
 * The row of totals.
 * @returns The element.
 */
const tiles = () => screen.getByRole("group", { name: /totals$/ });
/**
 * One of the totals.
 * @param label - The tile's label.
 * @returns The element.
 */
const tile = (label: string) => within(tiles()).getByText(label).closest("[data-slot=stat-tile]") as HTMLElement;
/**
 * A category's or source's button.
 * @param name - Matches its accessible name.
 * @returns The element.
 */
const row = (name: RegExp) => screen.getByRole("button", { name });

describe("SummaryPage", () => {
  it("shows the hero, tiles and saved card with formatted money", async () => {
    renderPage(filledSummary());
    await screen.findByRole("group", { name: "March 2020 totals" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Summary");
    expect(screen.getByRole("group", { name: "Month" })).toHaveTextContent("March 2020");
    expect(tile("Net income")).toHaveTextContent("$2,600.00");
    expect(tile("Spent")).toHaveTextContent("$1,750.00");
    expect(tile("Saved this month")).toHaveTextContent("$300.00");
    expect(tile("Saved this month")).toHaveTextContent("already in Spent");
    const hero = document.querySelector("[data-slot=left-over-hero]") as HTMLElement;
    expect(hero).toHaveTextContent("$850.00");
    expect(hero).toHaveTextContent("$1,750.00 spent of $2,600.00 net income · 33% left");
    expect(hero).toHaveTextContent("isn’t moved to Saving");
    expect(tile("Saved this month")).toHaveTextContent("12% of net income");
    expect(hero).not.toHaveTextContent("Overspent");
  });

  it("marks an overspent month in words and on the bar", async () => {
    renderPage({ ...filledSummary(), left_over_cents: -25000 });
    await screen.findByRole("group", { name: "March 2020 totals" });

    const hero = document.querySelector("[data-slot=left-over-hero]") as HTMLElement;
    expect(hero).toHaveTextContent("Overspent");
    expect(hero).toHaveTextContent("net income · $250.00 over");
    expect(hero).not.toHaveTextContent("isn’t moved to Saving");
    expect(within(hero).getByRole("img", { name: /over income 14%$/ })).toBeInTheDocument();
  });

  it("changes month from the switcher", async () => {
    const { user, fetchMock } = renderPage(filledSummary());
    await screen.findByRole("group", { name: "March 2020 totals" });
    await user.click(screen.getByRole("button", { name: /^Previous month/ }));
    await screen.findByRole("group", { name: "February 2020 totals" });
    expect(fetchMock.mock.calls.some(([r]) => new URL(r.url).pathname === "/v1/summaries/monthly/2020-02")).toBe(true);
  });

  it("ranks categories with percent of net income and change vs. last month", async () => {
    renderPage(filledSummary());
    await screen.findByRole("list", { name: "Spending by category" });

    const names = within(screen.getByRole("list", { name: "Spending by category" }))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([
      "Housing, $1,000.00, 38% of income, −$200.00 (−17%), better than last month",
      "Food, $450.00, 17% of income, +$50.00 (+13%), worse than last month",
      "Saving, $300.00, 12% of income, +$100.00 (+50%), better than last month",
    ]);
    // Categories with nothing spent have no bar.
    expect(screen.queryByRole("button", { name: /^Utilities/ })).not.toBeInTheDocument();
  });

  it("hides the category changes, but not the tiles', when comparing is off", async () => {
    renderPage(filledSummary(), { preferences: { compare_last_month: false } });
    expect(await screen.findByRole("button", { name: "Food, $450.00, 17% of income" })).not.toHaveTextContent(/[▲▼]/);
    expect(screen.queryByText(/change vs\. last month/)).not.toBeInTheDocument();
    expect(within(tile("Spent")).getByText(/▼/)).toBeInTheDocument();
  });

  it.each([true, false])("flags unconfirmed recent entries only when Preferences says so (%s)", async (show) => {
    renderPage(filledSummary(), { recent: true, preferences: { show_unconfirmed: show } });
    const recent = await screen.findByRole("list", { name: "Recent entries" });
    await waitFor(() => expect(within(recent).queryAllByText("Unconfirmed")).toHaveLength(show ? 1 : 0));
  });

  it("colours change by meaning: orange is worse, blue is better, and Saving flips", async () => {
    renderPage(filledSummary());
    await screen.findByRole("list", { name: "Spending by category" });

    /**
     * A category's change badge.
     * @param name - Matches the category's accessible name.
     * @returns The element, or null.
     */
    const change = (name: RegExp) => within(row(name)).getByText(/[▲▼]/).closest("[data-slot=badge]");
    expect(change(/^Food/)).toHaveAttribute("data-variant", "worse"); // spent more
    expect(change(/^Housing/)).toHaveAttribute("data-variant", "better"); // spent less
    expect(change(/^Saving/)).toHaveAttribute("data-variant", "better"); // saved more: the flip
    expect(change(/^Food/)).toHaveClass("text-worse");
    expect(change(/^Housing/)).toHaveClass("text-better");
    expect(within(row(/^Food/)).getByText(/▲/)).toHaveTextContent("▲ +$50.00 (+13%)");
    expect(within(row(/^Housing/)).getByText(/▼/)).toHaveTextContent("▼ −$200.00 (−17%)");
    // Overall spending went down vs. last month.
    expect(within(tile("Spent")).getByText(/▼/).closest("[data-slot=badge]")).toHaveAttribute("data-variant", "better");
    // Saved more than last month: better, with an up arrow.
    expect(within(tile("Saved this month")).getByText(/▲/).closest("[data-slot=badge]")).toHaveAttribute("data-variant", "better");
  });

  it("gives Saving its own treatment, with a badge once it is renamed", async () => {
    const summary = filledSummary();
    renderPage(summary);
    await screen.findByRole("list", { name: "Spending by category" });
    // Called "Saving" already: no second "Saving" in the badge or the name (WCAG 2.5.3, #179).
    expect(within(row(/^Saving/)).queryByText("Saving", { selector: "[data-slot=badge]" })).not.toBeInTheDocument();
    cleanup();

    summary.spending.categories = summary.spending.categories.map((c) => (c.is_saving ? { ...c, name: "Investments" } : c));
    renderPage(summary);
    await screen.findByRole("list", { name: "Spending by category" });
    const renamed = row(/^Investments, Saving, \$300\.00/);
    expect(within(renamed).getByText("Saving", { selector: "[data-slot=badge]" })).toHaveAttribute("data-variant", "saving");
  });

  it("only highlights a category when its row is clicked", async () => {
    const { user, fetchMock } = renderPage(filledSummary());
    await screen.findByRole("list", { name: "Spending by category" });
    const calls = fetchMock.mock.calls.length;

    await user.click(row(/^Food/));
    expect(row(/^Food/)).toHaveAttribute("aria-pressed", "true");
    expect(row(/^Food/)).toHaveClass("is-highlighted");
    expect(row(/^Housing/)).toHaveClass("is-dimmed");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBe(calls); // no extra information is loaded

    await user.click(row(/^Food/));
    expect(row(/^Food/)).toHaveAttribute("aria-pressed", "false");
  });

  it("toggles between Bars and Donut for the same month's data", async () => {
    const { user } = renderPage(filledSummary());
    await screen.findByRole("list", { name: "Spending by category" });
    const chartType = screen.getByRole("radiogroup", { name: "Chart type" });
    expect(within(chartType).getByRole("radio", { name: "Bars" })).toHaveAttribute("aria-checked", "true");

    await user.click(within(chartType).getByRole("radio", { name: "Donut" }));
    expect(within(chartType).getByRole("radio", { name: "Donut" })).toHaveAttribute("aria-checked", "true");
    // Choosing the chosen option again keeps it chosen.
    await user.click(within(chartType).getByRole("radio", { name: "Donut" }));
    expect(within(chartType).getByRole("radio", { name: "Donut" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("img", { name: "Spending by category, $1,750.00 in total" })).toBeInTheDocument();
    const legend = within(screen.getByRole("list", { name: "Spending by category" })).getAllByRole("button");
    expect(legend).toHaveLength(3);
    // The legend rows still only highlight.
    await user.click(legend[1]);
    expect(legend[1]).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows gross, gross taxable, net and tax rate per source and all sources combined", async () => {
    renderPage(filledSummary());
    const income = await screen.findByRole("table", { name: "Income" });
    const headers = within(income).getAllByRole("columnheader");
    // Only sources with entries get a column; "Other" has none this month.
    expect(headers.map((h) => h.textContent)).toEqual(["Figure", "Employer A 1 entry", "Side job 1 entry", "All sources combined"]);
    const rows = within(income).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      "Gross$3,000.00$500.00$3,500.00",
      "Gross taxable$2,800.00$0.00$2,800.00",
      "Net$2,100.00$500.00$2,600.00",
      // (gross taxable − net) ÷ gross taxable; blank for Side job, whose gross taxable is 0.
      "Tax rate25.0%—7.1%",
    ]);
    // Each source header opens its entries, named by its visible text in order.
    for (const name of ["Employer A, 1 entry", "Side job, 1 entry"])
      expect(within(income).getByRole("button", { name })).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("opens a source's entries in a modal, with tax rate and all sources combined", async () => {
    const { user } = renderPage(filledSummary());
    await user.click(await screen.findByRole("button", { name: "Employer A, 1 entry" }));

    const dialog = await screen.findByRole("dialog", { name: "Employer A" });
    await within(dialog).findByRole("cell", { name: "Paycheck" });
    const rows = within(dialog).getAllByRole("row");
    expect(rows).toHaveLength(4); // header, one entry, source total, combined
    expect(rows[1]).toHaveTextContent("Mar 15Paycheck$3,000.00$2,800.00$2,100.0025.0%");
    expect(rows[2]).toHaveTextContent("Employer A$3,000.00$2,800.00$2,100.0025.0%");
    expect(rows[3]).toHaveTextContent("All sources combined$3,500.00$2,800.00$2,600.007.1%");
    // The other source's entry is not listed here.
    expect(within(dialog).queryByText("Mar 5")).not.toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows no tax rate for a source without taxable income", async () => {
    const { user } = renderPage(filledSummary());
    await user.click(await screen.findByRole("button", { name: /^Side job/ }));
    const dialog = await screen.findByRole("dialog", { name: "Side job" });
    await within(dialog).findAllByRole("cell", { name: "$500.00" });
    expect(within(dialog).getAllByRole("row")[2]).toHaveTextContent("Side job$500.00$0.00$500.00—");
  });

  it("flags unconfirmed template copies with a count", async () => {
    const summary = { ...filledSummary(), unconfirmed: { expense_count: 0, income_entry_count: 2 } };
    renderPage(summary, { unconfirmed: true });
    const banner = await screen.findByRole("region", { name: "Unconfirmed items" });
    expect(banner).toHaveTextContent("2 items");
    expect(within(banner).getByRole("link", { name: "Review in Transactions" })).toHaveAttribute("href", "/transactions?month=2020-03");
  });
});

describe("SummaryPage: preferences (#256)", () => {
  /**
   * The summary requests so far.
   * @param fetchMock - The `fetch` mock.
   * @returns Their paths, in order.
   */
  const monthsFetched = (fetchMock: ReturnType<typeof vi.fn>) =>
    fetchMock.mock.calls
      .map(([req]) => new URL((req as Request).url).pathname)
      .filter((p) => p.startsWith("/v1/summaries/monthly/"));

  it("opens on the last viewed month when the landing preference says so", async () => {
    const { fetchMock } = renderPage(filledSummary(), {
      path: "/summary",
      preferences: { landing_month: "last_viewed", last_viewed_month: MONTH },
    });
    expect(await screen.findByRole("group", { name: "March 2020 totals" })).toBeInTheDocument();
    expect(monthsFetched(fetchMock)).toContain(`/v1/summaries/monthly/${MONTH}`);
  });

  it("saves the month it shows as the last viewed one", async () => {
    const { fetchMock } = renderPage(filledSummary(), { preferences: { last_viewed_month: "2019-01" } });
    await screen.findByRole("group", { name: "March 2020 totals" });
    await waitFor(
      () => {
        const patch = fetchMock.mock.calls.map(([r]) => r as Request).find((r) => r.method === "PATCH");
        expect(patch && new URL(patch.url).pathname).toBe("/v1/me/preferences");
      },
      { timeout: 2000 },
    );
    const patch = fetchMock.mock.calls.map(([r]) => r as Request).find((r) => r.method === "PATCH")!;
    expect(await patch.json()).toEqual({ last_viewed_month: MONTH });
  });

  it("leads with the preferred income figure, with no switch on the screen", async () => {
    renderPage(filledSummary(), { preferences: { income_view: "gross" } });
    await waitFor(() => expect(tile("Gross income")).toHaveTextContent("$3,500.00"));
    expect(screen.queryByRole("radiogroup", { name: "Income view" })).not.toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Gross" }).closest("tr")).toHaveAttribute("data-chosen");
  });
});

describe("SummaryPage: empty states", () => {
  it("shows muted $0.00 tiles and a Nothing-logged card with Apply and Add for an empty month", async () => {
    renderPage(emptySummary(MONTH), { path: "/summary?month=2020-03" });
    await screen.findByRole("group", { name: "March 2020 totals" });

    for (const label of ["Net income", "Spent", "Saved this month"]) {
      expect(tile(label)).toHaveTextContent("$0.00");
      expect(tile(label)).toHaveAttribute("data-tone", "muted");
    }
    expect(screen.getByRole("heading", { name: "Nothing logged for March yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add entry" })).toHaveAttribute("href", "/add?month=2020-03");
    expect(screen.getByRole("button", { name: "Apply a template" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Bars" })).not.toBeInTheDocument();
    // The new-month offer is there, since the month has nothing.
    expect(await screen.findByRole("heading", { name: "Start March from your template?" })).toBeInTheDocument();
  });

  it("welcomes a new account on the current month, and the card can be hidden", async () => {
    localStorage.clear();
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const { user } = renderPage(emptySummary(month), { path: "/summary" });

    const welcome = await screen.findByRole("region", { name: "Let’s get you set up" });
    expect(within(welcome).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Check your categories & sources",
      "Build a template month",
      "Log your first entry",
    ]);
    expect(within(welcome).getByRole("progressbar", { name: "Setup progress" })).toHaveAttribute("aria-valuenow", "0");
    expect(welcome).toHaveTextContent("Yearly and Trends fill in");

    await user.click(within(welcome).getByRole("button", { name: "Hide" }));
    expect(screen.queryByRole("region", { name: "Let’s get you set up" })).not.toBeInTheDocument();
    localStorage.clear();
  });

  it("does not welcome anyone on a past month", async () => {
    renderPage(emptySummary(MONTH));
    await screen.findByRole("group", { name: "March 2020 totals" });
    expect(screen.queryByRole("region", { name: "Let’s get you set up" })).not.toBeInTheDocument();
  });
});

describe("SummaryPage: income source modal", () => {
  it("offers Rename and Add income, and Edit per entry", async () => {
    const { user } = renderPage(filledSummary());
    await user.click(await screen.findByRole("button", { name: /^Employer A/ }));
    const dialog = await screen.findByRole("dialog", { name: "Employer A" });
    expect(within(dialog).getByRole("button", { name: "Rename" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Add income" })).toHaveAttribute("href", "/add?month=2020-03");
    expect(within(dialog).getByText(/can be renamed but not deleted/)).toBeInTheDocument();
    await user.click(await within(dialog).findByRole("button", { name: /^Edit Paycheck/ }));
    expect(await screen.findByRole("dialog", { name: /Edit income/i })).toBeInTheDocument();
  });
});
