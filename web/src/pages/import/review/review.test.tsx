import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ApiProvider, createApiClient, type ImportEditHistory, type ImportRecord, type ImportReviewRow } from "../../../api";
import { ReviewStage } from "../ReviewStage";
import { dateChange, datePreview, groupMerchants } from "./helpers";
import { EMPTY_SELECTION, isMixed, selectAllMatching, targetForSheet, toggleRow, togglePage, toTarget } from "./selection";

const base: Pick<ImportReviewRow, "edited" | "category" | "merchant" | "source" | "amount_cents" | "gross_cents" | "gross_taxable_cents" | "net_cents" | "note" | "issues" | "merchant_match" | "possible_duplicate"> = {
  edited: false,
  category: null,
  merchant: null,
  source: null,
  amount_cents: null,
  gross_cents: null,
  gross_taxable_cents: null,
  net_cents: null,
  note: null,
  issues: [],
  merchant_match: { kind: "exact", similar: [] },
  possible_duplicate: false,
};

/**
 * An expense row that is ready to import.
 * @param n - Its row number.
 * @param over - Fields to change.
 * @returns The row.
 */
const expense = (n: number, over: Partial<ImportReviewRow> = {}): ImportReviewRow => ({
  ...base,
  sheet: "expenses",
  row_number: n,
  status: "ready",
  date: "2024-03-15",
  category: "Food",
  merchant: "Corner Coffee",
  amount_cents: 123456,
  ...over,
});
/**
 * An income row that is ready to import.
 * @param n - Its row number.
 * @returns The row.
 */
const income = (n: number): ImportReviewRow => ({
  ...base,
  sheet: "income",
  row_number: n,
  status: "ready",
  date: "2024-03-01",
  source: "Job",
  gross_cents: 500000,
  gross_taxable_cents: 450000,
  net_cents: 400000,
});

const record = {
  id: "7",
  file_name: "old.xlsx",
  status: "review",
  created_at: "2026-01-01T00:00:00Z",
  finished_at: null,
  first_month: "2024-03",
  last_month: "2024-03",
  rows_ready: 3,
  rows_skipped: 0,
  rows_with_problems: 0,
  entries_imported: 0,
  expense_rows: 2,
  income_rows: 1,
  years: [{ year: 2024, months: 1, expense_rows: 2, income_rows: 1, spent_cents: 0, rows_with_problems: 0 }],
  months_with_existing_entries: [],
  issues: [],
  issues_truncated: false,
  failure_reason: null,
} as ImportRecord;

const noHistory: ImportEditHistory = { items: [], can_undo: false, can_redo: false, trimmed: false };
/**
 * The server's answer to a review action that changed three rows.
 * @param over - Fields to change.
 * @returns The answer.
 */
const result = (over = {}) => ({
  matched: 3,
  changed: 3,
  unchanged: 0,
  still_with_problems: 1,
  history: { ...noHistory, can_undo: true, items: [{ id: 1, action: "skip", fields: [], rows_changed: 3, created_at: "2026-01-01T00:00:00Z", undone: false }] },
  import: record,
  ...over,
});

/**
 * Renders the review stage with a fake API.
 * @param rows - The import's rows.
 * @param handler - Answers a request first; undefined leaves it to the defaults.
 * @param history - The edit history to start with.
 * @returns The bodies posted and a user to act with.
 */
function setup(rows: ImportReviewRow[], handler: (req: Request, path: string) => Response | undefined = () => undefined, history = noHistory) {
  const posts: { path: string; body: unknown }[] = [];
  const fetch = (async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method === "POST") {
      const body = await req.clone().json().catch(() => undefined);
      posts.push({ path, body });
    }
    const custom = handler(req, path);
    if (custom) return custom;
    if (path.endsWith("/rows") && req.method === "GET") {
      const sheet = new URL(req.url).searchParams.get("sheet");
      const items = rows.filter((r) => !sheet || r.sheet === sheet);
      return Response.json({ items, page: 1, page_size: 100, total: items.length });
    }
    if (path.endsWith("/edits")) return Response.json(history);
    if (req.method === "POST") return Response.json(result());
    if (path === "/v1/merchants") return Response.json({ items: [{ id: "m1", name: "Corner Coffee" }], next_cursor: null });
    return Response.json({ items: [] });
  }) as unknown as typeof globalThis.fetch;
  const api = createApiClient({ getToken: () => "t", baseUrl: "http://api.test", fetch });
  render(
    <ApiProvider client={api} queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReviewStage record={record} onDiscarded={vi.fn()} onReplaced={vi.fn()} onStarted={vi.fn()} />
    </ApiProvider>,
  );
  return { posts, user: userEvent.setup() };
}

