/** Settings (#247, issues #254–#258), on the real stack. */
import { expect, test } from "../support/fixtures";
import { monthOf, todayIn } from "../support/dates";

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
