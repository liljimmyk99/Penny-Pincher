/** Settings (#247, issues #254–#258), on the real stack. */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { monthOf, todayIn } from "../support/dates";
import { Api } from "../support/stack";
import { asFile, overlapping, workbook } from "../support/workbooks";

/**
 * Today on this machine.
 * @returns `YYYY-MM-DD`.
 */
const today = () => todayIn(undefined);

test("opens from the account menu, and the old addresses redirect", async ({ signedIn: page }) => {
  await page.getByRole("button", { name: /Member$/ }).click();
  await page.getByRole("menuitem", { name: /Settings/ }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole("navigation", { name: "Settings sections" })).toBeVisible();

  await page.goto("/export");
  await expect(page).toHaveURL(/\/settings\/data$/);
  await page.goto("/categories");
  await expect(page).toHaveURL(/\/settings\/categories$/);
});

test("signing out all other sessions ends them", async ({ signedIn: page, api }) => {
  // The `api` fixture signed in separately, so it is another session.
  await page.goto("/settings/account");
  const sessions = page.getByRole("table", { name: "Active sessions" });
  await expect(sessions.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Sign out all other sessions" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: /Sign out/ }).click();
  await expect(sessions.locator("tbody tr")).toHaveCount(1);
  expect((await api.raw("GET", "/v1/me")).status()).toBe(401);
});

test("signing out one session ends only that one", async ({ signedIn: page, api, account }) => {
  // Signed in last, so it is the first "Session" row (API sign-ins send no client; the list is newest first).
  const extra = await Api.as(account);
  try {
    await page.goto("/settings/account");
    const sessions = page.getByRole("table", { name: "Active sessions" });
    await expect(sessions.locator("tbody tr")).toHaveCount(3);
    await sessions.getByRole("button", { name: /^Sign out Session,/ }).first().click();
    await expect(page.getByText("Session signed out")).toBeVisible();
    await expect(sessions.locator("tbody tr")).toHaveCount(2);

    expect((await extra.raw("GET", "/v1/me")).status()).toBe(401);
    expect((await api.raw("GET", "/v1/me")).status()).toBe(200);
    await page.reload();
    await expect(sessions.locator("tbody tr")).toHaveCount(2);
  } finally {
    await extra.dispose();
  }
});

test("merging merchants changes their entries", async ({ signedIn: page, api }) => {
  const date = today();
  await api.createExpense({ date, amount_cents: 500, category: "Food", merchant: "Corner Store" });
  await api.createExpense({ date, amount_cents: 700, category: "Food", merchant: "Corner Store" });
  await api.createExpense({ date, amount_cents: 300, category: "Food", merchant: "Corner Store #2" });

  await page.goto("/settings/merchants");
  const list = page.getByRole("list", { name: "Merchants" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await list.getByRole("checkbox", { name: "Corner Store", exact: true }).check();
  await list.getByRole("checkbox", { name: "Corner Store #2" }).check();
  await page.getByRole("button", { name: "Merge 2" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Merge 2 merchants" });
  await expect(dialog.getByRole("status")).toHaveText("1 entry will change to “Corner Store”.");
  await dialog.getByRole("button", { name: "Merge" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("3 entries");

  const merchants = await api.merchants();
  expect(merchants.map((m) => m.name)).toEqual(["Corner Store"]);
  const expenses = await api.expenses(monthOf(date));
  expect(new Set(expenses.map((e) => e.merchant.id))).toEqual(new Set([merchants[0].id]));

  // Undo still works from another screen, and brings the merged spelling back (#351).
  await page.getByRole("link", { name: "Summary" }).first().click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Merge undone. 1 entry moved back.")).toBeVisible();
  expect((await api.merchants()).map((m) => m.name).sort()).toEqual(["Corner Store", "Corner Store #2"]);
});

test("a merchant's transactions can be edited and moved from its edit dialog", async ({ signedIn: page, api }) => {
  const date = today();
  await api.createExpense({ date, amount_cents: 500, category: "Food", merchant: "Bakery" });
  for (const amount_cents of [700, 300]) await api.createExpense({ date, amount_cents, category: "Food", merchant: "Cafe" });

  await page.goto("/settings/merchants");
  const rows = page.getByRole("list", { name: "Merchants" }).getByRole("listitem");
  await expect(rows.first()).toContainText("Bakery");
  await page.getByRole("combobox", { name: "Sort" }).click();
  await page.getByRole("option", { name: "Entries: largest first" }).click();
  await expect(rows.first()).toContainText("Cafe");

  await page.getByRole("button", { name: "Edit Cafe" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit “Cafe”" });
  // One row: only its note changes.
  await dialog.getByRole("button", { name: /^Edit expense Cafe/ }).first().click();
  await page.getByRole("dialog", { name: "Edit 1 entry" }).getByRole("textbox", { name: /^Note/ }).fill("fixed");
  await page.getByRole("button", { name: "Preview changes" }).click();
  await page.getByRole("button", { name: "Apply to 1 entry" }).click();
  await expect(dialog.getByText("Updated 1 entry.")).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "fixed" })).toHaveCount(1);

  // Both: moved to the other merchant, then undone.
  await dialog.getByRole("checkbox", { name: "Select all results on this page" }).check();
  await dialog.getByRole("button", { name: "Edit merchant" }).click();
  await page.getByRole("dialog", { name: "Edit 2 entries" }).getByRole("combobox", { name: "Merchant" }).fill("Bakery");
  await page.getByRole("button", { name: "Preview changes" }).click();
  await page.getByRole("button", { name: "Apply to 2 entries" }).click();
  await expect(dialog.getByText("No transactions use this merchant.")).toBeVisible();
  expect((await api.expenses(monthOf(date))).every((e) => e.merchant.name === "Bakery")).toBe(true);
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect(dialog.getByRole("button", { name: /^Edit expense Cafe/ })).toHaveCount(2);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(rows.first()).toContainText("2 entries");
});

test("similar merchant names can be dismissed or merged", async ({ signedIn: page, api }) => {
  const date = today();
  for (const merchant of ["Corner Store", "Corner Stor", "Bakery", "Bakery."]) {
    await api.createExpense({ date, amount_cents: 500, category: "Food", merchant });
  }

  await page.goto("/settings/merchants");
  const pairs = page.getByRole("list", { name: "Similar names" });
  await expect(pairs.getByRole("listitem")).toHaveCount(2);
  await pairs.getByRole("button", { name: /^Dismiss .*Bakery/ }).click();
  await expect(pairs.getByRole("listitem")).toHaveCount(1);

  await pairs.getByRole("button", { name: /^Merge / }).click();
  const dialog = page.getByRole("alertdialog", { name: "Merge 2 merchants" });
  await dialog.getByRole("button", { name: "Merge" }).click();
  await expect(pairs).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("list", { name: "Merchants" }).getByRole("listitem")).toHaveCount(3);
  await expect(pairs).toHaveCount(0);
});

test("deleting an unused merchant removes it; one in use can't be deleted", async ({ signedIn: page, api }) => {
  const date = today();
  const gone = await api.createExpense({ date, amount_cents: 400, category: "Food", merchant: "Pop-up Stall" });
  await api.raw("DELETE", `/v1/expenses/${gone.id}`);
  await api.createExpense({ date, amount_cents: 900, category: "Food", merchant: "Corner Store" });

  await page.goto("/settings/merchants");
  const list = page.getByRole("list", { name: "Merchants" });
  await expect(list.getByRole("listitem")).toHaveCount(2);

  const inUse = list.getByRole("button", { name: "Delete Corner Store" });
  await expect(inUse).toHaveAttribute("aria-disabled", "true");
  await expect(inUse).toHaveAccessibleDescription(/^Used by 1 entry, so it can't be deleted\. Merge it/);

  await list.getByRole("button", { name: "Delete Pop-up Stall" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Delete “Pop-up Stall”?" });
  await dialog.getByRole("button", { name: "Delete merchant" }).click();
  await expect(page.getByText("Deleted “Pop-up Stall”")).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  expect((await api.merchants()).map((m) => m.name)).toEqual(["Corner Store"]);
});

test("Undo after deleting a template brings it back", async ({ signedIn: page, api }) => {
  await api.raw("POST", "/v1/templates", { name: "Spare month" });
  await page.goto("/settings/templates");
  const table = page.getByRole("table", { name: "Month templates" });
  await expect(table.getByRole("rowheader", { name: /Spare month/ })).toBeVisible();

  await page.getByRole("button", { name: "Delete Spare month" }).click();
  await expect(table.getByRole("rowheader", { name: /Spare month/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Template “Spare month” restored")).toBeVisible();
  await expect(table.getByRole("rowheader", { name: /Spare month/ })).toBeVisible();
});

test("delete all data needs DELETE typed and keeps categories", async ({ signedIn: page, api }) => {
  const date = today();
  await api.createExpense({ date, amount_cents: 1200, category: "Food", merchant: "Shop" });

  await page.goto("/settings/data");
  await page.getByRole("button", { name: "Delete all data" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Delete all data?" });
  const confirm = dialog.getByRole("button", { name: "Delete everything" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Type DELETE to confirm" }).fill("DELETE");
  await confirm.click();
  await expect(page.getByText(/^Deleted 1 expense/)).toBeVisible();

  expect(await api.expenses(monthOf(date))).toHaveLength(0);
  expect(await api.merchants()).toHaveLength(0);
  expect((await api.categories()).length).toBe(8);
});

test("a preference changes how amounts show", async ({ signedIn: page, api }) => {
  await api.createExpense({ date: today(), amount_cents: 123456, category: "Food", merchant: "Shop" });
  await page.goto("/settings/preferences");
  await page.getByRole("combobox", { name: "Currency symbol" }).click();
  await page.getByRole("option", { name: "€ Euro" }).click();
  await page.getByRole("combobox", { name: "Number format" }).click();
  await page.getByRole("option", { name: "1.234,56" }).click();
  await expect(page.getByTestId("format-preview")).toContainText("€1.234,56");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved")).toBeVisible();

  await page.goto("/summary");
  await expect(page.getByRole("group", { name: /totals$/ })).toContainText("€1.234,56");
});

test("undoing an import from the Import page removes only its entries", async ({ signedIn: page, api }) => {
  const source = (await api.createSource("Salary")).name;
  const month = "2024-05";
  const hand = await api.createExpense({ date: `${month}-09`, amount_cents: 777, category: "Food", merchant: "Hand Market" });
  const f = overlapping(month, source);
  await api.importFile(asFile("past-years.xlsx", await workbook(f.expenses, f.income)));
  expect(await api.expenses(month)).toHaveLength(1 + f.expenseCount);

  await page.goto("/import");
  const history = page.getByRole("table", { name: "Recent imports" });
  await history.getByRole("button", { name: "Undo import past-years.xlsx" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Undo this import?" });
  await expect(dialog).toContainText(`removes all ${f.expenseCount + f.incomeCount} entries`);
  await dialog.getByRole("button", { name: "Undo import" }).click();
  await expect(history.getByRole("row", { name: /past-years\.xlsx/ }).getByText("Undone")).toBeVisible();

  expect((await api.expenses(month)).map((e) => e.id)).toEqual([hand.id]);
  expect(await api.income(month)).toHaveLength(0);
});

/**
 * The four lists (sessions, categories, merchants, import history): a skeleton while
 * loading, then the empty state; an error with Try again when the request fails.
 * The user is fresh and signed in once, so every list is empty except categories,
 * which are seeded and never empty (its loaded state is the eight defaults).
 */
const LISTS: {
  name: string;
  path: string;
  request: RegExp;
  loading: (page: Page) => Locator;
  error: RegExp;
  loaded: (page: Page) => Locator;
}[] = [
  {
    name: "sessions",
    path: "/settings/account",
    request: /\/v1\/sessions$/,
    loading: (page) => page.getByRole("region", { name: "Loading sessions" }),
    error: /Couldn.t load sessions/,
    loaded: (page) => page.getByText("No other sessions. Only this device is signed in."),
  },
  {
    name: "categories",
    path: "/settings/categories",
    request: /\/v1\/categories$/,
    loading: (page) => page.getByText("Loading categories…"),
    error: /Couldn.t load categories/,
    loaded: (page) => page.getByRole("table", { name: "Expense categories" }).locator("tbody tr").nth(7),
  },
  {
    name: "merchants",
    path: "/settings/merchants",
    request: /\/v1\/merchants\?/,
    loading: (page) => page.getByRole("region", { name: "Loading merchants" }),
    error: /Couldn.t load merchants/,
    loaded: (page) => page.getByText("No merchants yet"),
  },
  {
    name: "import history",
    path: "/import",
    // Not `?status=running`, which the import banner asks for on every screen.
    request: /\/v1\/imports$/,
    loading: (page) => page.getByRole("region", { name: "Loading import history" }),
    error: /Couldn.t load import history/,
    loaded: (page) => page.getByText("No imports yet"),
  },
];

test.describe("loading, empty and error states", () => {
  for (const list of LISTS) {
    test(`${list.name}: loading, then empty; an error, then Try again`, async ({ signedIn: page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(list.request, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(list.path);
      await expect(list.loading(page)).toBeVisible();
      release();
      await expect(list.loaded(page)).toBeVisible();
      await expect(list.loading(page)).toHaveCount(0);
      await page.unroute(list.request);

      await page.route(list.request, (route) =>
        route.fulfill({ status: 500, json: { error: { code: "internal", message: "Something went wrong." } } }),
      );
      await page.reload();
      // 5xx is retried twice (web/src/api/queryClient.ts) before the error shows.
      const alert = page.getByRole("alert").filter({ hasText: list.error });
      await expect(alert).toBeVisible({ timeout: 20_000 });
      await expect(list.loaded(page)).toHaveCount(0);
      await page.unroute(list.request);
      await alert.getByRole("button", { name: "Try again" }).click();
      await expect(list.loaded(page)).toBeVisible();
      await expect(alert).toHaveCount(0);
    });
  }
});
