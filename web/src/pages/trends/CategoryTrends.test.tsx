import { QueryClient } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ApiProvider, createApiClient } from "../../api";
import { todayISO } from "../../lib/dates";
import { TrendsPage } from "./TrendsPage";

const year = Number(todayISO().slice(0, 4));
/**
 * Fills a year's figures up to 12 months with zeros.
 * @param v - The first months' figures.
 * @returns Twelve figures.
 */
const pad = (v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
/**
 * A category's figures for two years, as the API returns them.
 * @param id - Its id, or null for all spending.
 * @param name - Its name.
 * @param is_saving - Whether it is a saving category.
 * @param t - This year's months, from January; the rest are 0.
 * @param l - Last year's months, from January; the rest are 0.
 * @returns The series.
 */
const series = (id: string | null, name: string, is_saving: boolean, t: number[], l: number[]) => ({ category_id: id, name, color: null, is_saving, this_year_cents: pad(t), last_year_cents: pad(l) });

/**
 * Renders Trends › By category with fixed figures: every month 1000 cents this year and 800 last
 * year, and three transactions a month.
 */
function renderTab() {
  const data = {
    year,
    all_spending: series(null, "All spending", false, Array(12).fill(1000), Array(12).fill(800)),
    categories: [
      series("c1", "Food", false, Array(12).fill(600), Array(12).fill(400)),
      series("c2", "Saving", true, Array(12).fill(400), Array(12).fill(500)),
    ],
  };
  const fetchMock = vi.fn(async (req: Request) =>
    {
      const url = new URL(req.url);
      if (url.pathname === "/v1/trends/custom")
        return Response.json({ buckets: Array.from({ length: 24 }, (_, i) => ({ period: String(i), total_cents: 0, count: 3 })) });
      return url.pathname === "/v1/trends/by-category" ? Response.json(data) : Response.json({}, { status: 404 });
    });
  const client = createApiClient({ baseUrl: "http://api.test", getToken: () => "tok", fetch: fetchMock as unknown as typeof fetch });
  render(
    <ApiProvider client={client} queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/trends?tab=category"]}><TrendsPage /></MemoryRouter>
    </ApiProvider>,
  );
}

describe("TrendsPage by category", () => {
  it("shows chips, tiles and movers; Saving's change colours are flipped", async () => {
    renderTab();
    expect(await screen.findByRole("combobox", { name: "Category" })).toHaveTextContent("All spending");
    const tiles = screen.getByRole("group", { name: /^All spending,/ });
    // All spending went up vs. last year: worse (orange), with arrow and sign.
    const yoy = within(tiles).getAllByText(/Worse: \+\$2\.00/)[0];
    expect(yoy.closest("[data-slot=badge]")).toHaveAttribute("data-variant", "worse");
    expect(within(tiles).getAllByText(/▲ \+\$2\.00/).length).toBeGreaterThan(0);

    const movers = screen.getByRole("list", { name: /Biggest movers/ });
    const food = within(movers).getByRole("button", { name: /^Food, \+\$2\.00.*, worse than / });
    expect(food).toBeInTheDocument();
    // Saving fell: shown as worse (orange) with a down arrow and minus.
    expect(within(movers).getByRole("button", { name: /^Saving, −\$1\.00.*, worse than / })).toBeInTheDocument();
  });

  it("charts a category when its mover is clicked, and flips Saving's tone in the tiles", async () => {
    renderTab();
    const user = userEvent.setup();
    const movers = await screen.findByRole("list", { name: /Biggest movers/ });
    await user.click(within(movers).getByRole("button", { name: /^Saving/ }));
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveTextContent("Saving");
    const tiles = screen.getByRole("group", { name: /^Saving,/ });
    expect(within(tiles).getAllByText(/Worse: −\$1\.00/)[0].closest("[data-slot=badge]")).toHaveAttribute("data-variant", "worse");
  });

  it("clicking a month in the paired bars selects it", async () => {
    renderTab();
    const user = userEvent.setup();
    const pairs = await screen.findByRole("list", { name: /per month, \d+ and \d+/ });
    const jan = within(pairs).getByRole("button", { name: /^Jan:/ });
    await user.click(jan);
    expect(jan).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("January spend")).toBeInTheDocument();
  });

  it("month over month changes the movers, and Count sums per-category counts", async () => {
    renderTab();
    const user = userEvent.setup();
    await screen.findByRole("list", { name: /Biggest movers/ });
    await user.click(screen.getByRole("radio", { name: "Month over month" }));
    // Flat monthly series: nothing moved vs. the previous month.
    expect(screen.getByText(/No category changed/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Count" }));
    expect(await screen.findByText(/transactions$/)).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Transactions" })).toBeInTheDocument();
  });
});
