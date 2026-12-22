import { QueryClient } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { ApiProvider, createApiClient } from "../../api";
import { shiftMonth, todayISO } from "../../lib/dates";
import { TrendsPage } from "./TrendsPage";

const month = todayISO().slice(0, 7);
const saved = { id: "s1", name: "Coffee", match_type: "merchant", merchant_id: "m1", category_id: null, match_text: null, split_by_category: false, range: "last_12", since_date: null, measure: "amount", sort_order: 0, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };

/**
 * Shows the current address, so a test can read it.
 * @returns A line of text.
 */
function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

/**
 * Twelve monthly buckets ending this month, all empty but the last.
 * @param cents - The last month's total in integer cents.
 * @param n - The last month's number of entries.
 * @returns The buckets.
 */
const monthBuckets = (cents: number, n: number) =>
  Array.from({ length: 12 }, (_, i) => ({ period: shiftMonth(month, i - 11), total_cents: i === 11 ? cents : 0, count: i === 11 ? n : 0 }));

/**
 * Renders Trends with a fake API.
 * @param list - The saved trends.
 * @param lastDate - The latest matching expense's date, `YYYY-MM-DD`.
 * @returns The bodies posted and patched, the ids deleted, and the custom trend requests' URLs.
 */
function renderPage(list: unknown[] = [saved], lastDate: string | null = null) {
  const posted: unknown[] = [];
  const patched: unknown[] = [];
  const deleted: string[] = [];
  const customUrls: URL[] = [];
  const fetchMock = vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === "/v1/saved-trends" && req.method === "POST") {
      const body = await req.json();
      posted.push(body);
      return Response.json({ ...saved, id: "s2", ...body }, { status: 201 });
    }
    if (path.startsWith("/v1/saved-trends/") && req.method === "PATCH") {
      const body = await req.json();
      patched.push(body);
      list = list.map((t) => ((t as typeof saved).id === path.split("/").pop() ? { ...(t as typeof saved), ...body } : t));
      return Response.json({ ...saved, ...body });
    }
    if (path.startsWith("/v1/saved-trends/") && req.method === "DELETE") {
      const id = path.split("/").pop()!;
      deleted.push(id);
      list = list.filter((t) => (t as typeof saved).id !== id);
      return new Response(null, { status: 204 });
    }
    if (path === "/v1/saved-trends") return Response.json({ items: list });
    if (path === "/v1/trends/custom") {
      customUrls.push(url);
      const series = url.searchParams.get("split_by") === "category"
        ? [
            { category_id: "c1", total_cents: 1000, count: 1, buckets: monthBuckets(1000, 1) },
            { category_id: "c2", total_cents: 500, count: 1, buckets: monthBuckets(500, 1) },
          ]
        : undefined;
      return Response.json({ group_by: "month", buckets: monthBuckets(1500, 2), last_date: lastDate, series });
    }
    if (path === "/v1/merchants") return Response.json({ items: [{ id: "m1", name: "Beans" }], next_cursor: null });
    if (path === "/v1/categories") return Response.json({ items: [{ id: "c1", name: "Food", color: "#FF8800", is_saving: false }, { id: "c2", name: "Saving", color: null, is_saving: true }], next_cursor: null });
    if (path === "/v1/expenses")
      return Response.json({
        items: [
          { id: "e1", date: `${month}-02`, amount_cents: 1500, type: "expense", category_id: "c1", merchant: { id: "m1", name: "Beans" }, note: null },
          { id: "e2", date: `${month}-03`, amount_cents: 900, type: "expense", category_id: "c1", merchant: { id: "m2", name: "Other" }, note: null },
        ],
        next_cursor: null,
      });
    return Response.json({}, { status: 404 });
  });
  const client = createApiClient({ baseUrl: "http://api.test", getToken: () => "tok", fetch: fetchMock as unknown as typeof fetch });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <MemoryRouter initialEntries={["/trends"]}>
        <Routes>
          <Route path="/trends" element={<TrendsPage />} />
          <Route path="/transactions" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </ApiProvider>,
  );
  return { posted, patched, deleted, customUrls };
}

/**
 * Opens New trend and fills it in to match notes with "gas". It isn't saved.
 * @param name - The trend's name.
 */
async function openDialog(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: "New trend" }));
  await userEvent.type(screen.getByLabelText("Name"), name);
  await userEvent.click(screen.getByRole("combobox", { name: "Match by" }));
  await userEvent.click(await screen.findByRole("option", { name: "Note contains" }));
  await userEvent.type(screen.getByLabelText("Note contains"), "gas");
}

