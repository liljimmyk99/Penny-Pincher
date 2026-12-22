import type { SearchEntry } from "../../api";
import { filterFromParams, paramsFromFilter } from "./filters";
import { splitMatches } from "./matches";
import {
  EMPTY_SELECTION,
  isMixed,
  selectAllMatching,
  selectionCount,
  toggleEntry,
  togglePage,
  toTarget,
} from "./selection";

/**
 * A search entry with only what a selection reads.
 * @param type - Its kind.
 * @param id - Its id.
 * @returns The entry.
 */
const e = (type: "expense" | "income", id: string) => ({ type, id }) as SearchEntry;

describe("selection", () => {
  const page = [e("expense", "1"), e("expense", "2"), e("income", "3")];
  it("toggles one entry and the page", () => {
    const one = toggleEntry(EMPTY_SELECTION, page[0]);
    expect(selectionCount(one)).toBe(1);
    expect(selectionCount(toggleEntry(one, page[0]))).toBe(0);
    const all = togglePage(EMPTY_SELECTION, page);
    expect(selectionCount(all)).toBe(3);
    expect(togglePage(all, page)).toEqual(EMPTY_SELECTION);
  });
  it("builds id and filter targets", () => {
    expect(toTarget(togglePage(EMPTY_SELECTION, page))).toEqual({ expense_ids: ["1", "2"], income_ids: ["3"] });
    expect(toTarget(toggleEntry(EMPTY_SELECTION, page[2]))).toEqual({ income_ids: ["3"] });
    expect(toTarget(selectAllMatching({ q: "cafe" }, 40, ["expense"]))).toEqual({ filter: { q: "cafe" } });
  });
  it("sees a mixed selection", () => {
    expect(isMixed(togglePage(EMPTY_SELECTION, page))).toBe(true);
    expect(isMixed(toggleEntry(EMPTY_SELECTION, page[0]))).toBe(false);
    expect(isMixed(selectAllMatching({}, 3, ["expense", "income"]))).toBe(true);
    expect(isMixed(selectAllMatching({ type: "income" }, 3, ["income"]))).toBe(false);
  });
  it("keeps a filter selection fixed until cleared", () => {
    const all = selectAllMatching({}, 9, ["expense"]);
    expect(toggleEntry(all, page[0])).toBe(all);
    expect(togglePage(all, page)).toBe(all);
  });
});

describe("filters in the URL", () => {
  it("round-trips every filter", () => {
    const f = { q: "cafe", type: "expense" as const, year: 2024, month: 3, category_id: "c1", min_amount_cents: 100, max_amount_cents: 900, refunds_only: true };
    expect(filterFromParams(paramsFromFilter(f))).toEqual(f);
  });
  it("drops invalid values", () => {
    const p = new URLSearchParams("type=bogus&month=13&year=abc&min=-4");
    expect(filterFromParams(p)).toEqual({});
  });
});

describe("match highlighting", () => {
  it("marks every case-insensitive match", () => {
    expect(splitMatches("Corner Coffee at the corner", "CORNER")).toEqual([
      { text: "Corner", match: true },
      { text: " Coffee at the ", match: false },
      { text: "corner", match: true },
    ]);
    expect(splitMatches("abc", "  ")).toEqual([{ text: "abc", match: false }]);
  });
});
