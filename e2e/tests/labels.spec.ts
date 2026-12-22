/** Spending labels: mark an expense, see it on Summary, and follow the card back to it. */
import { expect, test } from "../support/fixtures";
import { expectAccessible } from "../support/a11y";
import { monthOf, todayIn } from "../support/dates";

test("label an expense and see it on Summary", async ({ signedIn: page, api }, testInfo) => {
  const month = monthOf(todayIn(undefined));
  await api.createExpense({ date: `${month}-05`, amount_cents: 1200, category: "Food", merchant: "Corner Coffee" });
  await api.createExpense({ date: `${month}-06`, amount_cents: 3600, category: "Housing", merchant: "Corner Store" });

  await page.goto("/transactions");
  await page.getByRole("button", { name: /^Labels for expense Corner Coffee/ }).click();
  await page.getByRole("menuitemcheckbox", { name: "Unnecessary" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row", { name: /Corner Coffee.*Unnecessary/ })).toBeVisible();

  await page.goto("/summary");
  const card = page.getByRole("region", { name: "Labelled spending" });
  await expect(card.getByText("25% of spending")).toBeVisible();
  await expectAccessible(page, testInfo, "summary with labelled spending");
  await card.getByRole("link", { name: "View these transactions" }).click();
  await expect(page.getByRole("button", { name: /^Edit expense Corner Coffee/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit expense Corner Store/ })).toHaveCount(0);
});