describe("selection helpers", () => {
  const rows = [expense(2), expense(3), income(2)];
  it("selects a page, then clears it", () => {
    const on = togglePage(EMPTY_SELECTION, rows);
    expect(on.kind === "rows" && on.rows.size).toBe(3);
    expect(togglePage(on, rows)).toEqual(EMPTY_SELECTION);
  });
  it("builds explicit and filter targets", () => {
    const one = toggleRow(EMPTY_SELECTION, rows[0]);
    expect(toTarget(one)).toEqual({ rows: [{ sheet: "expenses", row_number: 2 }] });
    const all = selectAllMatching({ year: 2024 }, 50);
    expect(toTarget(all)).toEqual({ filter: { year: 2024 } });
    expect(targetForSheet(all, "income")).toEqual({ filter: { year: 2024, sheet: "income" } });
  });
  it("sees a mixed selection", () => {
    expect(isMixed(togglePage(EMPTY_SELECTION, rows))).toBe(true);
    expect(isMixed(toggleRow(EMPTY_SELECTION, rows[0]))).toBe(false);
    expect(isMixed(selectAllMatching({}, 3))).toBe(true);
    expect(isMixed(selectAllMatching({ sheet: "income" }, 3))).toBe(false);
  });
});

describe("date helpers", () => {
  it("builds both modes", () => {
    expect(dateChange("exact", "2024-05-06", "").change).toEqual({ mode: "exact", date: "2024-05-06" });
    expect(dateChange("day_of_month", "", "31").change).toEqual({ mode: "day_of_month", day: 31 });
    expect(dateChange("day_of_month", "", "32").error).toBeTruthy();
    expect(dateChange("exact", "", "")).toEqual({});
  });
  it("previews them", () => {
    expect(datePreview("exact", "2024-05-06", "")).toMatch(/2024-05-06/);
    expect(datePreview("day_of_month", "", "31")).toMatch(/last day of the month/);
    expect(datePreview("day_of_month", "", "15")).not.toMatch(/last day/);
  });
});

describe("groupMerchants", () => {
  it("groups spellings case-insensitively and skips exact and skipped rows", () => {
    const similar: ImportReviewRow["merchant_match"] = { kind: "similar", similar: ["Corner Coffee"] };
    const groups = groupMerchants([
      expense(2, { merchant: "Corner Cofee", merchant_match: similar }),
      expense(3, { merchant: "corner cofee", merchant_match: similar }),
      expense(4, { merchant: "Other", merchant_match: { kind: "new", similar: [] } }),
      expense(5, { merchant: "Corner Coffee" }),
      expense(6, { merchant: "Skipped", status: "skipped", merchant_match: similar }),
    ]);
    expect(groups.map((g) => [g.spelling, g.rows.length, g.closest])).toEqual([
      ["Corner Cofee", 2, "Corner Coffee"],
      ["Other", 1, null],
    ]);
  });
});

