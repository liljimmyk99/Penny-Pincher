/**
 * #179 · Accessibility after the shadcn/ui migration: axe (WCAG A/AA) on every screen and
 * every kind of overlay in the dark theme (the app is dark only, #247), keyboard-only use with a visible focus ring,
 * 44px touch targets, reflow at 200% zoom and phone width, and reduced motion.
 */
import type { Locator, Page, TestInfo } from "@playwright/test";
import { expect, signIn, submitSignIn, test } from "../support/fixtures";
import { expectAccessible, expectDark, type AxeOptions } from "../support/a11y";
import { todayIn } from "../support/dates";
import { Api, createAccount, type TestAccount } from "../support/stack";
import { asFile, oneOfEachIssue, overlapping, workbook } from "../support/workbooks";

/**
 * Today on this machine.
 * @returns `YYYY-MM-DD`.
 */
const today = () => todayIn(undefined);

/** Every screen, with a heading that shows once it has loaded. */
const SCREENS = [
  ["/summary", "Summary"],
  ["/add", "Add entries"],
  ["/transactions", "Transactions"],
  ["/yearly", "Yearly"],
  ["/trends", "Trends"],
  ["/search?q=access", "Search"],
  ["/settings/account", "Active sessions"],
  ["/settings/preferences", "Defaults"],
  ["/settings/templates", "Month templates"],
  ["/settings/categories", "Expense categories"],
  ["/import", "Import"],
  ["/settings/data", "Danger zone"],
  ["/settings", "Settings"],
  ["/settings/admin", "Accounts"],
  ["/settings/backups", "Backups"],
  ["/nowhere", "Page not found"],
] as const;

/** Every Settings section's id (web/src/pages/settings/sections.ts). */
const SETTINGS_SECTIONS = ["account", "preferences", "shortcuts", "categories", "merchants", "templates", "data", "server"] as const;

/**
 * An admin (so the admin panel is reachable) with an expense, a refund, Saving and income.
 * @param label - The start of the username.
 * @returns The account and its API.
 */
async function seededAdmin(label: string): Promise<{ account: TestAccount; api: Api }> {
  const account = createAccount(label, { role: "admin" });
  const api = await Api.as(account);
  const food = await api.createExpense({ date: today(), amount_cents: 2500, category: "Food", merchant: "Access Grocer" });
  await api.createExpense({ date: today(), amount_cents: -500, category: "Food", merchant: "Access Grocer", refunded_expense_id: food.id });
  await api.createExpense({ date: today(), amount_cents: 4000, category: "Saving", merchant: "Savings Account" });
  const source = await api.createSource("Access Job");
  await api.createIncome({ date: today(), source, gross: 300000, taxable: 280000, net: 220000 });
  return { account, api };
}

/**
 * Esc closes the open dialog or menu; wait until it is gone, exit animation and all.
 * @param page - The page.
 */
async function closeOverlay(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]")).toHaveCount(0);
}

/**
 * Signs in on `path` and waits for its heading.
 * @param page - The page.
 * @param account - Who signs in.
 * @param path - The address to open.
 * @param heading - The screen's title.
 */
async function signInTo(page: Page, account: TestAccount, path: string, heading: string) {
  await signIn(page, account, path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

/**
 * Opens a screen and waits until it has loaded.
 * @param page - The page, already signed in.
 * @param path - The address to open.
 * @param heading - A heading on the screen.
 */
async function openScreen(page: Page, path: string, heading: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: heading, exact: true }).first(), path).toBeVisible();
  await page.waitForLoadState("networkidle");
}

