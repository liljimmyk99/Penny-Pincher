import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ApiProvider, createApiClient, type Schemas } from "../../api";
import { TransactionsPage } from "../transactions/TransactionsPage";
import { Toaster } from "../../components/ui/sonner";
import { UndoApplyHost } from "./UndoApplyHost";

/**
 * The template-copy flow on Transactions (root AGENTS.md §6.9, web/AGENTS.md
 * "Empty states → New month"): offer, copy, unconfirmed styling, per-row and
 * bulk confirm, undo, the full-reset confirmation, and save as template.
 */

const MONTH = "2020-04";
const PREVIOUS = "2020-03";
const stamp = "2020-01-01T00:00:00Z";

/**
 * A category as the API returns it. Id "9" is protected.
 * @param id - Its id, also used as its sort order.
 * @param name - Its name.
 * @param is_saving - Makes it a saving category.
 * @returns The category.
 */
const category = (id: string, name: string, is_saving = false): Schemas["Category"] => ({
  id,
  name,
  color: null,
  is_saving,
  is_protected: id === "9",
  sort_order: Number(id),
  created_at: stamp,
  updated_at: stamp,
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
  has_entries: false,
  sort_order: Number(id),
  created_at: stamp,
  updated_at: stamp,
});

/**
 * The template most tests use: one paycheck and two bills, one of them on day 31.
 * @returns A fresh copy.
 */
function standardMonth(): Schemas["Template"] {
  return {
    id: "t1",
    name: "Standard month",
    is_default: true,
    created_at: stamp,
    updated_at: stamp,
    income_items: [
      { id: "ti1", income_source_id: "1", day_of_month: 15, gross_cents: 300000, gross_taxable_cents: 280000, net_cents: 210000, note: "Paycheck", sort_order: 0 },
    ],
    expense_items: [
      { id: "te1", category_id: "2", merchant: { id: "m1", name: "Rent" }, day_of_month: 1, amount_cents: 120000, note: null, sort_order: 0 },
      { id: "te2", category_id: "1", merchant: { id: "m2", name: "Brokerage" }, day_of_month: 31, amount_cents: 30000, note: null, sort_order: 1 },
    ],
  };
}

/**
 * A confirmed expense as the API returns it; a negative amount makes it a refund.
 * @param id - Its id.
 * @param date - `YYYY-MM-DD`.
 * @param merchant - Its merchant.
 * @param amount - Integer cents.
 * @param extra - Fields to change.
 * @returns The expense.
 */
