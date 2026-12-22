/** Issue 419 · Keyboard shortcuts: a single key opens a dialog, "g t" navigates, and the switch turns them off. */
import { expect, test } from "../support/fixtures";

test("shortcuts open the Add dialog, change page and can be turned off", async ({ signedIn: page }) => {
  // The fixture signs in on Transactions.
  await page.keyboard.press("g");
  await page.keyboard.press("s");
  await expect(page.getByRole("heading", { level: 1, name: "Summary" })).toBeVisible();
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog", { name: "Add entry" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.keyboard.press("g");
  await page.keyboard.press("t");
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();

  await page.keyboard.press("g");
  await page.keyboard.press(",");
  await page.getByRole("link", { name: "Keyboard shortcuts" }).click();
  await page.getByRole("switch", { name: "Keyboard shortcuts" }).click();
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