// The app is dark only (#247): a light system preference must not change that.
{
  const colorScheme = "light" as const;
  test.describe("axe in the dark theme", () => {
    test.use({ colorScheme });

    /**
     * The page is dark and passes axe.
     * @param page - The page.
     * @param testInfo - The running test, which gets the screenshot.
     * @param label - What is checked.
     * @param options - Where to look and which rules to skip.
     */
    const check = async (page: Page, testInfo: TestInfo, label: string, options?: AxeOptions) => {
      await expectDark(page);
      await expectAccessible(page, testInfo, `dark ${label}`, options);
    };

    test(`every screen passes axe in the dark theme`, async ({ page }, testInfo) => {
      const { account, api } = await seededAdmin("axe-dark");
      try {
        await page.goto("/summary");
        await submitSignIn(page, account.username, "not-the-password");
        await expect(page.getByRole("alert")).toContainText("Wrong username or password");
        await check(page, testInfo, "sign-in with its error");

        await signInTo(page, account, "/summary", "Summary");
        for (const [path, heading] of SCREENS) {
          await openScreen(page, path, heading);
          await check(page, testInfo, path);
        }

        // The other half of each switch: the donut, Trends by category, the admin Users tab.
        await openScreen(page, "/summary", "Summary");
        await page.getByRole("radio", { name: "Donut", exact: true }).click();
        await check(page, testInfo, "/summary donut");
        await openScreen(page, "/trends", "Trends");
        await page.getByRole("tab", { name: "By category" }).click();
        await check(page, testInfo, "/trends by category");
        await openScreen(page, "/settings/admin", "Accounts");
        await expect(page.getByRole("table", { name: "Accounts, oldest first" })).toBeVisible();
        await check(page, testInfo, "/settings/admin accounts");
      } finally {
        await api.dispose();
      }
    });

    test(`dialogs, menus, the combobox and toasts pass axe in the dark theme`, async ({ page }, testInfo) => {
      const { account, api } = await seededAdmin("overlays-dark");
      try {
        await signInTo(page, account, "/summary", "Summary");

        await page.getByRole("button", { name: /^Access Job, / }).click();
        await expect(page.getByRole("dialog", { name: "Access Job" })).toBeVisible();
        await check(page, testInfo, "income modal");
        await closeOverlay(page);

        await page.getByRole("button", { name: /Admin$/ }).click();
        await expect(page.getByRole("menu", { name: "Account" })).toBeVisible();
        // Radix's modal menu marks the rest of the page aria-hidden while its links stay
        // focusable. They can't be reached: focus is trapped in the menu and clicks outside
        // only close it. A non-modal menu would avoid the warning but made the menu's unit
        // tests flaky (#179), so this one rule is skipped here.
        await check(page, testInfo, "account menu", { disable: ["aria-hidden-focus"] });
        await closeOverlay(page);

        await openScreen(page, "/transactions", "Transactions");
        await page.getByRole("button", { name: /^Labels for expense Access Grocer/ }).first().click();
        await expect(page.getByRole("menuitemcheckbox", { name: "Unnecessary" })).toBeVisible();
        await check(page, testInfo, "labels menu", { disable: ["aria-hidden-focus"] }); // as above
        await closeOverlay(page);
        await page.getByRole("button", { name: /^Edit expense Access Grocer/ }).first().click();
        await expect(page.getByRole("dialog", { name: "Edit expense" })).toBeVisible();
        await check(page, testInfo, "edit expense dialog");
        await closeOverlay(page);
        await page.getByRole("button", { name: /^Delete expense Access Grocer/ }).first().click();
        await expect(page.getByRole("alertdialog", { name: "Delete this expense?" })).toBeVisible();
        await check(page, testInfo, "delete confirmation");
        await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
        await expect(page.getByRole("alertdialog")).toHaveCount(0);

        await page.getByRole("button", { name: "Save as template…" }).click();
        await page.getByRole("dialog", { name: /^Save .+ as a template$/ }).getByRole("button", { name: "Save template" }).click();
        await expect(page.getByRole("region", { name: /^Notifications/ }).getByText(/^Saved .+ as the template/)).toBeVisible();
        await check(page, testInfo, "toast");

        await openScreen(page, "/add", "Add entries");
        await page.getByRole("combobox", { name: "Merchant, row 1" }).fill("Access");
        await expect(page.getByRole("option", { name: "Access Grocer" })).toBeVisible();
        await check(page, testInfo, "merchant suggestions");
        await closeOverlay(page);

        await openScreen(page, "/settings/admin", "Accounts");
        await page.getByRole("button", { name: "Add user" }).click();
        const addUser = page.getByRole("dialog", { name: "Add user" });
        await expect(addUser).toBeVisible();
        await addUser.getByRole("button", { name: "Generate" }).click();
        await expect(addUser.getByLabel("Initial password")).not.toHaveValue("");
        await check(page, testInfo, "add user dialog");
        await closeOverlay(page);

        // The shared password pieces (#201): the Show/Hide toggle pressed and the live
        // checklist with met and unmet rules.
        await page.getByRole("button", { name: /Admin$/ }).click();
        await page.getByRole("menuitem", { name: "Change password" }).click();
        const change = page.getByRole("dialog", { name: "Change password" });
        await expect(change).toBeVisible();
        await change.getByLabel("New password", { exact: true }).fill("short");
        await change.getByRole("button", { name: "Show passwords" }).click();
        await expect(change.getByRole("button", { name: "Hide passwords" })).toHaveAttribute("aria-pressed", "true");
        await expect(change.getByRole("list", { name: "Password requirements" })).toContainText("(not met)");
        await check(page, testInfo, "change password dialog");
        await closeOverlay(page);
      } finally {
        await api.dispose();
      }
    });
  });
}

