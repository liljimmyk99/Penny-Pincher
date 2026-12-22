import { QueryClient } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { ApiProvider, createApiClient, type Schemas } from "../../api";
import { YearlyPage } from "./YearlyPage";

type Yearly = Schemas["YearlySummary"];

/**
 * A year's summary as the API returns it.
 * @param year - The year.
 * @param filled - True gives January and February entries; false leaves the year empty.
 * @returns The summary.
 */
function summary(year: number, filled: boolean): Yearly {
  const months = Array.from({ length: 12 }, (_, i) => {
    const has = filled && i < 2;
    return {
      month: `${year}-${String(i + 1).padStart(2, "0")}`,
      gross_cents: has ? 400000 : 0,
      gross_taxable_cents: has ? 380000 : 0,
      net_cents: has ? 300000 : 0,
      spent_cents: has ? 200000 : 0,
      saving_cents: has ? 50000 : 0,
      left_over_cents: has ? 100000 : 0,
      has_entries: has,
    };
  });
  const cat = (id: string, name: string, total: number, extra: Partial<Yearly["categories"][number]> = {}) => ({
    category_id: id, name, color: null, is_saving: false, is_protected: false,
    total_cents: total, monthly_average_cents: filled ? Math.round(total / 2) : 0, ...extra,
  });
  return {
    year,
    months,
    categories: filled
      ? [cat("c1", "Saving", 100000, { is_saving: true }), cat("c2", "Housing", 300000), cat("c3", "Food", 0)]
      : [cat("c2", "Housing", 0)],
    totals: filled
      ? { gross_cents: 800000, gross_taxable_cents: 760000, net_cents: 600000, spent_cents: 400000, saving_cents: 100000, left_over_cents: 200000 }
      : { gross_cents: 0, gross_taxable_cents: 0, net_cents: 0, spent_cents: 0, saving_cents: 0, left_over_cents: 0 },
    average_month_count: filled ? 2 : 0,
    labels: [],
  };
}

/**
 * February 2020's summary, with one source and one category.
 * @returns The summary.
 */
function monthly(): Schemas["MonthlySummary"] {
  const totals = { gross_cents: 400000, gross_taxable_cents: 380000, net_cents: 300000, entry_count: 1 };
  return {
    month: "2020-02",
    is_empty: false,
    left_over_cents: 100000,
    income: {
      sources: [{ income_source_id: "s1", name: "Day job", is_protected: false, ...totals }],
      combined: totals,
    },
    spending: {
      total_cents: 200000,
      previous_month_total_cents: 150000,
      saving_cents: 0,
      categories: [
        { category_id: "c2", name: "Housing", color: null, is_saving: false, is_protected: false, total_cents: 200000, previous_month_total_cents: 150000 },
      ],
    },
  } as unknown as Schemas["MonthlySummary"];
}

/**
 * Shows the current address, so a test can read it.
 * @returns A line of text.
 */
function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

/**
 * Renders Yearly with a fake API.
 * @param filled - Whether the years have entries.
 * @param path - The address to open.
 * @param february - What February left over, in cents, when not the usual figure.
 * @returns A user to act with and the `fetch` mock.
 */
function renderPage(filled = true, path = "/yearly?year=2020", february?: number) {
  const fetchMock = vi.fn(async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === "/v1/trends/by-category") {
      const series = (id: string | null, name: string, cents: number) => ({
        category_id: id, name, color: null, is_saving: false,
        this_year_cents: [cents, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], last_year_cents: Array(12).fill(0),
      });
      return Response.json({ year: 2020, all_spending: series(null, "All", 250000), categories: [series("c2", "Housing", 250000)] });
    }
    if (path.startsWith("/v1/summaries/monthly/")) return Response.json(monthly());
    const year = Number(/\/v1\/summaries\/yearly\/(\d+)$/.exec(path)?.[1]);
    const body = summary(year, filled);
    if (february !== undefined) body.months[1].left_over_cents = february;
    return Response.json(body);
  });
  const client = createApiClient({ baseUrl: "http://api.test", getToken: () => "tok", fetch: fetchMock as unknown as typeof fetch });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/yearly" element={<YearlyPage />} />
          <Route path="/summary" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </ApiProvider>,
  );
  return { user: userEvent.setup(), fetchMock };
}

/**
 * One of the monthly averages.
 * @param label - The tile's label.
 * @returns The element.
 */
const tile = (label: string) =>
  within(screen.getByRole("group", { name: /monthly averages$/ })).getByText(label).closest("[data-slot=stat-tile]") as HTMLElement;