describe("TrendsPage tabs", () => {
  it("shows Custom trends and By category as tabs", async () => {
    renderPage();
    const custom = await screen.findByRole("tab", { name: "Custom trends" });
    expect(custom).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: "By category" }));
    expect(screen.getByRole("tab", { name: "By category" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "By category" })).toBeInTheDocument();
  });
});

describe("TrendsPage custom trends", () => {
  it("lists saved trends and shows the selected trend's tiles and text alternatives", async () => {
    renderPage();
    const item = await screen.findByRole("button", { name: /Coffee/ });
    expect(await within(item).findByText(/Merchant: Beans · Amount/)).toBeInTheDocument();
    expect(within(item).getByText(/Last 12 months, amount/)).toBeInTheDocument();
    const tiles = await screen.findByRole("group", { name: "Trend totals" });
    expect(within(tiles).getByText("Year to date")).toBeInTheDocument();
    expect(within(tiles).getAllByText("$15.00").length).toBeGreaterThan(0);
    expect(within(tiles).getByText("$7.50")).toBeInTheDocument(); // per visit
    expect(screen.getByRole("list", { name: "Coffee, amount per month" })).toBeInTheDocument();
  });

  it("switches to Count", async () => {
    renderPage();
    await screen.findByRole("group", { name: "Trend totals" });
    const measure = screen.getByRole("radiogroup", { name: "Measure" });
    expect(within(measure).getByRole("radio", { name: "Amount" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(within(measure).getByRole("radio", { name: "Count" }));
    expect(within(measure).getByRole("radio", { name: "Count" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("list", { name: "Coffee, count per month" })).toBeInTheDocument();
  });

  it("lists a month's matching entries and links to Transactions", async () => {
    renderPage();
    const bars = await screen.findAllByRole("button", { name: /Show entries/ });
    await userEvent.click(bars[11]);
    const entries = (await screen.findByRole("heading", { name: /entries$/ })).closest("[aria-live]") as HTMLElement;
    expect(await within(entries).findByText("$15.00")).toBeInTheDocument();
    expect(screen.queryByText("Other")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Open in Transactions" }));
    expect(screen.getByTestId("where")).toHaveTextContent(`/transactions?month=${month}&q=Beans`);
  });

  it("creates a trend by note text", async () => {
    const { posted } = renderPage([]);
    await userEvent.click(await screen.findByRole("button", { name: "New trend" }));
    await userEvent.type(screen.getByLabelText("Name"), "Gym");
    await userEvent.click(screen.getByRole("combobox", { name: "Match by" }));
    await userEvent.click(await screen.findByRole("option", { name: "Note contains" }));
    await userEvent.type(screen.getByLabelText("Note contains"), "membership");
    const dialog = screen.getByRole("dialog", { name: "New trend" });
    await userEvent.click(within(dialog).getByRole("radio", { name: "Count" }));
    await userEvent.click(screen.getByRole("button", { name: "Save trend" }));
    await vi.waitFor(() => expect(posted).toEqual([{ name: "Gym", match_type: "note", match_text: "membership", measure: "count", range: "last_12" }]));
  });

  it("asks for a value before saving", async () => {
    const { posted } = renderPage([]);
    await userEvent.click(await screen.findByRole("button", { name: "New trend" }));
    await userEvent.type(screen.getByLabelText("Name"), "Gym");
    await userEvent.click(screen.getByRole("button", { name: "Save trend" }));
    expect(await screen.findByText("Choose a merchant.")).toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  it("narrows a note trend to a category", async () => {
    const { posted } = renderPage([]);
    await openDialog("Fuel");
    await userEvent.click(screen.getByRole("combobox", { name: "Category" }));
    await userEvent.click(await screen.findByRole("option", { name: "Food" }));
    expect(screen.getByRole("switch", { name: "Split by category" })).toBeDisabled();
    expect(screen.getByText("Choose Any category to split by category.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save trend" }));
    await vi.waitFor(() =>
      expect(posted).toEqual([{ name: "Fuel", match_type: "note", match_text: "gas", measure: "amount", range: "last_12", category_id: "c1" }]),
    );
  });

  it("splits a note trend by category, which disables the category", async () => {
    const { posted } = renderPage([]);
    await openDialog("Fuel");
    await userEvent.click(screen.getByRole("switch", { name: "Split by category" }));
    expect(screen.getByRole("combobox", { name: "Category" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Save trend" }));
    await vi.waitFor(() =>
      expect(posted).toEqual([{ name: "Fuel", match_type: "note", match_text: "gas", measure: "amount", range: "last_12", split_by_category: true }]),
    );
  });

  it("needs a date for Since a date", async () => {
    const { posted } = renderPage([]);
    await openDialog("Fuel");
    await userEvent.click(screen.getByRole("combobox", { name: "Time range" }));
    await userEvent.click(await screen.findByRole("option", { name: "Since a date" }));
    await userEvent.click(screen.getByRole("button", { name: "Save trend" }));
    expect(await screen.findByText("Choose the date to start from.")).toBeInTheDocument();
    expect(posted).toEqual([]);
    await userEvent.type(screen.getByLabelText("Since"), "2025-03-14");
    await userEvent.click(screen.getByRole("button", { name: "Save trend" }));
    await vi.waitFor(() =>
      expect(posted).toEqual([{ name: "Fuel", match_type: "note", match_text: "gas", measure: "amount", range: "since", since_date: "2025-03-14" }]),
    );
  });

  it("shows a split trend's breakdown by category, its range and the last purchase", async () => {
    const split = { ...saved, split_by_category: true, range: "since", since_date: "2025-03-14" };
    const { customUrls } = renderPage([split], todayISO());
    const bars = await screen.findByRole("list", { name: "Coffee by category, amount" });
    const rows = within(bars).getAllByRole("button");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAccessibleName(/Food/);
    expect(screen.getByRole("list", { name: "Coffee per category, per month" })).toHaveTextContent(/Saving/);
    const definition = screen.getByRole("list", { name: "Definition" });
    expect(within(definition).getByText("Since March 2025")).toBeInTheDocument();
    expect(within(definition).getByText("Split by category")).toBeInTheDocument();
    expect(within(definition).getByText("Last purchase today")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /Coffee/ })).getByText("Last purchase today")).toBeInTheDocument();
    expect(customUrls.some((u) => u.searchParams.get("split_by") === "category" && u.searchParams.get("from") === "2025-03-14")).toBe(true);
  });

  it("shows no last purchase or breakdown for a plain trend that never matched", async () => {
    renderPage([saved], null);
    await screen.findByRole("group", { name: "Trend totals" });
    expect(screen.queryByText(/Last purchase/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /by category/ })).not.toBeInTheDocument();
  });

  it("fetches a mid-month since date this year exactly, and from January 1 for Year to date", async () => {
    const year = month.slice(0, 4);
    const { customUrls } = renderPage([{ ...saved, range: "since", since_date: `${year}-01-15` }]);
    await screen.findByRole("group", { name: "Trend totals" });
    await vi.waitFor(() => {
      const froms = new Set(customUrls.map((u) => u.searchParams.get("from")));
      expect(froms).toEqual(new Set([`${year}-01-15`, `${year}-01-01`]));
    });
  });

  it("makes one request for other ranges", async () => {
    const { customUrls } = renderPage([saved]);
    await screen.findByRole("group", { name: "Trend totals" });
    expect(new Set(customUrls.map((u) => u.searchParams.get("from"))).size).toBe(1);
  });
});

/** Radix menus open from the keyboard in jsdom. */
async function openTrendMenu() {
  await screen.findByRole("group", { name: "Trend totals" });
  (await screen.findByRole("button", { name: "Trend actions" })).focus();
  await userEvent.keyboard("{Enter}");
}

describe("TrendsPage edit and delete", () => {
  it("edits a trend with a full patch that clears what was cleared", async () => {
    const { patched } = renderPage([{ ...saved, category_id: "c1" }]);
    await openTrendMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit trend" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit trend" });
    const name = within(dialog).getByLabelText("Name");
    expect(name).toHaveValue("Coffee");
    await userEvent.clear(name);
    await userEvent.type(name, "Beans coffee");
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Category" }));
    await userEvent.click(await screen.findByRole("option", { name: "Any category" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(patched).toHaveLength(1));
    expect(patched[0]).toMatchObject({
      name: "Beans coffee",
      match_type: "merchant",
      merchant_id: "m1",
      category_id: null,
      split_by_category: false,
      since_date: null,
      range: "last_12",
      measure: "amount",
    });
    expect(await screen.findByRole("button", { name: /Beans coffee/ })).toBeInTheDocument();
  });

  it("deletes a trend after confirming and shows the next one", async () => {
    const { deleted } = renderPage([saved, { ...saved, id: "s2", name: "Gas" }]);
    await openTrendMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete trend" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “Coffee”?" });
    expect(within(dialog).getByText(/Your expenses aren’t changed/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete trend" }));
    await vi.waitFor(() => expect(deleted).toEqual(["s1"]));
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: /^Coffee/ })).not.toBeInTheDocument());
    expect(await screen.findByRole("heading", { name: "Gas" })).toBeInTheDocument();
  });
});
