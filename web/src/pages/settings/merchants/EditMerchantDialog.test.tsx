import { screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_PREFERENCES, type Schemas } from "../../../api";
import { renderSection } from "../../../test/renderSection";
import { EditMerchantDialog } from "./EditMerchantDialog";

const store = { id: "7", name: "Corner Store" };

/**
 * An expense of the merchant.
 * @param id - Its id.
 * @param date - Its date.
 * @param cents - Its amount; negative for a refund.
 * @returns The expense.
 */
const expense = (id: string, date: string, cents: number) =>
  ({ id, date, amount_cents: cents, category_id: "c1", merchant: store, note: null, confirmed: true, refunded_expense_id: null, label_ids: [] as string[] }) as Schemas["Expense"];

/**
 * An in-memory API where applying any edit moves the targeted expenses to another merchant, and undo
 * brings them back.
 * @param start - The merchant's expenses.
 * @returns A handler for `renderSection`.
 */
function backend(start: Schemas["Expense"][]) {
  let items = start;
  const history = { items: [], can_undo: false, can_redo: false };
  return async (req: Request, url: URL) => {
    if (url.pathname === "/v1/expenses") return Response.json({ items, next_cursor: null });
    if (url.pathname === "/v1/categories") return Response.json({ items: [{ id: "c1", name: "Food" }] });
    if (url.pathname === "/v1/income-sources") return Response.json({ items: [] });
    if (url.pathname === "/v1/me/preferences") return Response.json(DEFAULT_PREFERENCES);
    if (url.pathname === "/v1/merchants") return Response.json({ items: [{ id: "8", name: "Bakery" }], next_cursor: null });
    if (url.pathname === "/v1/bulk-edits/b1/undo") {
      items = start;
      return Response.json({ restored: 1, skipped: 0, history });
    }
    if (url.pathname === "/v1/bulk-edits") {
      const body = (await req.json()) as Schemas["BulkEditRequest"];
      const ids = body.target.expense_ids ?? [];
      if (!body.dry_run) items = items.filter((e) => !ids.includes(e.id));
      return Response.json({
        matched: ids.length,
        changed: ids.length,
        unchanged: 0,
        items: [],
        problems: [],
        created_merchants: [],
        batch: body.dry_run ? null : { id: "b1", action: "edit" },
      });
    }
    return undefined;
  };
}

const three = [expense("1", "2026-03-04", 500), expense("2", "2026-02-01", -200), expense("3", "2026-01-09", 900)];

/**
 * Renders the dialog.
 * @param items - The merchant's expenses.
 * @returns What `renderSection` returns.
 */
const open = (items: Schemas["Expense"][]) =>
  renderSection(<EditMerchantDialog merchant={store} onRename={async () => {}} onClose={() => {}} />, backend(items));

describe("Edit merchant", () => {
  it("lists the transactions newest first, with refunds marked", async () => {
    const { calls } = open(three);
    const rows = (await screen.findAllByRole("row")).slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("$5.00");
    expect(rows[1]).toHaveTextContent("Refund");
    expect(calls.find((c) => c.path === "/v1/expenses")!.search).toContain("merchant_id=7");
  });

  it("moves one transaction away through the bulk edit, then undoes it", async () => {
    const { calls, user } = open([three[0]]);
    await user.click(await screen.findByRole("button", { name: /^Edit expense Corner Store/ }));
    const form = await screen.findByRole("dialog", { name: "Edit 1 entry" });
    await user.type(within(form).getByRole("combobox", { name: "Merchant" }), "Bakery");
    await user.click(within(form).getByRole("button", { name: "Preview changes" }));
    await user.click(await screen.findByRole("button", { name: "Apply to 1 entry" }));

    expect(await screen.findByText("Updated 1 entry.")).toBeInTheDocument();
    expect(await screen.findByText("No transactions use this merchant.")).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/v1/bulk-edits").at(-1)!.body).toEqual({
      target: { expense_ids: ["1"] },
      changes: { merchant: "Bakery" },
      dry_run: false,
    });

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Undid the edit: 1 entry restored")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Edit expense Corner Store/ })).toBeInTheDocument();
  });

  it("bulk edits the selected transactions", async () => {
    const { calls, user } = open(three);
    await user.click(await screen.findByRole("checkbox", { name: "Select all results on this page" }));
    expect(screen.getByText("3 entries selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit note" }));
    const form = await screen.findByRole("dialog", { name: "Edit 3 entries" });
    // Three months: nothing moves unless a day is given.
    expect(within(form).getByLabelText("Day of month", { selector: "input" })).toBeInTheDocument();
    await user.type(within(form).getByRole("textbox", { name: /^Note/ }), "fixed");
    await user.click(within(form).getByRole("button", { name: "Preview changes" }));
    await user.click(await screen.findByRole("button", { name: "Apply to 3 entries" }));
    expect(await screen.findByText("Updated 3 entries.")).toBeInTheDocument();
    const sent = calls.filter((c) => c.path === "/v1/bulk-edits").at(-1)!.body as Schemas["BulkEditRequest"];
    expect(sent.target.expense_ids).toEqual(["1", "2", "3"]);
    await waitFor(() => expect(screen.queryByText("3 entries selected")).not.toBeInTheDocument());
  });

  it("returns focus to the row when its edit form closes", async () => {
    const { user } = open([three[0]]);
    const edit = await screen.findByRole("button", { name: /^Edit expense Corner Store/ });
    await user.click(edit);
    await screen.findByRole("dialog", { name: "Edit 1 entry" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(edit).toHaveFocus());
    expect(screen.getByRole("dialog", { name: "Edit “Corner Store”" })).toBeInTheDocument();
  });

  it("shows a failed load with Try again", async () => {
    let fail = true;
    const ok = backend(three);
    const { user } = renderSection(
      <EditMerchantDialog merchant={store} onRename={async () => {}} onClose={() => {}} />,
      (req, url) =>
        fail && url.pathname === "/v1/expenses"
          ? Response.json({ error: { code: "internal", message: "Oops." } }, { status: 500 })
          : ok(req, url),
    );
    expect(await screen.findByText(/Couldn’t load the transactions/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findAllByRole("row")).toHaveLength(4);
  });
});