// Import review (#285): the rows table, selection bar, edit dialog and history sheet.
test.describe("Import review in the dark theme", () => {
  test.use({ colorScheme: "light" });

  test("review list, selection bar, edit dialog and history pass axe at desktop and phone width", async ({ page }, testInfo) => {
    const { account, api } = await seededAdmin("import-review-axe");
    try {
      const source = (await api.sources()).find((s) => s.name === "Access Job")!.name;
      const f = oneOfEachIssue(source);
      await api.uploadImport(asFile("review.xlsx", await workbook(f.expenses, f.income)));
      await signInTo(page, account, "/import", "Import");
      for (const [width, height] of [[1280, 800], [375, 812]] as const) {
        await page.setViewportSize({ width, height });
        await page.goto("/import");
        await expect(page.getByRole("checkbox", { name: "Select all rows on this page" })).toBeVisible();
        await expectDark(page);
        await expectAccessible(page, testInfo, `dark import review ${width}`);

        await page.getByRole("checkbox", { name: "Select all rows on this page" }).check();
        await expect(page.getByText(/rows selected$/)).toBeVisible();
        await expectAccessible(page, testInfo, `dark import review selection ${width}`);

        await page.getByRole("button", { name: "Set date or day" }).click();
        await expect(page.getByRole("dialog", { name: /^Edit \d+ rows$/ })).toBeVisible();
        await expectAccessible(page, testInfo, `dark import review edit dialog ${width}`);
        await closeOverlay(page);

        await page.getByRole("button", { name: "Skip rows" }).click();
        await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
        await page.getByRole("button", { name: "History" }).click();
        await expect(page.getByRole("dialog", { name: "Edit history" })).toBeVisible();
        await expectAccessible(page, testInfo, `dark import review history ${width}`);
        await closeOverlay(page);
        await page.getByRole("button", { name: "Undo", exact: true }).click();
      }
    } finally {
      await api.dispose();
    }
  });
});

