import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { ApiProvider, createApiClient, type Schemas } from "../../../api";
import { renderSection } from "../../../test/renderSection";
import { CategoriesSettings } from "./CategoriesSection";

const YEAR = 2026;
const stamp = "2026-01-01T00:00:00Z";

/**
 * A category as the API returns it.
 * @param id - Its id; its sort order is ten times this.
 * @param name - Its name.
 * @param extra - Fields to change.
 * @returns The category.
 */
function category(id: string, name: string, extra: Partial<Schemas["Category"]> = {}): Schemas["Category"] {
  return {
    id,
    name,
    color: null,
    is_saving: false,
    is_protected: false,
    sort_order: Number(id) * 10,
    created_at: stamp,
    updated_at: stamp,
    ...extra,
  };
}

/**
 * An income source as the API returns it.
 * @param id - Its id; its sort order is ten times this.
 * @param name - Its name.
 * @param extra - Fields to change.
 * @returns The source.
 */
function source(id: string, name: string, extra: Partial<Schemas["IncomeSource"]> = {}): Schemas["IncomeSource"] {
  return {
    id,
    name,
    is_protected: false,
    has_entries: false,
    sort_order: Number(id) * 10,
    created_at: stamp,
    updated_at: stamp,
    ...extra,
  };
}

/**
 * An in-memory backend for the routes this screen uses, with the delete rules applied.
 * @returns Its state, the calls so far, `failRestore` (makes every later restore a 409 with that
 *   code and message) and the `fetch` to use.
 */
function fakeBackend() {
  const state = {
    categories: [
      category("1", "Saving", { is_saving: true }),
      category("2", "Food"),
      category("3", "Housing"),
      category("9", "Other", { is_protected: true }),
    ],
    categoryStats: new Map<string, Schemas["CategoryStats"]>([
      ["1", { category_id: "1", entry_count: 2, total_cents: 40000, year_total_cents: 40000 }],
      ["2", { category_id: "2", entry_count: 3, total_cents: 4500, year_total_cents: 3000 }],
      ["3", { category_id: "3", entry_count: 0, total_cents: 0, year_total_cents: 0 }],
      ["9", { category_id: "9", entry_count: 1, total_cents: 250, year_total_cents: 250 }],
    ]),
    sources: [source("1", "Job A", { has_entries: true }), source("2", "Side gig"), source("9", "Other", { is_protected: true })],
    sourceStats: new Map<string, Schemas["IncomeSourceStats"]>([
      ["1", { income_source_id: "1", entry_count: 2, year_gross_cents: 400000, year_gross_taxable_cents: 360000, year_net_cents: 270000 }],
      ["2", { income_source_id: "2", entry_count: 0, year_gross_cents: 0, year_gross_taxable_cents: 0, year_net_cents: 0 }],
      ["9", { income_source_id: "9", entry_count: 0, year_gross_cents: 0, year_gross_taxable_cents: 0, year_net_cents: 0 }],
    ]),
    nextId: 20,
  };
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const conflict = (code: string, message: string) => Response.json({ error: { code, message } }, { status: 409 });
  const deleted = new Map<string, Schemas["Category"]>();
  let restoreError: [string, string] | null = null;

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const text = req.method === "GET" || req.method === "DELETE" ? "" : await req.text();
    const body = text ? JSON.parse(text) : undefined;
    calls.push({ method: req.method, path, body });
    const id = path.split("/").pop()!;

    if (req.method === "GET" && path === "/v1/categories") return Response.json({ items: state.categories });
    if (req.method === "GET" && path === "/v1/categories/stats") {
      expect(url.searchParams.get("year")).toBe(String(YEAR));
      return Response.json({ items: state.categories.map((c) => state.categoryStats.get(c.id)) });
    }
    if (req.method === "GET" && path === "/v1/income-sources") return Response.json({ items: state.sources });
    if (req.method === "GET" && path === "/v1/income-sources/stats")
      return Response.json({ items: state.sources.map((s) => state.sourceStats.get(s.id)) });

    if (req.method === "DELETE" && path.startsWith("/v1/categories/")) {
      const cat = state.categories.find((c) => c.id === id)!;
      if (cat.is_protected) return conflict("protected_resource", "Other can't be deleted.");
      // The backend moves every expense to Other in the same transaction.
      const moved = state.categoryStats.get(id)!;
      const other = state.categoryStats.get("9")!;
      state.categoryStats.set("9", {
        category_id: "9",
        entry_count: other.entry_count + moved.entry_count,
        total_cents: other.total_cents + moved.total_cents,
        year_total_cents: other.year_total_cents + moved.year_total_cents,
      });
      state.categoryStats.delete(id);
      state.categories = state.categories.filter((c) => c.id !== id);
      deleted.set(id, cat);
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/restore")) {
      if (restoreError) return conflict(...restoreError);
      const cat = deleted.get(path.split("/")[3])!;
      state.categories = [...state.categories, cat];
      state.categoryStats.set(cat.id, { category_id: cat.id, entry_count: 3, total_cents: 4500, year_total_cents: 3000 });
      return Response.json(cat);
    }
    if (req.method === "PATCH" && path.startsWith("/v1/categories/")) {
      if (!("name" in (body as object))) {
        const { color } = body as { color: string | null };
        state.categories = state.categories.map((c) => (c.id === id ? { ...c, color } : c));
        return Response.json(state.categories.find((c) => c.id === id));
      }
      const name = (body as { name: string }).name;
      if (state.categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase()))
        return conflict("name_taken", "A category with this name already exists.");
      state.categories = state.categories.map((c) => (c.id === id ? { ...c, name } : c));
      return Response.json(state.categories.find((c) => c.id === id));
    }
    if (req.method === "POST" && path === "/v1/categories") {
      const created = category(String(state.nextId++), (body as { name: string }).name);
      state.categories.splice(state.categories.length - 1, 0, created);
      state.categoryStats.set(created.id, { category_id: created.id, entry_count: 0, total_cents: 0, year_total_cents: 0 });
      return Response.json(created, { status: 201 });
    }
    if (req.method === "PUT" && path === "/v1/categories/order") {
      const ids = (body as { ids: string[] }).ids;
      state.categories = ids.map((i) => state.categories.find((c) => c.id === i)!);
      return Response.json({ items: state.categories });
    }
    if (req.method === "DELETE" && path.startsWith("/v1/income-sources/")) {
      state.sources = state.sources.filter((s) => s.id !== id);
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: { code: "not_implemented", message: "no" } }, { status: 501 });
  }

  const failRestore = (code: string, message: string) => (restoreError = [code, message]);
  return { state, calls, failRestore, fetch: vi.fn((req: Request) => handle(req)) };
}

