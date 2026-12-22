import type { Schemas } from "../../api";
import { defaultTemplate, applyMessage, templatePreview, undoableApply, unconfirmedCount } from "./preview";

const stamp = "2020-01-01T00:00:00Z";
/**
 * A category as the API returns it.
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
  is_protected: false,
  sort_order: Number(id),
  created_at: stamp,
  updated_at: stamp,
});
const categories = [category("1", "Saving", true), category("2", "Housing")];
const sources: Schemas["IncomeSource"][] = [
  { id: "s1", name: "Employer A", is_protected: false, has_entries: true, sort_order: 0, created_at: stamp, updated_at: stamp },
];

const template: Schemas["Template"] = {
  id: "t1",
  name: "Standard month",
  is_default: true,
  created_at: stamp,
  updated_at: stamp,
  income_items: [
    { id: "i2", income_source_id: "s1", day_of_month: 30, gross_cents: 200000, gross_taxable_cents: 180000, net_cents: 140000, note: "Second paycheck", sort_order: 1 },
    { id: "i1", income_source_id: "s1", day_of_month: 15, gross_cents: 200000, gross_taxable_cents: 180000, net_cents: 140000, note: "Paycheck", sort_order: 0 },
  ],
  expense_items: [
    { id: "e2", category_id: "1", merchant: { id: "m2", name: "Brokerage" }, day_of_month: 15, amount_cents: 30000, note: null, sort_order: 1 },
    { id: "e1", category_id: "2", merchant: { id: "m1", name: "Rent" }, day_of_month: 1, amount_cents: 120000, note: null, sort_order: 0 },
  ],
};

/**
 * An expense in February 2020 as the API returns it; a negative amount makes it a refund.
 * @param id - Its id.
 * @param merchantId - Its merchant's id, also used as the name.
 * @param amount - Integer cents.
 * @param confirmed - Whether it is confirmed.
 * @returns The expense.
 */
function expense(id: string, merchantId: string, amount: number, confirmed = true): Schemas["Expense"] {
  return {
    id,
    date: "2020-02-01",
    amount_cents: amount,
    type: amount < 0 ? "refund" : "expense",
    category_id: "2",
    merchant: { id: merchantId, name: merchantId },
    note: null,
    refunded_expense_id: null,
    refunded_total_cents: 0,
    last_refund_date: null,
    label_ids: [],
    confirmed,
    template_apply_id: null,
    import_id: null,
    created_at: stamp,
    updated_at: stamp,
  };
}

/**
 * An income entry in February 2020 as the API returns it.
 * @param id - Its id.
 * @param note - Its label.
 * @param net - Integer cents, used for all three figures.
 * @param confirmed - Whether it is confirmed.
 * @returns The entry.
 */
function income(id: string, note: string | null, net: number, confirmed = true): Schemas["IncomeEntry"] {
  return {
    id,
    date: "2020-02-15",
    income_source_id: "s1",
    gross_cents: net,
    gross_taxable_cents: net,
    net_cents: net,
    note,
    confirmed,
    template_apply_id: null,
    import_id: null,
    created_at: stamp,
    updated_at: stamp,
  };
}

describe("templatePreview", () => {
  it("lists paychecks and bills in day order with last month's matching figures", () => {
    const p = templatePreview(
      template,
      categories,
      sources,
      [expense("x1", "m1", 115000), expense("x2", "m3", 2000), expense("x3", "m1", -5000)],
      [income("y1", "paycheck", 139000)],
    );

    expect(p.paychecks.map((i) => [i.day, i.label, i.netCents, i.previousCents])).toEqual([
      [15, "Paycheck", 140000, 139000], // label matched case-insensitively
      [30, "Second paycheck", 140000, null],
    ]);
    expect(p.bills.map((i) => [i.day, i.merchant, i.categoryName, i.isSaving, i.previousCents])).toEqual([
      [1, "Rent", "Housing", false, 110000], // refunds at the same merchant count
      [15, "Brokerage", "Saving", true, null],
    ]);
    expect(p.totals).toMatchObject({ netCents: 280000, spentCents: 150000, savingCents: 30000, leftOverCents: 130000 });
    expect(p.previous).toEqual({ netCents: 139000, spentCents: 112000, leftOverCents: 27000 });
  });
});

describe("unconfirmedCount and undoableApply", () => {
  it("counts unconfirmed expenses and income entries", () => {
    expect(unconfirmedCount([expense("a", "m", 1, false), expense("b", "m", 1)], [income("c", null, 1, false)])).toBe(2);
  });

  it("picks the newest apply that still has copies to remove", () => {
    /**
     * A template apply as the API returns it.
     * @param id - Its id.
     * @param unconfirmed - How many of its copies are still unconfirmed.
     * @param restorable - Whether undoing it would restore deleted entries.
     * @returns The apply.
     */
    const apply = (id: string, unconfirmed: number, restorable = false): Schemas["TemplateApply"] => ({
      restorable,
      id,
      template_id: "t1",
      template_name: "Standard month",
      month: "2020-03",
      applied_at: stamp,
      created_expense_count: 2,
      created_income_entry_count: 1,
      unconfirmed_count: unconfirmed,
    });
    expect(undoableApply([apply("new", 0), apply("old", 2)])?.id).toBe("old");
    expect(undoableApply([apply("new", 0)])).toBeNull();
    // A replace can be undone even with everything confirmed.
    expect(undoableApply([apply("new", 0), apply("replace", 0, true)])?.id).toBe("replace");
  });
});

describe("applyMessage", () => {
  /**
   * The answer to applying a template, counting expenses only.
   * @param created - How many items were copied.
   * @param skipped - How many were already there.
   * @param removed - How many entries a replace deleted.
   * @returns The answer.
   */
  const result = (created: number, skipped: number, removed: number) =>
    ({
      created_expense_count: created,
      created_income_entry_count: 0,
      skipped_count: skipped,
      removed_expense_count: removed,
      removed_income_entry_count: 0,
    }) as Schemas["TemplateApplyResult"];

  it("says what was added, skipped and deleted", () => {
    expect(applyMessage(result(3, 0, 0), "April")).toBe("Copied 3 items into April");
    expect(applyMessage(result(1, 2, 0), "April")).toBe("Copied 1 item into April · 2 already there");
    expect(applyMessage(result(0, 3, 0), "April")).toBe("Nothing to add to April · 3 already there");
    expect(applyMessage(result(3, 0, 2), "April")).toBe("Copied 3 items into April · deleted 2 entries");
  });
});

describe("defaultTemplate", () => {
  it("prefers the first template with items", () => {
    /**
     * A template in the list, not the default.
     * @param id - Its id, also used as its name.
     * @param n - How many expense items it has.
     * @returns The template.
     */
    const t = (id: string, n: number): Schemas["TemplateSummary"] => ({
      id,
      name: id,
      is_default: false,
      expense_item_count: n,
      income_item_count: 0,
      created_at: stamp,
      updated_at: stamp,
    });
    expect(defaultTemplate([t("empty", 0), t("full", 3)])?.id).toBe("full");
    expect(defaultTemplate([t("empty", 0)])?.id).toBe("empty");
    expect(defaultTemplate([])).toBeNull();
    // The user's default template comes first, even when empty (#257).
    expect(defaultTemplate([t("full", 3), { ...t("chosen", 0), is_default: true }])?.id).toBe("chosen");
  });
});