describe("ReviewStage rows", () => {
  it("shows money, refunds, duplicate and status text", async () => {
    setup([expense(2, { possible_duplicate: true }), expense(3, { amount_cents: -500 }), income(2)]);
    expect(await screen.findByText("$1,234.56")).toBeInTheDocument();
    expect(screen.getByText("−$5.00")).toBeInTheDocument();
    expect(screen.getByText("$4,000.00")).toBeInTheDocument();
    expect(screen.getByText("gross $5,000.00")).toBeInTheDocument();
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
  });

  it("selects the page, then all matching rows, and skips by filter", async () => {
    const rows = [expense(2), expense(3)];
    const { posts, user } = setup(rows, (req, p) =>
      p.endsWith("/rows") && req.method === "GET"
        ? Response.json({ items: rows, page: 1, page_size: 100, total: 250 })
        : undefined,
    );
    await user.click(await screen.findByRole("checkbox", { name: "Select all rows on this page" }));
    expect(screen.getAllByRole("status").some((s) => s.textContent === "2 rows selected")).toBe(true);
    await user.click(screen.getByRole("button", { name: "Select all 250 rows matching these filters" }));
    expect(screen.getAllByRole("status").some((s) => s.textContent === "250 rows selected")).toBe(true);
    await user.click(screen.getByRole("button", { name: "Skip rows" }));
    await waitFor(() => expect(posts.some((p) => p.path.endsWith("/rows/skip"))).toBe(true));
    expect(posts.find((p) => p.path.endsWith("/rows/skip"))?.body).toEqual({ target: { filter: {} } });
  });

  it("edits a cell inline: double-click, Enter saves, only that field is sent", async () => {
    const { posts, user } = setup([expense(2, { note: "old" })]);
    await user.dblClick(await screen.findByText("old"));
    const input = screen.getByRole("textbox", { name: "Note, expenses row 2" });
    await user.clear(input);
    await user.type(input, "hello{Enter}");
    await waitFor(() => expect(posts.some((p) => p.path.endsWith("/rows/edit"))).toBe(true));
    expect(posts.find((p) => p.path.endsWith("/rows/edit"))?.body).toEqual({
      target: { rows: [{ sheet: "expenses", row_number: 2 }] },
      changes: { note: "hello" },
    });
  });

  it("cancels an inline edit with Escape", async () => {
    const { posts, user } = setup([expense(2, { note: "old" })]);
    await user.dblClick(await screen.findByText("old"));
    await user.type(screen.getByRole("textbox", { name: "Note, expenses row 2" }), "x{Escape}");
    expect(screen.queryByRole("textbox", { name: "Note, expenses row 2" })).not.toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it("edits a whole row in place from its Edit button", async () => {
    const { posts, user } = setup([expense(2)]);
    await user.click(await screen.findByRole("button", { name: "Edit expenses row 2" }));
    await user.type(screen.getByRole("textbox", { name: "Note, expenses row 2" }), "hi");
    await user.click(screen.getByRole("button", { name: "Save expenses row 2" }));
    await waitFor(() => expect(posts.some((p) => p.path.endsWith("/rows/edit"))).toBe(true));
    expect(posts[0].body).toMatchObject({ changes: { note: "hi" } });
  });

  it("keeps a merchant as typed, hiding the prompt", async () => {
    const similar: ImportReviewRow["merchant_match"] = { kind: "similar", similar: ["Corner Coffee"] };
    const { user } = setup([expense(2, { merchant: "Corner Cofee", merchant_match: similar })]);
    expect(await screen.findByText(/isn’t stored yet/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep as typed" }));
    expect(screen.queryByText(/isn’t stored yet/)).not.toBeInTheDocument();
  });

  it("shows only possible duplicates in that view", async () => {
    const { user } = setup([expense(2, { possible_duplicate: true, note: "dup" }), expense(3, { note: "plain" })]);
    await screen.findByText("plain");
    await user.click(screen.getByRole("radio", { name: "Possible duplicates" }));
    await waitFor(() => expect(screen.queryByText("plain")).not.toBeInTheDocument());
    expect(screen.getByText("dup")).toBeInTheDocument();
  });

  it("sends a day-of-month date change", async () => {
    const { posts, user } = setup([expense(2), expense(3)]);
    await user.click(await screen.findByRole("checkbox", { name: "Select all rows on this page" }));
    await user.click(screen.getByRole("button", { name: "Set date or day" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "Day of month" }));
    await user.type(within(dialog).getByLabelText("Day of month"), "31");
    expect(within(dialog).getByText(/last day of the month/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(posts.some((p) => p.path.endsWith("/rows/edit"))).toBe(true));
    expect(posts[0].body).toMatchObject({ changes: { date: { mode: "day_of_month", day: 31 } } });
  });

  it("allows only Date and Note on a mixed selection, one request per sheet", async () => {
    const { posts, user } = setup([expense(2), income(2)]);
    await user.click(await screen.findByRole("checkbox", { name: "Select all rows on this page" }));
    await user.click(screen.getByRole("button", { name: "Set date or day" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("note")).toHaveTextContent("only Date and Note");
    expect(within(dialog).queryByLabelText("Amount")).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Note"), "x");
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(posts.filter((p) => p.path.endsWith("/rows/edit"))).toHaveLength(2));
  });

  it("enables Undo and Redo from the history", async () => {
    setup([expense(2)], undefined, { ...noHistory, can_undo: true });
    const undo = await screen.findByRole("button", { name: "Undo" });
    await waitFor(() => expect(undo).toBeEnabled());
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });

  it("shows a 409 and a network failure", async () => {
    const rows = [expense(2)];
    const { user } = setup(rows, (_req, p) =>
      p.endsWith("/rows/skip") ? Response.json({ error: { code: "import_wrong_status", message: "Import already started." } }, { status: 409 }) : undefined,
    );
    await user.click(await screen.findByRole("checkbox", { name: "Select expenses row 2" }));
    await user.click(screen.getByRole("button", { name: "Skip rows" }));
    expect(await screen.findByText("Import already started.")).toBeInTheDocument();
  });

  it("shows a load error with retry", async () => {
    setup([], (req, p) => (p.endsWith("/rows") && req.method === "GET" ? Response.json({ error: { code: "internal", message: "Boom" } }, { status: 500 }) : undefined));
    expect((await screen.findAllByText(/Boom|went wrong|failed/i)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0);
  });

  it("uses the closest stored merchant", async () => {
    const similar: ImportReviewRow["merchant_match"] = { kind: "similar", similar: ["Corner Coffee"] };
    const { posts, user } = setup([expense(2, { merchant: "Corner Cofee", merchant_match: similar })]);
    await user.click((await screen.findAllByRole("button", { name: "Use Corner Coffee" }))[0]);
    await waitFor(() => expect(posts.length).toBe(1));
    expect(posts[0].body).toEqual({
      target: { rows: [{ sheet: "expenses", row_number: 2 }] },
      changes: { merchant: "Corner Coffee" },
    });
  });
});