// Settings (#263): every section and its confirm dialogs, at desktop and phone width,
// dark only under a light system preference.
test.describe("Settings in the dark theme", () => {
  test.use({ colorScheme: "light" });

  test("every Settings section and its dialogs pass axe at desktop and phone width", async ({ page }, testInfo) => {
    const { account, api } = await seededAdmin("settings-axe");
    try {
      // Rows in every list: a second merchant to merge, a finished import, and the
      // `api` client is a second session.
      await api.createExpense({ date: today(), amount_cents: 900, category: "Food", merchant: "Access Grocer #2" });
      const source = (await api.sources()).find((s) => s.name === "Access Job")!.name;
      const f = overlapping("2024-05", source);
      await api.importFile(asFile("past-years.xlsx", await workbook(f.expenses, f.income)));

      /**
       * The page is dark and passes axe.
       * @param label - What is checked.
       * @param options - Where to look and which rules to skip.
       */
      const check = async (label: string, options?: AxeOptions) => {
        await expectDark(page);
        await expectAccessible(page, testInfo, `dark settings ${label}`, options);
      };
      /**
       * Opens a Settings section and waits until it has loaded.
       * @param id - The section's id.
       */
      const openSection = async (id: string) => {
        await page.goto(`/settings/${id}`);
        await expect(page.locator(`section[data-section="${id}"]`)).toBeVisible();
        await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
      };

      await signInTo(page, account, "/summary", "Summary");
      for (const [width, height, viewport] of [[1280, 800, "desktop"], [375, 812, "phone"]] as const) {
        await page.setViewportSize({ width, height });
        if (viewport === "phone") {
          await page.goto("/settings");
          // On a phone /settings is the list of sections; on desktop it redirects to Account.
          await expect(page).toHaveURL(/\/settings$/);
          await expect(page.getByRole("navigation", { name: "Settings sections" })).toBeVisible();
          await check("phone section list");
        }
        for (const id of SETTINGS_SECTIONS) {
          await openSection(id);
          await expect(page.getByRole("link", { name: "All settings" })).toHaveCount(viewport === "phone" ? 1 : 0);
          await check(`${viewport} ${id}`);
        }

        await openSection("account");
        await page.getByRole("button", { name: "Sign out all other sessions" }).click();
        await expect(page.getByRole("alertdialog", { name: "Sign out all other sessions?" })).toBeVisible();
        await check(`${viewport} sign out others`);
        await closeOverlay(page);

        await openSection("categories");
        await page.getByRole("button", { name: "Delete Housing" }).click();
        await expect(page.getByRole("alertdialog", { name: "Delete “Housing”?" })).toBeVisible();
        await check(`${viewport} delete category`);
        await closeOverlay(page);

        await openSection("merchants");
        const merchants = page.getByRole("list", { name: "Merchants" });
        await merchants.getByRole("checkbox", { name: "Access Grocer", exact: true }).check();
        await merchants.getByRole("checkbox", { name: "Access Grocer #2" }).check();
        await page.getByRole("button", { name: "Merge 2" }).click();
        await expect(page.getByRole("alertdialog", { name: "Merge 2 merchants" })).toBeVisible();
        await check(`${viewport} merge merchants`);
        await closeOverlay(page);
        await merchants.getByRole("button", { name: "Edit Access Grocer", exact: true }).click();
        const edit = page.getByRole("dialog", { name: "Edit “Access Grocer”" });
        await edit.getByRole("checkbox", { name: /^Select expense Access Grocer/ }).check();
        await check(`${viewport} edit merchant`);
        await edit.getByRole("button", { name: /^Edit expense Access Grocer/ }).click();
        await expect(page.getByRole("dialog", { name: "Edit 1 entry" })).toBeVisible();
        await check(`${viewport} edit a merchant's transaction`);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: "Edit 1 entry" })).toHaveCount(0);
        await expect(edit.getByRole("button", { name: /^Edit expense Access Grocer/ })).toBeFocused();
        await closeOverlay(page);

        await page.goto("/import");
        await page.getByRole("button", { name: "Undo import past-years.xlsx" }).click();
        await expect(page.getByRole("alertdialog", { name: "Undo this import?" })).toBeVisible();
        await check(`${viewport} undo import`);
        await closeOverlay(page);
        await openSection("data");
        await page.getByRole("button", { name: "Delete all data" }).click();
        const wipe = page.getByRole("alertdialog", { name: "Delete all data?" });
        await wipe.getByRole("textbox", { name: "Type DELETE to confirm" }).fill("DELETE");
        await expect(wipe.getByRole("button", { name: "Delete everything" })).toBeEnabled();
        await check(`${viewport} delete all data`);
        await closeOverlay(page);
      }
    } finally {
      await api.dispose();
    }
  });
});

/**
 * Whether the focused element draws a focus indicator: an outline or a box-shadow ring.
 * @param page - The page.
 * @returns The element's name for messages, and whether it does. No focused element counts as
 *   visible.
 */
function focusIndicator(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { name: "body", visible: true };
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
    const ring = s.boxShadow !== "none" && /\d+px/.test(s.boxShadow);
    const name = `${el.tagName.toLowerCase()}${el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : ""} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`;
    return { name, visible: outline || ring };
  });
}

