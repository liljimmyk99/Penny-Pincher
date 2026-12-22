import { screen } from "@testing-library/react";
import { renderSection } from "../../test/renderSection";
import { DEFAULT_PREFERENCES } from "../../api";
import { LabelCard } from "./LabelCard";

test("shows the label's total, its share of spending and a link to its transactions", async () => {
  renderSection(
    <LabelCard
      month="2020-03"
      spent={10000}
      labels={[{ label_id: "l1", name: "Unnecessary", total_cents: 2500, expense_count: 1, previous_month_total_cents: 0, categories: [{ category_id: "c1", total_cents: 2500, expense_count: 1 }] }]}
    />,
    (_req, url) => {
      if (url.pathname === "/v1/me/preferences") return Response.json(DEFAULT_PREFERENCES);
      if (url.pathname === "/v1/categories") return Response.json({ items: [{ id: "c1", name: "Food", color: null, is_saving: false }] });
      return undefined;
    },
  );
  expect(await screen.findByText("Food")).toBeInTheDocument();
  expect(screen.getByText(/25% of spending/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View these transactions" })).toHaveAttribute("href", "/transactions?month=2020-03&label=l1");
});
