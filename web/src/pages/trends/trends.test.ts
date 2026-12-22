import { describe, expect, it } from "vitest";
import { ALL_TIME_FROM, describeMatch, fetchRange, lastPurchase, needsExactFetch, toRange, leadingEmpty, matchesTrend, rangeLabel, transactionsLink, trendRange, trendStats } from "./trends";

/**
 * One month of a trend.
 * @param period - `YYYY-MM`.
 * @param total_cents - Its total in integer cents.
 * @param count - Its number of entries.
 * @returns The bucket.
 */
const bucket = (period: string, total_cents: number, count: number) => ({ period, total_cents, count });
const trend = { id: "t", name: "T", match_type: "merchant", merchant_id: "m1", category_id: null, match_text: null, split_by_category: false, range: "last_12", since_date: null, measure: "amount", sort_order: 0, created_at: "", updated_at: "" } as const;

describe("trendRange", () => {
  /**
   * A trend's range as seen in March 2026.
   * @param range - The range.
   * @param since_date - The date for "since", `YYYY-MM-DD`.
   * @returns The first and last date.
   */
  const at = (range: string, since_date: string | null = null) => trendRange({ range, since_date } as never, "2026-03");
  it("covers the last N months ending with the current one", () => {
    expect(at("last_3")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(at("last_6")).toEqual({ from: "2025-10-01", to: "2026-03-31" });
    expect(at("last_12")).toEqual({ from: "2025-04-01", to: "2026-03-31" });
    expect(at("last_24")).toEqual({ from: "2024-04-01", to: "2026-03-31" });
  });
  it("starts at the since date, or far back for all time", () => {
    expect(at("since", "2025-03-14")).toEqual({ from: "2025-03-14", to: "2026-03-31" });
    expect(at("all")).toEqual({ from: ALL_TIME_FROM, to: "2026-03-31" });
  });
  it("labels each range", () => {
    expect(rangeLabel({ range: "last_12", since_date: null })).toBe("Last 12 months");
    expect(rangeLabel({ range: "all", since_date: null })).toBe("All time");
    expect(rangeLabel({ range: "since", since_date: "2025-03-14" })).toBe("Since March 2025");
  });
  it("trims empty leading months for all time only", () => {
    const b = [bucket("2025-01", 0, 0), bucket("2025-02", 500, 1), bucket("2025-03", 0, 0)];
    expect(leadingEmpty({ range: "all" }, b)).toBe(1);
    expect(leadingEmpty({ range: "last_3" }, b)).toBe(0);
    expect(leadingEmpty({ range: "all" }, [bucket("2025-01", 0, 0), bucket("2025-02", 0, 0)])).toBe(1);
  });
});

describe("fetchRange and toRange", () => {
  const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"];
  const data = {
    group_by: "month" as const,
    last_date: null,
    buckets: months.map((m) => bucket(m, 100, 1)),
    series: [
      { category_id: "c1", total_cents: 700, count: 7, buckets: months.map((m) => bucket(m, 100, 1)) },
      { category_id: "c2", total_cents: 50, count: 1, buckets: months.map((m) => bucket(m, m === "2026-02" ? 50 : 0, m === "2026-02" ? 1 : 0)) },
    ],
  };
  const last3 = { range: "last_3", since_date: null } as const;
  it("widens the fetch back to January 1 when the range starts later this year", () => {
    expect(fetchRange(last3, "2026-07")).toEqual({ from: "2026-01-01", to: "2026-07-31" });
    expect(fetchRange({ range: "last_12", since_date: null }, "2026-07")).toEqual({ from: "2025-08-01", to: "2026-07-31" });
    expect(fetchRange({ range: "since", since_date: "2026-05-10" }, "2026-07")).toEqual({ from: "2026-01-01", to: "2026-07-31" });
  });
  it("fetches exactly only for a mid-month since date this year", () => {
    expect(needsExactFetch({ range: "since", since_date: "2026-05-10" }, "2026-07")).toBe(true);
    expect(needsExactFetch({ range: "since", since_date: "2026-05-01" }, "2026-07")).toBe(false);
    expect(needsExactFetch({ range: "since", since_date: "2025-05-10" }, "2026-07")).toBe(false);
    expect(needsExactFetch(last3, "2026-07")).toBe(false);
  });
  it("charts the range only, while Year to date covers January to now", () => {
    const view = toRange(data, last3, "2026-07");
    expect(view.buckets.map((b) => b.period)).toEqual(["2026-05", "2026-06", "2026-07"]);
    expect(trendStats(view.buckets, "amount", "2026-07").since).toBe("2026-05");
    expect(trendStats(data.buckets, "amount", "2026-07").ytd).toBe(700);
    // Series totals are the range's; a category with nothing in the range is dropped.
    expect(view.series).toEqual([expect.objectContaining({ category_id: "c1", total_cents: 300, count: 3 })]);
  });
});

describe("lastPurchase", () => {
  it("names the date when it is after today", () => {
    expect(lastPurchase("2026-03-25", "2026-03-10")).toBe("Last purchase on 03/25/2026");
  });
  it("says today, yesterday or N days ago, and nothing without a date", () => {
    expect(lastPurchase("2026-03-10", "2026-03-10")).toBe("Last purchase today");
    expect(lastPurchase("2026-03-09", "2026-03-10")).toBe("Last purchase yesterday");
    expect(lastPurchase("2026-02-28", "2026-03-10")).toBe("Last purchase 10 days ago");
    expect(lastPurchase(null, "2026-03-10")).toBeNull();
  });
});

describe("trendStats", () => {
  const buckets = [bucket("2025-12", 0, 0), bucket("2026-01", 1000, 1), bucket("2026-02", 0, 0), bucket("2026-03", 3000, 2)];
  it("computes totals, average since first match, peak and per-visit", () => {
    const s = trendStats(buckets, "amount", "2026-03");
    expect(s.ytd).toBe(4000);
    expect(s.monthlyAverage).toBe(1333);
    expect(s.current).toBe(3000);
    expect(s.previous).toBe(0);
    expect(s.peak).toEqual({ period: "2026-03", value: 3000 });
    expect(s.perVisitCents).toBe(1333);
    expect(s.since).toBe("2026-01");
  });
  it("uses counts when asked, and handles no matches", () => {
    expect(trendStats(buckets, "count", "2026-03").ytd).toBe(3);
    const none = trendStats([bucket("2026-03", 0, 0)], "amount", "2026-03");
    expect(none).toMatchObject({ peak: null, perVisitCents: null, since: null, monthlyAverage: 0 });
  });
});

describe("matching", () => {
  const e = { merchant: { id: "m1", name: "Shop" }, category_id: "c1", note: "Weekly Run" } as never;
  it("matches by merchant, category and note text", () => {
    expect(matchesTrend(e, trend)).toBe(true);
    expect(matchesTrend(e, { ...trend, merchant_id: "m2" })).toBe(false);
    expect(matchesTrend(e, { ...trend, match_type: "category", category_id: "c1" })).toBe(true);
    expect(matchesTrend(e, { ...trend, match_type: "note", match_text: "weekly" })).toBe(true);
  });
  it("respects a narrowing category", () => {
    expect(matchesTrend(e, { ...trend, category_id: "c1" })).toBe(true);
    expect(matchesTrend(e, { ...trend, category_id: "c2" })).toBe(false);
    expect(matchesTrend(e, { ...trend, match_type: "note", match_text: "weekly", category_id: "c2" })).toBe(false);
  });
  it("describes the match with its narrowing category", () => {
    expect(describeMatch(trend, "Shop", null)).toBe("Merchant: Shop");
    expect(describeMatch({ ...trend, category_id: "c1" }, "Shop", "Transportation")).toBe("Merchant: Shop · Transportation");
    expect(describeMatch({ ...trend, match_type: "note", match_text: "gas", category_id: "c1" }, null, "Food")).toBe("Note contains “gas” · Food");
    expect(describeMatch({ ...trend, match_type: "category", category_id: "c1" }, null, "Food")).toBe("Category: Food");
  });
  it("links to Transactions", () => {
    expect(transactionsLink(trend, "2026-03", "Shop")).toBe("/transactions?month=2026-03&q=Shop");
    expect(transactionsLink({ ...trend, match_type: "category", category_id: "c1" }, "2026-03", null)).toBe("/transactions?month=2026-03&category=c1");
    expect(transactionsLink({ ...trend, category_id: "c1" }, "2026-03", "Shop")).toBe("/transactions?month=2026-03&category=c1&q=Shop");
  });
});