test.describe("keyboard only", () => {
  // Transitions finish at once, so the ring is read at its final width.
  test.use({ reducedMotion: "reduce" });

  test("every stop on each screen shows a focus ring", async ({ page }) => {
    const { account, api } = await seededAdmin("focus");
    try {
      await signInTo(page, account, "/summary", "Summary");
      const missing: string[] = [];
      for (const [path, heading] of SCREENS) {
        await openScreen(page, path, heading);
        await page.locator("body").focus();
        const seen = new Set<string>();
        for (let i = 0; i < 80; i++) {
          await page.keyboard.press("Tab");
          const { name, visible } = await focusIndicator(page);
          if (seen.has(name)) break; // wrapped round
          seen.add(name);
          if (!visible) missing.push(`${path}: ${name}`);
        }
      }
      expect(missing, "focused elements with no visible focus ring").toEqual([]);
    } finally {
      await api.dispose();
    }
  });

  test("the account menu, a dialog, the combobox, the chart toggle and the dock work with the keyboard", async ({
    page,
  }) => {
    const { account, api } = await seededAdmin("keys");
    try {
      await signInTo(page, account, "/summary", "Summary");

      // Account menu: Enter opens it on its first item, arrows move, Esc closes and returns focus.
      const accountButton = page.getByRole("button", { name: /Admin$/ });
      await accountButton.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menu", { name: "Account" })).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await expect(page.locator(":focus")).toHaveAttribute("role", /^menuitem/);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(accountButton).toBeFocused();

      // Bars / Donut: arrows move between the two, Space picks one.
      const bars = page.getByRole("radio", { name: "Bars", exact: true });
      await bars.focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByRole("radio", { name: "Donut", exact: true })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("radio", { name: "Donut", exact: true })).toHaveAttribute("aria-checked", "true");

      // A dialog: Enter opens it, Tab stays inside, Esc closes and returns focus.
      await openScreen(page, "/transactions", "Transactions");
      const edit = page.getByRole("button", { name: /^Edit expense Access Grocer/ }).first();
      await edit.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Edit expense" });
      await expect(dialog).toBeVisible();
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press("Tab");
        expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `Tab ${i + 1} stays in the dialog`).toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(edit).toBeFocused();

      // The merchant combobox: type, arrow to a suggestion, Enter picks it.
      await openScreen(page, "/add", "Add entries");
      const merchant = page.getByRole("combobox", { name: "Merchant, row 1" });
      await merchant.focus();
      await page.keyboard.type("Access");
      await expect(page.getByRole("option", { name: "Access Grocer" })).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(merchant).toHaveValue("Access Grocer");
      await expect(page.getByRole("option")).toHaveCount(0);

      // The dock: a link is reached and followed with the keyboard; focus lands on the new h1.
      const yearly = page.getByRole("link", { name: "Yearly", exact: true });
      await yearly.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1, name: "Yearly" })).toBeFocused();
    } finally {
      await api.dispose();
    }
  });
});

test("touch targets are at least 44px, and controls in dense tables at least 24px", async ({ page }) => {
  const { account, api } = await seededAdmin("targets");
  try {
    await signInTo(page, account, "/summary", "Summary");
    const small: string[] = [];
    for (const [path, heading] of SCREENS) {
      await openScreen(page, path, heading);
      small.push(
        ...(await page.evaluate((path) => {
          const selector =
            'button, a[href], input:not([type=hidden]), select, textarea, [role=combobox], [role=checkbox], [role=radio], [role=tab], [role=switch]';
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>(selector)) {
            const r = el.getBoundingClientRect();
            // Not drawn, or visually hidden behind a visible control (the Import file input).
            if (r.width <= 1 || r.height <= 1 || getComputedStyle(el).visibility === "hidden") continue;
            // The native input Radix keeps behind a switch or checkbox: not a target itself.
            if (el.tagName === "INPUT" && el.getAttribute("aria-hidden") === "true") continue;
            // Links inside a sentence are exempt (WCAG 2.5.8, inline).
            if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
            // A control's label is part of its target (a checkbox and its text).
            let w = r.width;
            let h = r.height;
            // A transparent ::before can make the hit area larger than what is drawn.
            const before = getComputedStyle(el, "::before");
            if (before.content !== "none" && before.position === "absolute") {
              w = Math.max(w, parseFloat(before.width) || 0);
              h = Math.max(h, parseFloat(before.height) || 0);
            }
            const labels = (el as HTMLInputElement).labels;
            for (const label of labels ?? []) {
              const l = label.getBoundingClientRect();
              const top = Math.min(r.top, l.top), bottom = Math.max(r.bottom, l.bottom);
              const left = Math.min(r.left, l.left), right = Math.max(r.right, l.right);
              w = Math.max(w, right - left);
              h = Math.max(h, bottom - top);
            }
            // The documented exception (web/AGENTS.md): controls in dense table rows (the sm and
            // icon-sm buttons, the batch entry's cell inputs) still need WCAG 2.2's 24px.
            const dense = !!el.closest("table");
            const min = dense ? 24 : 44;
            if (Math.round(w) < min || Math.round(h) < min) {
              const name = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40);
              out.push(`${path}: ${el.tagName.toLowerCase()}${el.dataset.slot ? `[${el.dataset.slot}]` : ""} "${name}" ${Math.round(w)}×${Math.round(h)} (min ${min})`);
            }
          }
          return out;
        }, path)),
      );
    }
    expect(small, "controls smaller than their minimum target").toEqual([]);
  } finally {
    await api.dispose();
  }
});

