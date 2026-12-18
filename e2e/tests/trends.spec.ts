/** #403 · Custom trends: a narrowing category, a time range, last purchase, and a split by category; then edit and delete. */
import { expect, test } from "../support/fixtures";
import { formatMonth, monthOf, shiftMonth, todayIn } from "../support/dates";
import { pickOption } from "../support/select";

const MERCHANT = "Corner Fuel Mart";

test("a narrowed trend since a date, then a trend split by category", async ({ signedIn: page, api }) => {
  const today = todayIn(undefined);
  const month = monthOf(today);
  const since = shiftMonth(month, -4);
  await api.createExpense({ date: today, amount_cents: 4000, category: "Transportation", merchant: MERCHANT });
  await api.createExpense({ date: today, amount_cents: 650, category: "Food", merchant: MERCHANT });
  // Before the "since" month, so only the 12-month trend counts it.
  await api.createExpense({ date: `${shiftMonth(month, -8)}-10`, amount_cents: 2500, category: "Transportation", merchant: MERCHANT });

  await page.goto("/trends");
  await expect(page.getByRole("heading", { level: 1, name: "Trends" })).toBeVisible();

  // 1. Merchant, narrowed to Transportation, since the first of a month four months back.
  await page.getByRole("button", { name: "New trend" }).click();
  let dialog = page.getByRole("dialog", { name: "New trend" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Fuel");
  await dialog.getByRole("combobox", { name: "Merchant" }).fill(MERCHANT);
  await page.keyboard.press("Tab");
  await pickOption(page, dialog.getByRole("combobox", { name: "Category" }), "Transportation");
  await expect(dialog.getByRole("switch", { name: "Split by category" })).toBeDisabled();
  await pickOption(page, dialog.getByRole("combobox", { name: "Time range" }), "Since a date");
  await dialog.getByLabel("Since", { exact: true }).fill(`${since}-01`);
  await dialog.getByRole("button", { name: "Save trend" }).click();
  await expect(dialog).toBeHidden();

  const definition = page.getByRole("list", { name: "Definition" });
  await expect(definition).toContainText(`Merchant: ${MERCHANT} · Transportation`);
  await expect(definition).toContainText(`Since ${formatMonth(since)}`);
  await expect(definition).toContainText("Last purchase today");
  const bars = page.getByRole("list", { name: "Fuel, amount per month" }).getByRole("button");
  await expect(bars).toHaveCount(5);
  await expect(bars.first()).toHaveAccessibleName(`${formatMonth(since)}: $0.00. Show entries`);
  await expect(bars.last()).toHaveAccessibleName(`${formatMonth(month)}: $40.00. Show entries`);
  await expect(page.locator("[data-slot=stat-tile]").filter({ hasText: "Peak month" })).toContainText("$40.00");

  // 2. Same merchant, any category, split by category, over the default 12 months.
  await page.getByRole("button", { name: "New trend" }).click();
  dialog = page.getByRole("dialog", { name: "New trend" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Fuel by category");
  await dialog.getByRole("combobox", { name: "Merchant" }).fill(MERCHANT);
  await page.keyboard.press("Tab");
  await dialog.getByRole("switch", { name: "Split by category" }).click();
  await expect(dialog.getByRole("combobox", { name: "Category" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Save trend" }).click();
  await expect(dialog).toBeHidden();

  await expect(definition).toContainText("Split by category");
  await expect(definition).toContainText("Last 12 months");
  const rows = page.getByRole("list", { name: "Fuel by category per category, per month" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Transportation");
  await expect(rows.nth(0)).toContainText("$65.00");
  await expect(rows.nth(1)).toContainText("Food");
  await expect(rows.nth(1)).toContainText("$6.50");

  // 3. Edit the split trend: rename it and stop splitting.
  await page.getByRole("button", { name: "Trend actions" }).click();
  await page.getByRole("menuitem", { name: "Edit trend" }).click();
  dialog = page.getByRole("dialog", { name: "Edit trend" });
  await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Fuel by category");
  await dialog.getByRole("textbox", { name: "Name" }).fill("All fuel");
  await dialog.getByRole("switch", { name: "Split by category" }).click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "All fuel" })).toBeVisible();
  await expect(definition).not.toContainText("Split by category");
  await expect(page.getByRole("list", { name: "All fuel, amount per month" }).getByRole("button").last()).toHaveAccessibleName(
    `${formatMonth(month)}: $46.50. Show entries`,
  );

  // 4. Delete it after confirming; the other trend stays, and so do the expenses.
  await page.getByRole("button", { name: "Trend actions" }).click();
  await page.getByRole("menuitem", { name: "Delete trend" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Delete “All fuel”?" });
  await confirm.getByRole("button", { name: "Delete trend" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("button", { name: /^All fuel/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fuel", exact: true })).toBeVisible();
});
