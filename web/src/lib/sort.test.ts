import { describe, expect, it } from "vitest";
import { nextSort, readSort, sortParams, sortRows, type SortColumn } from "./sort";

type Key = "date" | "merchant" | "note" | "amount";
const columns: SortColumn<Key>[] = [
  { key: "date", label: "Date", kind: "date" },
  { key: "merchant", label: "Merchant", kind: "text" },
  { key: "note", label: "Note", kind: "text" },
  { key: "amount", label: "Amount", kind: "amount" },
];
const rows = [
  { id: "a", date: "2020-03-02", merchant: "cafe", note: "", cents: 500 },
  { id: "b", date: "2020-03-09", merchant: "Bakery", note: "zeta", cents: -200 },
  { id: "c", date: "2020-03-05", merchant: "Cafe", note: "Alpha", cents: 900 },
  { id: "d", date: "2020-03-07", merchant: "Deli", note: null, cents: 500 },
];
/**
 * The row ids after sorting by one field.
 * @param key - The field to sort by.
 * @param order - The direction.
 * @returns The ids in sorted order.
 */
const ids = (key: keyof (typeof rows)[number], order: "asc" | "desc") => sortRows(rows, { order }, (r) => r[key]).map((r) => r.id);

describe("sortRows", () => {
  it("sorts dates, text ignoring case and amounts both ways, ties newest first", () => {
    expect(ids("date", "desc")).toEqual(["b", "d", "c", "a"]);
    expect(ids("date", "asc")).toEqual(["a", "c", "d", "b"]);
    expect(ids("merchant", "asc")).toEqual(["b", "c", "a", "d"]);
    expect(ids("merchant", "desc")).toEqual(["d", "c", "a", "b"]);
    expect(ids("cents", "desc")).toEqual(["c", "d", "a", "b"]);
    expect(ids("cents", "asc")).toEqual(["b", "d", "a", "c"]);
  });

  it("keeps empty notes last in either order", () => {
    expect(ids("note", "asc")).toEqual(["c", "b", "d", "a"]);
    expect(ids("note", "desc")).toEqual(["b", "c", "d", "a"]);
  });
});

describe("nextSort, readSort and sortParams", () => {
  it("reverses the same column and starts another at its first order", () => {
    expect(nextSort({ key: "date", order: "desc" }, columns[0])).toEqual({ key: "date", order: "asc" });
    expect(nextSort({ key: "date", order: "asc" }, columns[1])).toEqual({ key: "merchant", order: "asc" });
    expect(nextSort({ key: "merchant", order: "asc" }, columns[3])).toEqual({ key: "amount", order: "desc" });
  });

  it("reads unknown values as newest first and keeps defaults out of the address", () => {
    expect(readSort(columns, "nonsense", "up")).toEqual({ key: "date", order: "desc" });
    expect(readSort(columns, "merchant", null)).toEqual({ key: "merchant", order: "asc" });
    expect(sortParams(columns, { key: "date", order: "desc" })).toEqual({ sort: null, order: null });
    expect(sortParams(columns, { key: "date", order: "asc" })).toEqual({ sort: "date", order: "asc" });
    expect(sortParams(columns, { key: "merchant", order: "asc" })).toEqual({ sort: "merchant", order: null });
  });
});