test.describe("reflow", () => {
  for (const [label, width] of [["200% zoom", 640], ["phone width", 375], ["400% zoom", 320]] as const) {
    test(`nothing scrolls sideways at ${label} (${width}px)`, async ({ page }) => {
      const { account, api } = await seededAdmin(`reflow-${width}`);
      try {
        await page.setViewportSize({ width, height: 800 });
        await signInTo(page, account, "/summary", "Summary");
        const wide: string[] = [];
        for (const [path, heading] of SCREENS) {
          await openScreen(page, path, heading);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (overflow > 0) wide.push(`${path}: ${overflow}px`);
        }
        expect(wide, "screens wider than the window").toEqual([]);
      } finally {
        await api.dispose();
      }
    });
  }

  test("at phone width the tab bar and More list work with the keyboard", async ({ page }) => {
    const { account, api } = await seededAdmin("tabbar");
    try {
      await page.setViewportSize({ width: 375, height: 812 });
      await signInTo(page, account, "/summary", "Summary");
      const tabs = page.getByRole("navigation", { name: "Main" });
      await expect(tabs.getByRole("link", { name: "Yearly", exact: true })).toHaveCount(0);

      // Enter on More opens the list; its heading takes focus.
      await tabs.getByRole("link", { name: "More" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1, name: "More" })).toBeFocused();

      // Picking a page from the list lands on that page's heading.
      await page.getByRole("link", { name: /^Yearly/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1, name: "Yearly" })).toBeFocused();
    } finally {
      await api.dispose();
    }
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("dialogs and menus don't animate when reduced motion is asked for", async ({ signedIn: page, api }) => {
    await api.createExpense({ date: today(), amount_cents: 1200, category: "Food", merchant: "Still Shop" });
    await page.reload();
    /**
     * How long an element's animation or transition takes, whichever is longer.
     * @param selector - Finds the element; the first match is used.
     * @returns Seconds.
     */
    const duration = (selector: string) =>
      page.locator(selector).first().evaluate((el) => {
        const s = getComputedStyle(el);
        const secs = (v: string) => Math.max(...v.split(",").map((d) => (d.trim().endsWith("ms") ? parseFloat(d) / 1000 : parseFloat(d))));
        return Math.max(secs(s.animationDuration), secs(s.transitionDuration));
      });

    await page.getByRole("button", { name: /^Edit expense Still Shop/ }).click();
    await expect(page.getByRole("dialog", { name: "Edit expense" })).toBeVisible();
    expect(await duration("[data-slot=dialog-content]")).toBeLessThanOrEqual(0.001);
    expect(await duration("[data-slot=dialog-overlay]")).toBeLessThanOrEqual(0.001);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: /Member$/ }).click();
    await expect(page.getByRole("menu", { name: "Account" })).toBeVisible();
    expect(await duration("[data-slot=dropdown-menu-content]")).toBeLessThanOrEqual(0.001);
    await page.keyboard.press("Escape");
  });
});