function expense(id: string, date: string, merchant: Schemas["Merchant"], amount: number, extra: Partial<Schemas["Expense"]> = {}): Schemas["Expense"] {
  return {
    id,
    date,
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
 * @param date - `YYYY-MM-DD`.
 * @param net - Net in integer cents.
 * @param extra - Fields to change.
 * @returns The entry.
 */
function income(id: string, date: string, net: number, extra: Partial<Schemas["IncomeEntry"]> = {}): Schemas["IncomeEntry"] {
  return {
    id,
    date,
    income_source_id: "1",
    gross_cents: 300000,
    gross_taxable_cents: 280000,
    net_cents: net,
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
 * Enough of the API for the flow; template copies are made the way the backend makes them.
 * @param setup - Changes the starting state.
 * @returns Its state, the calls that changed something, and the `fetch` to use.
 */
function fakeBackend(setup?: (state: State) => void) {
  const state = {
    categories: [category("1", "Saving", true), category("2", "Housing"), category("9", "Other")],
    sources: [source("1", "Employer A"), source("9", "Other")],
    templates: [standardMonth()],
    expenses: [expense("p1", `${PREVIOUS}-01`, { id: "m1", name: "Rent" }, 118000)] as Schemas["Expense"][],
    income: [income("p2", `${PREVIOUS}-15`, 205000)] as Schemas["IncomeEntry"][],
    applies: [] as Schemas["TemplateApply"][],
    saveError: null as null | { status: number; body: unknown },
  };
  setup?.(state as State);
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let nextId = 1;

  const inMonth = (date: string, month: string) => date.startsWith(month);
  const lastDay = (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return new Date(y, m, 0).getDate();
  };
  const onDay = (month: string, day: number) => `${month}-${String(Math.min(day, lastDay(month))).padStart(2, "0")}`;
  const unconfirmedOf = (applyId: string) =>
    state.expenses.filter((e) => e.template_apply_id === applyId && !e.confirmed).length +
    state.income.filter((e) => e.template_apply_id === applyId && !e.confirmed).length;
  // What each replace deleted, for Undo to put back.
  const snapshots = new Map<string, { expenses: Schemas["Expense"][]; income: Schemas["IncomeEntry"][] }>();
  const applyView = (a: Schemas["TemplateApply"]) => ({ ...a, unconfirmed_count: unconfirmedOf(a.id), restorable: snapshots.has(a.id) });
  const summary = (t: Schemas["Template"]): Schemas["TemplateSummary"] => ({
    id: t.id,
    name: t.name,
    is_default: t.is_default,
    expense_item_count: t.expense_items.length,
    income_item_count: t.income_items.length,
    created_at: stamp,
    updated_at: stamp,
  });
  const err = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const q = url.searchParams;
    const body = req.method === "POST" || req.method === "PATCH" ? await req.json().catch(() => undefined) : undefined;
    if (req.method !== "GET") calls.push({ method: req.method, path, body });

    if (req.method === "GET") {
      if (path === "/v1/categories") return Response.json({ items: state.categories });
      if (path === "/v1/income-sources") return Response.json({ items: state.sources });
      if (path === "/v1/templates") return Response.json({ items: state.templates.map(summary) });
      const t = /^\/v1\/templates\/(\w+)$/.exec(path);
      if (t) {
        const found = state.templates.find((x) => x.id === t[1]);
        return found ? Response.json(found) : err(404, "not_found", "Not found.");
      }
      if (path === "/v1/template-applies")
        return Response.json({ items: state.applies.filter((a) => a.month === q.get("month")).map(applyView) });
      if (path === "/v1/expenses") {
        const items = state.expenses.filter((e) => inMonth(e.date, q.get("month") ?? "")).sort((a, b) => b.date.localeCompare(a.date));
        return Response.json({ items, next_cursor: null });
      }
      if (path === "/v1/income-entries") {
        const items = state.income.filter((e) => inMonth(e.date, q.get("month") ?? "")).sort((a, b) => b.date.localeCompare(a.date));
        return Response.json({ items, next_cursor: null });
      }
      if (path === "/v1/merchants") return Response.json({ items: [], next_cursor: null });
    }

    const apply = /^\/v1\/months\/([\d-]+)\/apply-template$/.exec(path);
    if (req.method === "POST" && apply) {
      const month = apply[1];
      const { template_id, mode } = body as { template_id: string; mode: "add_missing" | "replace_month" };
      const template = state.templates.find((t) => t.id === template_id)!;
      const gone = {
        expenses: mode === "replace_month" ? state.expenses.filter((e) => inMonth(e.date, month)) : [],
        income: mode === "replace_month" ? state.income.filter((e) => inMonth(e.date, month)) : [],
      };
      state.expenses = state.expenses.filter((e) => !gone.expenses.includes(e));
      state.income = state.income.filter((e) => !gone.income.includes(e));
      const expenseItems = template.expense_items.filter(
        (i) => !state.expenses.some((e) => inMonth(e.date, month) && e.merchant.id === i.merchant.id && e.category_id === i.category_id),
      );
      const incomeItems = template.income_items.filter(
        (i) => !state.income.some((e) => inMonth(e.date, month) && e.income_source_id === i.income_source_id),
      );
      const id = `a${nextId++}`;
      if (gone.expenses.length + gone.income.length > 0) snapshots.set(id, gone);
      for (const i of expenseItems)
        state.expenses.push(
          expense(`c${nextId++}`, onDay(month, i.day_of_month), i.merchant, i.amount_cents, {
            category_id: i.category_id,
            confirmed: false,
            template_apply_id: id,
          }),
        );
      for (const i of incomeItems)
        state.income.push(
          income(`c${nextId++}`, onDay(month, i.day_of_month), i.net_cents, {
            income_source_id: i.income_source_id,
            note: i.note,
            confirmed: false,
            template_apply_id: id,
          }),
        );
      const a: Schemas["TemplateApply"] = {
        id,
        template_id,
        template_name: template.name,
        month,
        applied_at: stamp,
        created_expense_count: expenseItems.length,
        created_income_entry_count: incomeItems.length,
        unconfirmed_count: 0,
        restorable: false,
      };
      state.applies.unshift(a);
      return Response.json(
        {
          ...applyView(a),
          skipped_count: template.expense_items.length + template.income_items.length - expenseItems.length - incomeItems.length,
          removed_expense_count: gone.expenses.length,
          removed_income_entry_count: gone.income.length,
        },
        { status: 201 },
      );
    }
    const undo = /^\/v1\/template-applies\/(\w+)\/undo$/.exec(path);
    if (req.method === "POST" && undo) {
      const snapshot = snapshots.get(undo[1]);
      snapshots.delete(undo[1]);
      const gone = (e: { template_apply_id: string | null; confirmed: boolean }) =>
        e.template_apply_id === undo[1] && (snapshot !== undefined || !e.confirmed);
      const counts = {
        removed_expense_count: state.expenses.filter(gone).length,
        removed_income_entry_count: state.income.filter(gone).length,
        restored_expense_count: snapshot?.expenses.length ?? 0,
        restored_income_entry_count: snapshot?.income.length ?? 0,
      };
      state.expenses = [...state.expenses.filter((e) => !gone(e)), ...(snapshot?.expenses ?? [])];
      state.income = [...state.income.filter((e) => !gone(e)), ...(snapshot?.income ?? [])];
      return Response.json(counts);
    }
    const confirmAll = /^\/v1\/months\/([\d-]+)\/confirm-all$/.exec(path);
    if (req.method === "POST" && confirmAll) {
      let ce = 0;
      let ci = 0;
      for (const e of state.expenses)
        if (inMonth(e.date, confirmAll[1]) && !e.confirmed) {
          e.confirmed = true;
          ce++;
        }
      for (const e of state.income)
        if (inMonth(e.date, confirmAll[1]) && !e.confirmed) {
          e.confirmed = true;
          ci++;
        }
      return Response.json({ confirmed_expense_count: ce, confirmed_income_entry_count: ci });
    }
    const save = /^\/v1\/months\/([\d-]+)\/save-as-template$/.exec(path);
    if (req.method === "POST" && save) {
      if (state.saveError) return Response.json(state.saveError.body, { status: state.saveError.status });
      const t = { ...standardMonth(), id: `t${nextId++}`, name: (body as { name: string }).name };
      state.templates.push(t);
      return Response.json(t, { status: 201 });
    }
    const entry = /^\/v1\/(expenses|income-entries)\/(\w+)$/.exec(path);
    if (req.method === "PATCH" && entry) {
      const list = (entry[1] === "expenses" ? state.expenses : state.income) as { id: string; confirmed: boolean }[];
      const index = list.findIndex((e) => e.id === entry[2]);
      list[index] = { ...list[index], confirmed: true, ...(body as object) };
      return Response.json(list[index]);
    }
    return err(404, "not_found", `No route ${req.method} ${path}`);
  }

  return { state, calls, fetch: vi.fn((req: Request) => handle(req)) };
}

/**
 * Renders Transactions with a fake API, the toasts and the undo host.
 * @param setup - Changes the starting state.
 * @param month - The month to open, `YYYY-MM`.
 * @returns The fake API and a user to act with.
 */
function renderPage(setup?: (state: State) => void, month = MONTH) {
  const backend = fakeBackend(setup);
  const client = createApiClient({
    baseUrl: "http://api.test",
    getToken: () => "tok",
    fetch: backend.fetch as unknown as typeof fetch,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <MemoryRouter initialEntries={[`/transactions?month=${month}`]}>
        <Routes>
          <Route path="/transactions" element={<TransactionsPage />} />
        </Routes>
      </MemoryRouter>
      <Toaster />
      <UndoApplyHost />
    </ApiProvider>,
  );
  return { backend, user: userEvent.setup() };
}

/**
 * The POST calls to some path.
 * @param backend - The fake API.
 * @param re - Matches the path.
 * @returns The calls, in order.
 */
const posts = (backend: ReturnType<typeof fakeBackend>, re: RegExp) => backend.calls.filter((c) => c.method === "POST" && re.test(c.path));
/**
 * Waits for the new-month offer.
 * @returns The element.
 */
const offer = () => screen.findByRole("region", { name: "Start April from your template?" });
/**
 * Waits for the unconfirmed banner.
 * @returns The element.
 */
const banner = () => screen.findByRole("region", { name: "Unconfirmed items" });
/**
 * The rows of the expenses table, without its heading.
 * @returns The elements.
 */
const expenseRows = () => within(within(screen.getByRole("region", { name: /^Expenses/ })).getByRole("table")).getAllByRole("row").slice(1);
/**
 * The rows of the income table, without its heading.
 * @returns The elements.
 */
const incomeRows = () => within(within(screen.getByRole("region", { name: /^Income/ })).getByRole("table")).getAllByRole("row").slice(1);

/**
 * Accepts the new-month offer and waits for the copies.
 * @param user - The user to act as.
 */
async function copyTemplate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(await offer()).getByRole("button", { name: "Copy into April" }));
  await banner();
}

describe("new month: start from a template", () => {
  it("offers the template with a preview of its paychecks and bills, beside last month", async () => {
    renderPage();
    const card = await offer();

    const paychecks = await within(card).findByRole("table", { name: /^Paychecks/ });
    expect(within(paychecks).getAllByRole("row").map((r) => r.textContent)).toEqual([
      "DayItemNetMarch",
      "15Employer APaycheck$2,100.00$2,050.00",
      "Total$2,100.00",
    ]);
    const bills = within(card).getByRole("table", { name: /^Bills/ });
    expect(within(bills).getAllByRole("row").map((r) => r.textContent)).toEqual([
      "DayItemAmountMarch",
      "1RentHousing$1,200.00$1,180.00",
      "31BrokerageSaving$300.00—",
      "Total$1,500.00",
    ]);
    expect(within(card).getByRole("group", { name: "Standard month totals" })).toHaveTextContent(
      "Planned net income$2,100.00March: $2,050.00Planned spending$1,500.00March: $1,180.00Left over$600.00March: $870.00",
    );
    expect(within(card).getByRole("link", { name: "Edit template" })).toHaveAttribute("href", "/settings/templates?template=t1");
  });

  it("copies the template as unconfirmed entries, flagged until checked", async () => {
    const { backend, user } = renderPage();
    await copyTemplate(user);

    expect(posts(backend, /apply-template$/)).toEqual([
      { method: "POST", path: `/v1/months/${MONTH}/apply-template`, body: { template_id: "t1", mode: "add_missing" } },
    ]);
    expect(await banner()).toHaveTextContent("3 items copied from “Standard month” · unconfirmed until you check each one.");
    expect(screen.getByText("Copied 3 items into April")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /from your template/ })).not.toBeInTheDocument();

    // Day 31 lands on April 30 (the backend clamps; the client shows its date).
    await waitFor(() => expect(expenseRows()).toHaveLength(2));
    for (const row of expenseRows()) {
      expect(row).toHaveAttribute("data-variant", "unconfirmed");
      expect(row).toHaveTextContent("Unconfirmed");
    }
    await user.click(screen.getByRole("radio", { name: "Income" }));
    for (const row of await screen.findAllByRole("row").then(() => incomeRows())) {
      expect(row).toHaveAttribute("data-variant", "unconfirmed");
      expect(row).toHaveTextContent("Unconfirmed");
    }
    await user.click(screen.getByRole("radio", { name: "Expenses" }));
    expect(expenseRows()[0]).toHaveTextContent("Apr 30Brokerage");
  });

  it("confirms one row, then the rest with Confirm all as-is", async () => {
    const { backend, user } = renderPage();
    await copyTemplate(user);
    await waitFor(() => expect(expenseRows()).toHaveLength(2));

    await user.click(screen.getByRole("button", { name: /^Confirm expense Rent/ }));
    expect(backend.calls.at(-1)).toMatchObject({ method: "PATCH", body: { confirmed: true } });
    await waitFor(() => expect(expenseRows()[1]).not.toHaveAttribute("data-variant", "unconfirmed"));
    expect(within(expenseRows()[1]).queryByRole("button", { name: /^Confirm/ })).not.toBeInTheDocument();
    expect(await banner()).toHaveTextContent(/^2 items copied/);

    await user.click(within(await banner()).getByRole("button", { name: "Confirm all as-is" }));
    expect(posts(backend, /confirm-all$/)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Unconfirmed items" })).not.toBeInTheDocument());
    for (const row of expenseRows()) expect(row).not.toHaveAttribute("data-variant", "unconfirmed");
    await user.click(screen.getByRole("radio", { name: "Income" }));
    for (const row of incomeRows()) expect(row).not.toHaveAttribute("data-variant", "unconfirmed");
    expect(screen.getByText("Confirmed 2 items in April")).toBeInTheDocument();
  });

  it("undoes the copy, removing what is still unconfirmed", async () => {
    const { backend, user } = renderPage();
    await copyTemplate(user);

    await user.click(within(await banner()).getByRole("button", { name: "Undo copying Standard month" }));
    expect(posts(backend, /\/undo$/)).toEqual([{ method: "POST", path: "/v1/template-applies/a1/undo", body: undefined }]);
    expect(await offer()).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Unconfirmed items" })).not.toBeInTheDocument();
    expect(await screen.findByText("Undone · removed 3 copied items")).toBeInTheDocument();
  });

  it("starts blank without copying anything", async () => {
    const { backend, user } = renderPage();
    await user.click(within(await offer()).getByRole("button", { name: "Start blank" }));

    expect(screen.queryByRole("region", { name: /from your template/ })).not.toBeInTheDocument();
    expect(backend.calls).toEqual([]);
  });

  it("doesn't load last month for an empty template, so that month isn't cached early", async () => {
    const { backend } = renderPage((s) => (s.templates = [{ ...standardMonth(), income_items: [], expense_items: [] }]));
    const card = await offer();
    expect(await within(card).findByText(/has no items yet/)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Copy into April" })).toBeDisabled();
    const urls = backend.fetch.mock.calls.map(([req]) => (req as Request).url);
    expect(urls.filter((u) => u.includes(`month=${PREVIOUS}`))).toEqual([]);
  });

  it("points to the Templates screen when there is no template", async () => {
    renderPage((s) => (s.templates = []));
    const card = await offer();
    expect(await within(card).findByRole("link", { name: "Build a template month" })).toHaveAttribute("href", "/settings/templates");
    expect(within(card).queryByRole("button", { name: /^Copy into/ })).not.toBeInTheDocument();
  });
});

describe("applying to a month that has data", () => {
  /**
   * Puts two expenses and a paycheck in the month.
   * @param s - The fake API's state.
   */
  const withData = (s: State) => {
    s.expenses.push(expense("x1", `${MONTH}-03`, { id: "m3", name: "Grocer" }, 4500));
    s.expenses.push(expense("x2", `${MONTH}-04`, { id: "m3", name: "Grocer" }, 2500));
    s.income.push(income("x3", `${MONTH}-15`, 200000));
  };

  /**
   * Applies the standard template from the toolbar of a month with entries.
   * @param user - The user to act as.
   */
  async function openApply(user: ReturnType<typeof userEvent.setup>) {
    await screen.findAllByText("Grocer");
    await user.click(screen.getByRole("button", { name: "Apply template…" }));
    const dialog = await screen.findByRole("dialog", { name: "Apply a template to April" });
    await within(dialog).findByRole("radio", { name: /Standard month/, checked: true });
    await user.click(within(dialog).getByRole("button", { name: "Copy into April" }));
  }

  /**
   * Waits for the "already has entries" dialog.
   * @returns The element.
   */
  const choice = () => screen.findByRole("dialog", { name: "April already has entries" });
  /**
   * The ids of everything in the month.
   * @param state - The fake API's state.
   * @returns The ids, sorted.
   */
  const monthIds = (state: State) => [...state.expenses, ...state.income].filter((e) => e.date.startsWith(MONTH)).map((e) => e.id).sort();

  it("offers to add the missing items by default, then undoes them", async () => {
    const { backend, user } = renderPage(withData);
    await openApply(user);

    const dialog = await choice();
    expect(dialog).toHaveTextContent("April 2020 has 2 expenses and 1 income entry.");
    expect(within(dialog).getByRole("radio", { name: /^Add missing items/ })).toBeChecked();
    expect(screen.queryByRole("dialog", { name: "Apply a template to April" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add missing items" }));

    expect(posts(backend, /apply-template$/).map((c) => c.body)).toEqual([{ template_id: "t1", mode: "add_missing" }]);
    // The month's income already has the template's source.
    expect(await screen.findByText("Copied 2 items into April · 1 already there")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Undone · removed 2 copied items")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(monthIds(backend.state)).toEqual(["x1", "x2", "x3"]);
  });

  it("replaces the month, and Undo stays after Confirm all and asks before restoring", async () => {
    const { backend, user } = renderPage(withData);
    await openApply(user);

    const dialog = await choice();
    await user.click(within(dialog).getByRole("radio", { name: /^Replace the whole month/ }));
    expect(dialog).toHaveTextContent("Deletes all 2 expenses and 1 income entry, confirmed or not");
    await user.click(within(dialog).getByRole("button", { name: "Replace April" }));
    expect(posts(backend, /apply-template$/).map((c) => c.body)).toEqual([{ template_id: "t1", mode: "replace_month" }]);
    expect(await screen.findByText("Copied 3 items into April · deleted 3 entries")).toBeInTheDocument();
    expect(screen.queryAllByText("Grocer")).toHaveLength(0);

    await user.click(within(await banner()).getByRole("button", { name: "Confirm all as-is" }));
    const replaced = await screen.findByRole("region", { name: "Replaced month" });
    await user.click(within(replaced).getByRole("button", { name: "Undo copying Standard month" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Undo replacing April?" });
    expect(confirm).toHaveTextContent("including ones edited or confirmed since");
    expect(posts(backend, /\/undo$/)).toHaveLength(0);
    await user.click(within(confirm).getByRole("button", { name: "Undo and restore" }));

    expect(await screen.findByText("Undone · removed 3 copied items · restored 3 entries")).toBeInTheDocument();
    expect(monthIds(backend.state)).toEqual(["x1", "x2", "x3"]);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Replaced month" })).not.toBeInTheDocument());
  });

  it("keeps the month as it is when the choice is cancelled", async () => {
    const { backend, user } = renderPage(withData);
    await openApply(user);

    await user.click(within(await choice()).getByRole("button", { name: "Cancel" }));
    expect(posts(backend, /apply-template$/)).toHaveLength(0);
    expect(monthIds(backend.state)).toEqual(["x1", "x2", "x3"]);
  });
});

describe("save this month as a template", () => {
  it("saves the month under the chosen name", async () => {
    const { backend, user } = renderPage(undefined, PREVIOUS);
    await screen.findAllByText("Rent");
    await user.click(screen.getByRole("button", { name: "Save as template…" }));

    const dialog = await screen.findByRole("dialog", { name: "Save March as a template" });
    expect(dialog).toHaveTextContent("Refunds are left out.");
    const name = within(dialog).getByLabelText("Template name");
    expect(name).toHaveValue("March 2020");
    await user.clear(name);
    await user.type(name, "Spring month");
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));

    expect(posts(backend, /save-as-template$/)).toEqual([
      { method: "POST", path: `/v1/months/${PREVIOUS}/save-as-template`, body: { name: "Spring month" } },
    ]);
    expect(await screen.findByText("Saved March as the template “Spring month”")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a taken name next to the field", async () => {
    const { user } = renderPage(
      (s) => (s.saveError = { status: 409, body: { error: { code: "name_taken", message: "Name taken." } } }),
      PREVIOUS,
    );
    await screen.findAllByText("Rent");
    await user.click(screen.getByRole("button", { name: "Save as template…" }));
    const dialog = await screen.findByRole("dialog", { name: "Save March as a template" });
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));

    const field = within(dialog).getByLabelText("Template name");
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(within(dialog).getByText("You already have a template with this name.")).toBeInTheDocument();
  });

  it("is unavailable for an empty month", async () => {
    renderPage();
    await offer();
    expect(screen.getByRole("button", { name: "Save as template…" })).toBeDisabled();
  });
});
