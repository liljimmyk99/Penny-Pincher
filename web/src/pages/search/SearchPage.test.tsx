import { DEFAULT_PREFERENCES } from "../../api";
import { act, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { renderSection, type Call } from "../../test/renderSection";
import { SearchPage } from "./SearchPage";

/**
 * A confirmed expense as the search returns it.
 * @param id - Its id.
 * @param merchant - Its merchant's name.
 * @param over - Fields to change.
 * @returns The entry.
 */
const expense = (id: string, merchant: string, over = {}) => ({
  type: "expense",
  id,
  date: "2026-03-10",
  confirmed: true,
  category_id: "c1",
  merchant: { id: `m${id}`, name: merchant },
  amount_cents: 1250,
  ...over,
});
const income = {
  type: "income",
  id: "i1",
  date: "2026-03-01",
  confirmed: true,
  income_source_id: "s1",
  income_source_name: "Job",
  gross_cents: 500000,
  gross_taxable_cents: 450000,
  net_cents: 400000,
};

const noHistory = { items: [], can_undo: false, can_redo: false };
const batch = { id: "b1", action: "edit", created_at: "2026-03-11T10:00:00Z", fields: ["note"], entries_changed: 2, undone: false };
const history = { items: [batch], can_undo: true, can_redo: false };

/**
 * Renders the search page with a fake API that answers every search with the same entries.
 * @param items - The entries found.
 * @param total - How many match in all, when more than were returned.
 * @param extra - Answers requests the defaults don't cover.
 * @returns The calls so far and a user to act with.
 */
function setup(items: unknown[], total = items.length, extra?: (call: Call, url: URL, req: { body: unknown }) => Response | undefined) {
  const out = renderSection(
    <Routes>
      <Route path="*" element={<SearchPage />} />
    </Routes>,
    async (req, url) => {
      const path = url.pathname;
      const body = req.method === "GET" ? undefined : await req.clone().json().catch(() => undefined);
      if (req.method === "GET" && path === "/v1/search")
        return Response.json({
          items,
          next_cursor: null,
          counts: { expenses: items.filter((i) => (i as { type: string }).type === "expense").length, income: items.filter((i) => (i as { type: string }).type === "income").length, total },
          merchants: [{ id: "m1", name: "Corner Coffee", entries: 2, total_cents: 2500 }],
        });
      if (path === "/v1/categories") return Response.json({ items: [{ id: "c1", name: "Food" }, { id: "c2", name: "Fun" }] });
      if (path === "/v1/income-sources") return Response.json({ items: [{ id: "s1", name: "Job" }] });
      if (path === "/v1/merchants") return Response.json({ items: [], next_cursor: null });
      if (path === "/v1/bulk-edits" && req.method === "GET") return Response.json(noHistory);
      const custom = extra?.({ method: req.method, path, search: url.search }, url, { body });
      return custom;
    },
  );
  return out;
}

const previewResult = {
  dry_run: true,
  matched: 2,
  changed: 2,
  unchanged: 0,
  created_merchants: [],
  problems: [],
  items: [
    { type: "expense", id: "1", before: { date: "2026-03-10", confirmed: true, merchant: "Corner Coffee", amount_cents: 1250 }, after: { date: "2026-03-10", confirmed: true, merchant: "Corner Coffee", amount_cents: 1250, note: "trip" } },
  ],
};

describe("SearchPage", () => {
  it("drops Not confirmed when Preferences turns the flags off", async () => {
    setup([expense("3", "New", { confirmed: false })], 1, (call) =>
      call.path === "/v1/me/preferences" ? Response.json({ ...DEFAULT_PREFERENCES, show_unconfirmed: false }) : undefined,
    );
    await screen.findByText(/1 result/);
    await waitFor(() => expect(screen.queryByText("Not confirmed")).not.toBeInTheDocument());
  });

  it("lists results with badges and counts, and highlights the match", async () => {
    setup([expense("1", "Corner Coffee"), expense("2", "Refund Shop", { amount_cents: -500 }), expense("3", "New", { confirmed: false }), income]);
    expect(await screen.findByText(/4 results/)).toBeInTheDocument();
    expect(screen.getByText("Refund")).toBeInTheDocument();
    expect(screen.getByText("Not confirmed")).toBeInTheDocument();
    expect(screen.getByText("Income")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Select expense Corner Coffee/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filter by Corner Coffee" })).toBeInTheDocument();
  });

  it("sorts every match on the server from the column headings, keeping the filters", async () => {
    const { user, calls } = setup([expense("1", "Corner Coffee"), income]);
    await screen.findByText(/2 results/);
    /**
     * The query string of the latest search.
     * @returns The text, starting with "?".
     */
    const searched = () => calls.filter((c) => c.path === "/v1/search").at(-1)!.search;
    expect(searched()).toContain("sort=date&order=desc");

    await user.click(screen.getByRole("button", { name: "Amount" }));
    await waitFor(() => expect(searched()).toContain("sort=amount&order=desc"));
    expect(screen.getByRole("button", { name: "Amount" }).closest("th")).toHaveAttribute("aria-sort", "descending");

    await user.click(screen.getByRole("button", { name: "Amount" }));
    await waitFor(() => expect(searched()).toContain("sort=amount&order=asc"));

    await user.click(screen.getByRole("button", { name: "Merchant or source" }));
    await waitFor(() => expect(searched()).toContain("sort=name&order=asc"));
    await user.click(screen.getByRole("tab", { name: /^Incomes/ }));
    await waitFor(() => expect(searched()).toContain("type=income"));
    expect(searched()).toContain("sort=name&order=asc");
  });

  it("selects the page, then all matching, and limits a mixed edit to date and note", async () => {
    const { user } = setup([expense("1", "Corner Coffee"), income], 40);
    await screen.findByText(/results/);
    await user.click(screen.getByRole("checkbox", { name: "Select all results on this page" }));
    expect(screen.getByText("2 entries selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Select all 40 matching" }));
    expect(screen.getByText("40 entries selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit note" }));
    expect(screen.getByText(/only Date and Note can change/)).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByText("Category")).not.toBeInTheDocument();
  });

  it("previews, applies and undoes an edit from the toast", async () => {
    const { user, calls } = setup([expense("1", "Corner Coffee"), expense("2", "Corner Coffee")], 2, (c, _url, req) => {
      if (c.method !== "POST") return undefined;
      if (c.path === "/v1/bulk-edits") {
        const dry = (req.body as { dry_run?: boolean }).dry_run;
        return Response.json(dry ? previewResult : { ...previewResult, dry_run: false, batch, history });
      }
      if (c.path === "/v1/bulk-edits/b1/undo") return Response.json({ restored: 2, skipped: 0, history: noHistory });
      return undefined;
    });
    await screen.findByText(/results/);
    await user.click(screen.getByRole("checkbox", { name: "Select all results on this page" }));
    await user.click(screen.getByRole("button", { name: "Edit note" }));
    await user.click(screen.getByRole("button", { name: "Preview changes" }));
    expect(await screen.findByText(/Fill in at least one field/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Note" }), "trip");
    await user.click(screen.getByRole("button", { name: "Preview changes" }));
    expect(await screen.findByTestId("preview-summary")).toHaveTextContent("2 will change");
    expect(screen.getByRole("list", { name: "Changed entries" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Apply to 2 entries/ }));
    const dry = calls.filter((c) => c.method === "POST" && c.path === "/v1/bulk-edits").map((c) => (c.body as { dry_run: boolean }).dry_run);
    expect(dry).toEqual([true, false]);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/v1/bulk-edits/b1/undo")).toBe(true));
  });

  it("offers category only on Transactions, shows active filters as chips, and picks a period", async () => {
    const { user, calls } = setup([expense("1", "Corner Coffee")]);
    await screen.findByText(/1 result/);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByRole("combobox", { name: "Category" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Income source" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("tab", { name: /^Transactions/ }));
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.click(screen.getByRole("checkbox", { name: "Refunds only" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/v1/search" && c.search.includes("refunds_only=true"))).toBe(true));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Remove filter Refunds only" }));
    expect(screen.queryByRole("button", { name: "Remove filter Refunds only" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Period: Any time" }));
    await user.click(screen.getByRole("button", { name: "March" }));
    expect(await screen.findByRole("button", { name: "Period: March, any year" })).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === "/v1/search" && c.search.includes("month=3"))).toBe(true));
  });

  it("has type tabs with counts, a footer total and a Use suggestion", async () => {
    const { user, calls } = setup([expense("1", "Corner Coffee", { note: "beans" }), expense("2", "Other"), income], 3, (c) =>
      c.path === "/v1/merchants/similar" ? Response.json({ kind: "similar", similar: ["Corner Coffee"] }) : undefined,
    );
    expect(await screen.findByRole("tab", { name: /^All\s*3/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Transactions\s*2/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Incomes\s*1/ })).toBeInTheDocument();
    expect(screen.getByText("Expense total $25.00")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Incomes/ }));
    await waitFor(() => expect(calls.some((c) => c.path === "/v1/search" && c.search.includes("type=income"))).toBe(true));
    await user.type(screen.getByRole("searchbox", { name: "Search entries" }), "corner cofe");
    await user.click(await screen.findByRole("button", { name: "Use Corner Coffee" }));
    expect(screen.getByRole("searchbox", { name: "Search entries" })).toHaveValue("Corner Coffee");
  });

  it("offers the four edit actions on a selection", async () => {
    const { user } = setup([expense("1", "Corner Coffee")]);
    await screen.findByText(/1 result/);
    await user.click(screen.getByRole("checkbox", { name: /Select expense Corner Coffee/ }));
    for (const n of ["Edit merchant", "Edit category", "Set date or day", "Edit note"]) expect(screen.getByRole("button", { name: n })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
  });

  it("confirms a bulk delete with the dry run's totals, deletes, undoes and labels it in history", async () => {
    const deletion = {
      expense_count: 1, expense_cents: 1250, refund_count: 1, refund_cents: -500,
      income_count: 1, gross_cents: 500000, gross_taxable_cents: 450000, net_cents: 400000,
      unlinked_refunds: 1, items: [],
    };
    const deleted = { ...batch, action: "delete", fields: [], entries_changed: 3 };
    const after = { items: [deleted], can_undo: true, can_redo: false };
    const { user, calls } = setup([expense("1", "Corner Coffee"), expense("2", "Shop", { amount_cents: -500 }), income], 3, (c, _url, req) => {
      if (c.method !== "POST") return undefined;
      if (c.path === "/v1/bulk-edits") {
        const dry = (req.body as { dry_run: boolean }).dry_run;
        const out = { ...previewResult, dry_run: dry, matched: 3, changed: 3, items: [], deletion };
        return Response.json(dry ? out : { ...out, batch: deleted, history: after });
      }
      if (c.path === "/v1/bulk-edits/b1/undo") return Response.json({ restored: 3, skipped: 0, history: noHistory });
      return undefined;
    });
    await screen.findByText(/3 results/);
    await user.click(screen.getByRole("checkbox", { name: "Select all results on this page" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Delete 3 entries?" }));
    expect(await dialog.findByText("1 expense: $12.50")).toBeInTheDocument();
    expect(dialog.getByText("1 refund: −$5.00")).toBeInTheDocument();
    expect(dialog.getByText("1 income entry: gross $5,000.00, taxable $4,500.00, net $4,000.00")).toBeInTheDocument();
    expect(dialog.getByText(/1 refund that stays will lose its link/)).toBeInTheDocument();
    expect(dialog.getByText("You can undo this from Search.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Delete 3 entries" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    const sent = calls.filter((c) => c.method === "POST" && c.path === "/v1/bulk-edits").map((c) => c.body);
    const target = { expense_ids: ["1", "2"], income_ids: ["i1"] };
    expect(sent).toEqual([
      { target, delete: true, dry_run: true },
      { target, delete: true, dry_run: false },
    ]);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/v1/bulk-edits/b1/undo")).toBe(true));
  });

  it("labels a delete in the edit history", async () => {
    const items = [{ ...batch, action: "delete", fields: [] }];
    const { user } = renderSection(<Routes><Route path="*" element={<SearchPage />} /></Routes>, async (_req, url) =>
      url.pathname === "/v1/bulk-edits"
        ? Response.json({ items, can_undo: true, can_redo: false })
        : Response.json({ items: [], next_cursor: null, counts: { expenses: 0, income: 0, total: 0 }, merchants: [] }),
    );
    await user.click(await screen.findByRole("button", { name: "Edit history" }));
    expect(await screen.findByText("2 entries deleted")).toBeInTheDocument();
  });

  it("shows an income entry's gross and gross taxable", async () => {
    setup([income]);
    expect(await screen.findByText("Gross $5,000.00 · Taxable $4,500.00")).toBeInTheDocument();
  });

  it("edits one row with the month view's editor", async () => {
    const { user, calls } = setup([expense("1", "Corner Coffee"), income], 2, (c) =>
      c.method === "PATCH" ? Response.json({}) : undefined,
    );
    await user.click(await screen.findByRole("button", { name: /Edit expense Corner Coffee/ }));
    const dialog = within(screen.getByRole("dialog", { name: "Edit expense" }));
    await user.type(dialog.getByRole("textbox", { name: /Note/ }), "trip");
    await user.click(dialog.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH" && c.path === "/v1/expenses/1")).toBe(true));
    await user.click(screen.getByRole("button", { name: /Edit income/ }));
    expect(screen.getByRole("dialog", { name: "Edit income entry" })).toBeInTheDocument();
  });

  it("keeps the bulk edit's values when the window crosses the phone breakpoint", async () => {
    let phone = false;
    const listeners = new Set<() => void>();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      get matches() {
        return phone;
      },
      media: query,
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    })) as unknown as typeof window.matchMedia;
    try {
      const { user } = setup([expense("1", "Corner Coffee"), expense("2", "Corner Coffee")]);
      await screen.findByText(/results/);
      await user.click(screen.getByRole("checkbox", { name: "Select all results on this page" }));
      await user.click(screen.getByRole("button", { name: "Edit note" }));
      await user.type(screen.getByRole("textbox", { name: "Note" }), "kept");
      for (const next of [true, false]) {
        phone = next;
        act(() => listeners.forEach((l) => l()));
      }
      expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("kept");
    } finally {
      window.matchMedia = original;
    }
  });

  it("starts on Day of month across months, previews the category and suggests a stored merchant", async () => {
    const changed = {
      ...previewResult,
      items: [
        {
          type: "expense",
          id: "1",
          before: { date: "2026-03-10", confirmed: true, merchant: "Corner Coffee", category_id: "c1", amount_cents: 1250 },
          after: { date: "2026-03-10", confirmed: true, merchant: "Corner Coffee", category_id: "c2", amount_cents: 1250 },
        },
      ],
    };
    const { user } = setup([expense("1", "Corner Coffee"), expense("2", "Corner Coffee", { date: "2026-02-10" })], 2, (c) => {
      if (c.path === "/v1/merchants/similar") return Response.json({ kind: "similar", similar: ["Corner Coffee"] });
      if (c.method === "POST" && c.path === "/v1/bulk-edits") return Response.json(changed);
      return undefined;
    });
    await screen.findByText(/results/);
    await user.click(screen.getByRole("checkbox", { name: "Select all results on this page" }));
    await user.click(screen.getByRole("button", { name: "Edit note" }));
    expect(screen.getByRole("spinbutton", { name: "Day of month" })).toBeInTheDocument();
    // "Edit note" moves focus to Note just after the dialog opens; typing before that lands would
    // be split between Merchant and Note.
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Note" })).toHaveFocus());
    await user.type(screen.getByRole("combobox", { name: "Merchant" }), "Corner Cofee");
    await user.click(await screen.findByRole("button", { name: "Corner Coffee" }));
    await user.click(screen.getByRole("button", { name: "Preview changes" }));
    const list = within(await screen.findByRole("list", { name: "Changed entries" }));
    expect(list.getByText(/Food/)).toBeInTheDocument();
    expect(list.getByText(/Fun/)).toBeInTheDocument();
  });
});
