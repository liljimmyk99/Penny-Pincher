import type { Schemas } from "../../api";
import { barSegments, barWidth, categoryColor, donutGradient, donutSlices, percentOfIncome, rankedCategories } from "./summary";

type Category = Schemas["MonthlySummary"]["spending"]["categories"][number];
/**
 * A category in the month's spending, named after its id.
 * @param id - Its id.
 * @param total - This month's total in integer cents.
 * @param extra - Fields to change.
 * @returns The category.
 */
const cat = (id: string, total: number, extra: Partial<Category> = {}): Category => ({
  category_id: id,
  name: id,
  color: null,
  is_saving: false,
  is_protected: false,
  total_cents: total,
  expense_count: 1,
  refund_count: 0,
  previous_month_total_cents: 0,
  ...extra,
});

describe("summary helpers", () => {
  it("ranks categories by spending and drops those that net to zero or less", () => {
    const ranked = rankedCategories([cat("a", 100), cat("b", 300), cat("c", 0), cat("d", -50)]);
    expect(ranked.map((c) => c.category_id)).toEqual(["b", "a"]);
  });

  it("shows percent of net income, or a dash without income", () => {
    expect(percentOfIncome(25000, 100000)).toBe("25%");
    expect(percentOfIncome(25000, 0)).toBe("—");
  });

  it("scales bars to the largest, with a minimum width", () => {
    expect(barWidth(300, 300)).toBe(100);
    expect(barWidth(1, 1000)).toBe(2);
    expect(barWidth(0, 1000)).toBe(0);
  });

  it("gives Saving its own colour in the donut", () => {
    const ranked = [cat("a", 750), cat("s", 250, { is_saving: true })];
    const slices = donutSlices(ranked);
    expect(slices.map((s) => [s.from, s.to])).toEqual([
      [0, 75],
      [75, 100],
    ]);
    expect(slices[1].color).toBe("var(--saving-bar)");
    expect(donutGradient(slices)).toContain("var(--saving-bar) 75.000% 100.000%");
  });

  it("draws an empty ring when there is nothing to chart", () => {
    expect(donutSlices([])).toEqual([]);
    expect(donutGradient([])).toBe("conic-gradient(var(--muted) 0 100%)");
  });
});

describe("barSegments", () => {
  it("splits saving, other spending and left over", () => {
    expect(barSegments(100, 300, 700)).toEqual({ saving: 10, other: 20, left: 70, over: 0 });
  });
  it("ends an overspent month's bar with the part beyond net income", () => {
    expect(barSegments(100, 400, -100)).toEqual({ saving: 18.75, other: 56.25, left: 0, over: 25 });
    expect(barSegments(0, 300, -300)).toEqual({ saving: 0, other: 0, left: 0, over: 100 });
  });
  it("handles an empty month", () => {
    expect(barSegments(0, 0, 0)).toEqual({ saving: 0, other: 0, left: 0, over: 0 });
  });
});

it("gives a category one fallback colour, by id, wherever it ranks", () => {
  expect(categoryColor({ category_id: "10", is_saving: false, color: null })).toBe("var(--chart-3)");
});