/**
 * Renders the categories and sources tables for the test year.
 * @returns The fake API and a user to act with.
 */
function renderPage() {
  const backend = fakeBackend();
  const client = createApiClient({
    baseUrl: "http://api.test",
    getToken: () => "tok",
    fetch: backend.fetch as unknown as typeof fetch,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <CategoriesSettings year={YEAR} />
    </ApiProvider>,
  );
  return { backend, user: userEvent.setup() };
}

/**
 * The expense categories table.
 * @returns The element.
 */
const categoriesTable = () => screen.getByRole("table", { name: "Expense categories" });
/**
 * The income sources table.
 * @returns The element.
 */
const sourcesTable = () => screen.getByRole("table", { name: "Income sources" });
/**
 * A table's row by the start of its name.
 * @param table - The table.
 * @param name - How the row's name starts.
 * @returns The row.
 */
const row = (table: HTMLElement, name: string) =>
  within(table).getByRole("rowheader", { name: new RegExp(`^${name}`) }).closest("tr")!;
/**
 * The text of a row's cells, without the name.
 * @param tr - The row.
 * @returns The texts, in column order.
 */
const cells = (tr: HTMLElement) => within(tr).getAllByRole("cell").map((c) => c.textContent);
/**
 * The names in a table, in order, with "All …" from the footer last.
 * @param table - The table.
 * @returns The texts, without badges.
 */
const rowNames = (table: HTMLElement) =>
  within(table)
    .getAllByRole("rowheader")
    .map((th) => th.firstChild?.firstChild?.textContent ?? th.textContent);

/** Waits until both tables show their totals. */
async function loaded() {
  await within(await screen.findByRole("table", { name: "Expense categories" })).findByText("$432.50");
  await within(sourcesTable()).findByText("$2,700.00", { selector: "tbody td" });
}

describe("Categories & sources", () => {
  it("lists categories with entries and spent year to date, Saving badged and Other locked", async () => {
    renderPage();
    await loaded();
    expect(screen.getByText(`Entries count all time; money columns are totals for ${YEAR}.`)).toBeInTheDocument();

    expect(cells(row(categoriesTable(), "Food"))).toEqual(["", "", "3", "$30.00", ""]);
    expect(within(row(categoriesTable(), "Saving")).getByText("Counted as savings")).toBeInTheDocument();

    const other = row(categoriesTable(), "Other");
    expect(within(other).getByText("Default")).toBeInTheDocument();
    const lock = within(other).getByRole("button", { name: "Other: Can’t rename or delete" });
    expect(lock).toHaveTextContent("Can’t rename or delete");
    expect(within(other).queryByRole("button", { name: /Rename|Delete/ })).not.toBeInTheDocument();
    expect(within(other).getByRole("button", { name: "Edit Other" })).toBeInTheDocument();
    for (const name of ["Reorder Other", "Colour for Other: automatic"]) {
      expect(within(other).getByRole("button", { name })).toBeInTheDocument();
    }
    lock.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "“Other” catches expenses from deleted categories, so it can’t be renamed or deleted. You can still recolor and reorder it.",
    );

    const food = row(categoriesTable(), "Food");
    for (const name of ["Reorder Food", "Edit Food", "Delete Food"]) {
      expect(within(food).getByRole("button", { name })).toBeInTheDocument();
    }
    const footer = within(categoriesTable()).getByRole("rowheader", { name: "All categories" }).closest("tr")!;
    expect(cells(footer)).toEqual(["", "", "6", "$432.50", ""]);
  });

  it("deleting a category confirms what moves, then shows it under Other", async () => {
    const { backend, user } = renderPage();
    await loaded();
    expect(cells(row(categoriesTable(), "Other"))).toEqual(["", "", "1", "$2.50", "Can’t rename or delete"]);

    await user.click(within(row(categoriesTable(), "Food")).getByRole("button", { name: "Delete Food" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “Food”?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Its 3 entries move to Other. Trends for Food stop.");
    expect(dialog).not.toHaveTextContent(/undo/i);

    await user.click(within(dialog).getByRole("button", { name: "Delete and move to Other" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(backend.calls).toContainEqual({ method: "DELETE", path: "/v1/categories/2", body: undefined });

    await waitFor(() => expect(within(categoriesTable()).queryByText("Food")).not.toBeInTheDocument());
    await waitFor(() => expect(cells(row(categoriesTable(), "Other"))).toEqual(["", "", "4", "$32.50", "Can’t rename or delete"]));
  });

  /**
   * Deletes the "Food" category through its confirm and waits for the toast.
   * @param user - The user to act as.
   */
  async function deleteFood(user: ReturnType<typeof userEvent.setup>) {
    await user.click(within(row(categoriesTable(), "Food")).getByRole("button", { name: "Delete Food" }));
    await user.click(await screen.findByRole("button", { name: "Delete and move to Other" }));
    expect(await screen.findByText("Category “Food” deleted")).toBeInTheDocument();
  }

  it("Undo restores a deleted category, even after leaving the screen", async () => {
    const backend = fakeBackend();
    /**
     * The section with a button that unmounts it, as leaving the screen does.
     * @returns The two.
     */
    function Screen() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button onClick={() => setOpen(!open)}>navigate</button>
          {open && <CategoriesSettings year={YEAR} />}
        </>
      );
    }
    const { user } = renderSection(<Screen />, (req) => backend.fetch(req));
    await loaded();
    await deleteFood(user);
    await user.click(screen.getByRole("button", { name: "navigate" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Category “Food” restored")).toBeInTheDocument();
    expect(backend.calls).toContainEqual({ method: "POST", path: "/v1/categories/2/restore", body: undefined });
    await user.click(screen.getByRole("button", { name: "navigate" }));
    await waitFor(() => expect(row(categoriesTable(), "Food")).toBeInTheDocument());
  });

  it.each([
    ["restore_expired", "This category can no longer be restored."],
    ["name_taken", "A category with this name already exists."],
  ])("says why Undo failed (%s)", async (code, message) => {
    const backend = fakeBackend();
    backend.failRestore(code, message);
    const { user } = renderSection(<CategoriesSettings year={YEAR} />, (req) => backend.fetch(req));
    await loaded();
    await deleteFood(user);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText(`Couldn’t restore “Food”. ${message}`)).toBeInTheDocument();
  });

  it("cancelling the delete dialog keeps the category", async () => {
    const { backend, user } = renderPage();
    await loaded();
    await user.click(within(row(categoriesTable(), "Housing")).getByRole("button", { name: "Delete Housing" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveAccessibleDescription("Its 0 entries move to Other. Trends for Housing stop.");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(backend.calls.some((c) => c.method === "DELETE")).toBe(false);
    expect(row(categoriesTable(), "Housing")).toBeInTheDocument();
  });

  it("edits a category in the dialog, and shows the server's error when the name is taken", async () => {
    const { user } = renderPage();
    await loaded();
    await user.click(screen.getByRole("button", { name: "Edit Food" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit category" });
    expect(within(dialog).getByText("3")).toBeInTheDocument();
    expect(within(dialog).getByText("$30.00")).toBeInTheDocument();
    const input = within(dialog).getByRole("textbox", { name: "Name" });

    await user.clear(input);
    await user.type(input, "housing{Enter}");
    expect(await within(dialog).findByText("A category with this name already exists.")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "Groceries{Enter}");
    await within(categoriesTable()).findByText("Groceries");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("Other's dialog explains the lock and allows colour only", async () => {
    const { user } = renderPage();
    await loaded();
    await user.click(screen.getByRole("button", { name: "Edit Other" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit category" });
    expect(within(dialog).getByRole("textbox", { name: "Name" })).toBeDisabled();
    expect(within(dialog).getByText(/can’t be renamed or deleted/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Colour for Other/ })).toBeInTheDocument();
  });

  it("Delete in the edit dialog opens the delete confirm", async () => {
    const { user } = renderPage();
    await loaded();
    await user.click(screen.getByRole("button", { name: "Edit Food" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit category" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alertdialog", { name: "Delete “Food”?" })).toBeInTheDocument();
  });

  it("reorders with the keyboard, Other included", async () => {
    const { backend, user } = renderPage();
    await loaded();
    screen.getByRole("button", { name: "Reorder Saving" }).focus();
    await user.keyboard("{ArrowDown}");

    await waitFor(() =>
      expect(backend.calls).toContainEqual({
        method: "PUT",
        path: "/v1/categories/order",
        body: { ids: ["2", "1", "3", "9"] },
      }),
    );
    await waitFor(() => expect(rowNames(categoriesTable())).toEqual(["Food", "Saving", "Housing", "Other", "All categories"]));
    expect(screen.getByRole("button", { name: "Reorder Saving" })).toHaveFocus();
    expect(within(screen.getByRole("region", { name: "Expense categories" })).getByRole("status")).toHaveTextContent(
      "Saving moved to position 2 of 4.",
    );

    // Other moves like any other category.
    screen.getByRole("button", { name: "Reorder Other" }).focus();
    await user.keyboard("{Home}");
    await waitFor(() =>
      expect(backend.calls).toContainEqual({
        method: "PUT",
        path: "/v1/categories/order",
        body: { ids: ["9", "2", "1", "3"] },
      }),
    );
    await waitFor(() => expect(rowNames(categoriesTable())).toEqual(["Other", "Food", "Saving", "Housing", "All categories"]));
    expect(screen.getByRole("button", { name: "Reorder Other" })).toHaveFocus();

    // The first row can't go higher.
    await user.keyboard("{ArrowUp}");
    expect(backend.calls.filter((c) => c.method === "PUT")).toHaveLength(2);
  });

  it("recolors a category, Other included, and clears a colour back to automatic", async () => {
    const { backend, user } = renderPage();
    await loaded();

    await user.click(screen.getByRole("button", { name: "Colour for Other: automatic" }));
    const palette = await screen.findByRole("group", { name: "Colour for Other" });
    expect(within(palette).getByRole("button", { name: "Automatic" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(palette).getByRole("button", { name: "Rose" }));
    await waitFor(() =>
      expect(backend.calls).toContainEqual({ method: "PATCH", path: "/v1/categories/9", body: { color: "#FB7185" } }),
    );
    expect(await screen.findByRole("button", { name: "Colour for Other: Rose" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Colour for Other" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Colour for Other: Rose" }));
    const again = await screen.findByRole("group", { name: "Colour for Other" });
    expect(within(again).getByRole("button", { name: "Rose" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(again).getByRole("button", { name: "Automatic" }));
    await waitFor(() =>
      expect(backend.calls).toContainEqual({ method: "PATCH", path: "/v1/categories/9", body: { color: null } }),
    );
    expect(await screen.findByRole("button", { name: "Colour for Other: automatic" })).toBeInTheDocument();
  });

  it("picking the current colour saves nothing", async () => {
    const { backend, user } = renderPage();
    await loaded();
    await user.click(screen.getByRole("button", { name: "Colour for Food: automatic" }));
    await user.click(within(await screen.findByRole("group", { name: "Colour for Food" })).getByRole("button", { name: "Automatic" }));
    await waitFor(() => expect(screen.queryByRole("group")).not.toBeInTheDocument());
    expect(backend.calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("Saving keeps its own colour and has no palette", async () => {
    const { user } = renderPage();
    await loaded();
    const swatch = within(row(categoriesTable(), "Saving")).getByRole("button", { name: "Colour for Saving: Saving’s own colour" });
    expect(swatch).toHaveAttribute("aria-disabled", "true");
    await user.click(swatch);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    swatch.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Savings always use their own colour in charts.");
  });

  it("adds a category from the field under the table", async () => {
    const { backend, user } = renderPage();
    await loaded();
    await user.type(screen.getByRole("textbox", { name: "New category name" }), "  Pets  ");
    await user.click(screen.getByRole("button", { name: "Add category" }));
    await within(categoriesTable()).findByText("Pets");
    expect(backend.calls).toContainEqual({
      method: "POST",
      path: "/v1/categories",
      body: { name: "Pets", is_saving: false },
    });
    expect(screen.getByRole("textbox", { name: "New category name" })).toHaveValue("");
  });

  it("lists income sources with year totals and a calculated tax rate", async () => {
    renderPage();
    await loaded();
    expect(cells(row(sourcesTable(), "Job A"))).toEqual(["", "2", "$4,000.00", "$2,700.00", "25.0%", ""]);
    expect(cells(row(sourcesTable(), "Side gig"))).toEqual(["", "0", "$0.00", "$0.00", "—", ""]);
    const other = row(sourcesTable(), "Other");
    expect(within(other).getByRole("button", { name: "Other: Can’t rename or delete" })).toHaveTextContent("Can’t rename or delete");
    expect(within(other).queryByRole("button", { name: /Rename|Delete|Reorder/ })).not.toBeInTheDocument();
  });

  it("a source with entries can be renamed but its delete is disabled with the reason", async () => {
    const { user } = renderPage();
    await loaded();
    const job = row(sourcesTable(), "Job A");
    expect(within(job).getByRole("button", { name: "Rename Job A" })).toBeInTheDocument();
    const del = within(job).getByRole("button", { name: "Delete Job A" });
    expect(del).toHaveAttribute("aria-disabled", "true");
    await user.click(del);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    del.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Job A has 2 income entries, so it can’t be deleted. Rename it instead.",
    );
  });

  it("deletes a source with no entries after confirming", async () => {
    const { backend, user } = renderPage();
    await loaded();
    await user.click(screen.getByRole("button", { name: "Delete Side gig" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “Side gig”?" });
    expect(dialog).toHaveAccessibleDescription("It has no income entries.");
    await user.click(within(dialog).getByRole("button", { name: "Delete and move to Other" }));
    await waitFor(() => expect(within(sourcesTable()).queryByText("Side gig")).not.toBeInTheDocument());
    expect(backend.calls).toContainEqual({ method: "DELETE", path: "/v1/income-sources/2", body: undefined });
  });
});
