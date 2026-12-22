/** #292 · Global search: find, edit one, bulk edit with a preview, bulk delete, undo, and axe at both widths. */
import { expect, test } from "../support/fixtures";
import { expectAccessible } from "../support/a11y";
import { monthOf, shiftMonth, todayIn } from "../support/dates";

/**
 * This month on this machine.
 * @returns `YYYY-MM`.
 */
const thisMonth = () => monthOf(todayIn(undefined));

test("search, edit one entry, bulk edit with a preview and undo it", async ({ signedIn: page, api }, testInfo) => {
  const lastMonth = shiftMonth(thisMonth(), -1);
  await api.createExpense({ date: `${thisMonth()}-05`, amount_cents: 1200, category: "Food", merchant: "Corner Coffee" });
  await api.createExpense({ date: `${lastMonth}-05`, amount_cents: 1300, category: "Food", merchant: "Corner Coffee" });
  const source = await api.createSource("Search Job");
  await api.createIncome({ date: `${thisMonth()}-01`, source, gross: 500000, taxable: 450000, net: 400000 });

  await page.keyboard.press("/");
  await expect(page.getByRole("heading", { level: 1, name: "Search" })).toBeVisible();
  const box = page.getByRole("searchbox", { name: "Search entries" });
  await expect(box).toBeFocused();
  await box.fill("Search Job");
  await expect(page.getByText("Gross $5,000.00 · Taxable $4,500.00")).toBeVisible();

  await box.fill("Corner");
  await expect(page.getByText(/^2 results/)).toBeVisible();
  await expectAccessible(page, testInfo, "search results");

  // One row: the month view's editor.
  await page.getByRole("button", { name: /^Edit expense Corner Coffee/ }).first().click();
  const one = page.getByRole("dialog", { name: "Edit expense" });
  await one.getByRole("textbox", { name: /Note/ }).fill("team trip");
  await one.getByRole("button", { name: "Save changes" }).click();
  await expect(one).toBeHidden();
  await expect(page.getByRole("cell", { name: "team trip" })).toBeVisible();

  // Both rows: the dates span two months, so Date starts as Day of month.
  await page.getByRole("checkbox", { name: "Select all results on this page" }).check();
  await page.getByRole("button", { name: "Set date or day" }).click();
  const bulk = page.getByRole("dialog", { name: "Edit 2 entries" });
  await expect(bulk.getByRole("spinbutton", { name: "Day of month" })).toBeVisible();
  await bulk.getByRole("combobox", { name: "Merchant" }).fill("Corner Cofee");
  await expect(bulk.getByRole("button", { name: "Corner Coffee" })).toBeVisible();
  await page.keyboard.press("Tab");
  await bulk.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Housing" }).click();
  await bulk.getByRole("button", { name: "Corner Coffee" }).click();
  await expectAccessible(page, testInfo, "search bulk edit");
  await bulk.getByRole("button", { name: "Preview changes" }).click();
  const preview = page.getByRole("dialog", { name: "Preview changes" });
  await expect(preview.getByRole("list", { name: "Changed entries" })).toContainText("Housing");
  await expectAccessible(page, testInfo, "search preview");
  await preview.getByRole("button", { name: "Apply to 2 entries" }).click();
  await expect(page.getByRole("cell", { name: "Housing" })).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("cell", { name: "Food" })).toHaveCount(2);

  await page.getByRole("checkbox", { name: "Select all results on this page" }).check();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("alertdialog", { name: "Delete 2 entries?" });
  await expect(confirm).toContainText("2 expenses: $25.00");
  await expectAccessible(page, testInfo, "search bulk delete");
  await confirm.getByRole("button", { name: "Delete 2 entries" }).click();
  await expect(page.getByText("No entries match this search.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("cell", { name: "Food" })).toHaveCount(2);

  // The undo toast covers result rows at phone width, which fails axe's target-size rule.
  // Hovering a toast pauses its timer.
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("list", { name: "Results" })).toBeVisible();
  await expectAccessible(page, testInfo, "search phone");
});