describe("YearlyPage", () => {
  it("shows the monthly average tiles", async () => {
    renderPage();
    await screen.findByRole("group", { name: "2020 monthly averages" });
    expect(screen.getByText("Averages use months with entries.")).toBeInTheDocument();
    expect(tile("Income per month")).toHaveTextContent("$3,000.00");
    expect(tile("Income per month")).toHaveTextContent("$6,000.00 in 2020");
    expect(tile("Spent per month")).toHaveTextContent("$2,000.00");
    expect(tile("Left over per month")).toHaveTextContent("$1,000.00");
  });

  it("switches year", async () => {
    const { user, fetchMock } = renderPage();
    await screen.findByRole("group", { name: "2020 monthly averages" });
    await user.click(screen.getByRole("button", { name: /^Previous year/ }));
    await screen.findByRole("group", { name: "2019 monthly averages" });
    expect(fetchMock.mock.calls.some(([r]) => new URL(r.url).pathname === "/v1/summaries/yearly/2019")).toBe(true);
  });

  it("charts have text alternatives and a month opens its summary", async () => {
    const { user } = renderPage();
    const chart = await screen.findByRole("list", { name: "Net income and spent per month" });
    const jan = within(chart).getByRole("button", { name: /^Jan: net income \$3,000.00, spent \$2,000.00. Open January summary/ });
    await user.click(jan);
    expect(screen.getByTestId("where")).toHaveTextContent("/summary?month=2020-01");
  });

  it("charts what each month with entries left over, and a month opens its summary", async () => {
    const { user } = renderPage();
    const chart = await screen.findByRole("list", { name: "Left over per month" });
    expect(within(chart).getAllByRole("button")).toHaveLength(2);
    const jan = within(chart).getByRole("button", { name: "Jan: $1,000.00 left over. Open January summary" });
    expect(jan).not.toHaveAttribute("aria-pressed");
    await user.click(jan);
    expect(screen.getByTestId("where")).toHaveTextContent("/summary?month=2020-01");
  });

  it("marks an overspent month in words", async () => {
    renderPage(true, "/yearly?year=2020", -20000);
    const chart = await screen.findByRole("list", { name: "Left over per month" });
    expect(within(chart).getByRole("button", { name: "Feb: $200.00 over. Open February summary" })).toHaveTextContent("$200.00 over");
  });

  it("ranks monthly category averages, leaving out zeros", async () => {
    renderPage();
    const list = await screen.findByRole("list", { name: "Monthly average spending by category" });
    const names = within(list).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Housing, $1,500.00, $3,000.00 for the year", "Saving, $500.00, $1,000.00 for the year"]);
  });

  it("has a month table with total and average rows; a row opens a read-only month detail by keyboard or click", async () => {
    const { user } = renderPage();
    const table = await screen.findByRole("table", { name: "Month by month" });
    expect(within(table).getAllByRole("row")).toHaveLength(1 + 12 + 2);
    const total = within(table).getByRole("row", { name: /^Total$|^Total / });
    expect(total).toHaveTextContent("$6,000.00$4,000.00$2,000.00");
    expect(within(table).getByRole("row", { name: /^Monthly average/ })).toHaveTextContent("$3,000.00$2,000.00$1,000.00");
    const feb = within(table).getByRole("row", { name: /^February/ });
    feb.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Read-only")).toBeInTheDocument();
    expect(await within(dialog).findByRole("table", { name: "Spending in February" })).toHaveTextContent("Housing $2,000.0067%");
    expect(within(dialog).getByRole("table", { name: "Income in February" })).toHaveTextContent("Day job$3,000.00");
    await user.click(within(dialog).getByRole("link", { name: "Open full month" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/summary?month=2020-02");
  });

  it("lists category totals for the year and each month, with Total spent", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Category totals" });
    expect(await within(table).findByRole("row", { name: /^Housing/ })).toHaveTextContent("$3,000.00$2,500.00");
    expect(within(table).getByRole("row", { name: /^Total spent/ })).toHaveTextContent("$4,000.00$2,000.00");
  });

  it("explains an empty year", async () => {
    renderPage(false);
    await screen.findByText(/Nothing logged in 2020 yet/);
    expect(screen.queryByRole("list", { name: "Left over per month" })).not.toBeInTheDocument();
    expect(tile("Spent per month")).toHaveTextContent("$0.00");
    expect(tile("Spent per month")).toHaveAttribute("data-tone", "muted");
    expect(screen.getByText("No spending logged in 2020.")).toBeInTheDocument();
  });
});
