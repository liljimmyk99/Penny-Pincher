import { filterFromParams, withType } from "./filters";

describe("search filters", () => {
  it("drops the filters another tab doesn't offer", () => {
    expect(withType({ q: "x", category_id: "c1", refunds_only: true, year: 2026, type: "expense" }, "income")).toEqual({ q: "x", year: 2026, type: "income" });
    expect(withType({ source_id: "s1", type: "income" }, undefined)).toEqual({});
  });

  it("lets an old link's category, refunds or source pick the tab", () => {
    expect(filterFromParams(new URLSearchParams("refunds=1")).type).toBe("expense");
    expect(filterFromParams(new URLSearchParams("label=1"))).toEqual({ label_id: "1", type: "expense" });
    expect(withType({ label_id: "1", type: "expense" }, "income")).toEqual({ type: "income" });
    expect(filterFromParams(new URLSearchParams("category=c1")).type).toBe("expense");
    expect(filterFromParams(new URLSearchParams("source=s1"))).toEqual({ source_id: "s1", type: "income" });
  });
});
