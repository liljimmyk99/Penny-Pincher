import { screen, waitFor, within } from "@testing-library/react";
import type { Schemas } from "../../../api";
import { conflict, renderSection } from "../../../test/renderSection";
import { MerchantsSection } from "./MerchantsSection";

type Merchant = Schemas["Merchant"];

function merchantsBackend(start: Merchant[]) {
  let merchants = [...start];
  return async (req: Request, url: URL) => {
    if (url.pathname === "/v1/merchants" && req.method === "GET") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      return Response.json({
        items: merchants.filter((m) => m.name.toLowerCase().includes(q)),
        next_cursor: null,
      });
    }
    if (url.pathname === "/v1/merchants/merge") {
      const { ids, name } = (await req.json()) as Schemas["MerchantMerge"];
      const moved = merchants.filter((m) => ids.slice(1).includes(m.id));
      const changed = moved.reduce((n, m) => n + (m.entry_count ?? 0), 0);
      const kept = { ...merchants.find((m) => m.id === ids[0])!, name };
      kept.entry_count = (kept.entry_count ?? 0) + changed;
      merchants = merchants.filter((m) => !ids.slice(1).includes(m.id)).map((m) => (m.id === kept.id ? kept : m));
      return Response.json({ merchant: kept, entries_changed: changed, saved_trends_changed: 0 });
    }
    if (url.pathname.startsWith("/v1/merchants/") && req.method === "PATCH") {
      const id = url.pathname.split("/").pop()!;
      const { name } = (await req.json()) as { name: string };
      if (merchants.some((m) => m.id !== id && m.name.toLowerCase() === name.toLowerCase())) {
        return conflict("name_taken", "A merchant with that name already exists.");
      }
      merchants = merchants.map((m) => (m.id === id ? { ...m, name } : m));
      return Response.json(merchants.find((m) => m.id === id));
    }
    return undefined;
  };
}

const sample: Merchant[] = [
  { id: "1", name: "Corner Store", entry_count: 148 },
  { id: "2", name: "CORNER STORE", entry_count: 12 },
  { id: "3", name: "Corner Store #812", entry_count: 5 },
  { id: "4", name: "Bakery", entry_count: 1 },
];

const list = () => screen.getByRole("list", { name: "Merchants" });
const item = (name: string) =>
  within(list())
    .getAllByRole("listitem")
    .find((li) => within(li).queryByText(name, { exact: true }))!;

describe("Settings › Merchants", () => {
  it("lists merchants with entry counts and searches them", async () => {
    const { calls, user } = renderSection(<MerchantsSection />, merchantsBackend(sample));
    await screen.findByRole("list", { name: "Merchants" });
    expect(item("Corner Store")).toHaveTextContent("148 entries");
    expect(item("Bakery")).toHaveTextContent("1 entry");
    expect(calls[0].search).toContain("include_counts=true");
    expect(calls[0].search).toContain("match=contains");

    await user.type(screen.getByRole("searchbox", { name: "Search merchants" }), "bak");
    await waitFor(() => expect(within(list()).getAllByRole("listitem")).toHaveLength(1));
    expect(item("Bakery")).toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Search merchants" }));
    await user.type(screen.getByRole("searchbox", { name: "Search merchants" }), "zzz");
    expect(await screen.findByText("No merchants match “zzz”.")).toBeInTheDocument();
  });

  it("merges two or more into the name chosen, counting what changes", async () => {
    const { calls, queryClient, user } = renderSection(<MerchantsSection />, merchantsBackend(sample));
    queryClient.setQueryData(["expenses", "month", "2026-03"], { items: [] });
    await screen.findByRole("list", { name: "Merchants" });

    const merge = screen.getByRole("button", { name: "Merge" });
    expect(merge).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Corner Store" }));
    expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "CORNER STORE" }));
    await user.click(screen.getByRole("checkbox", { name: "Corner Store #812" }));
    expect(screen.getByText("3 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Merge 3" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Merge 3 merchants" });
    // The busiest spelling is kept by default.
    expect(within(dialog).getByRole("radio", { name: "Corner Store" })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: "Corner Store" })).toHaveAccessibleDescription("148 entries");
    expect(within(dialog).getByRole("status")).toHaveTextContent("17 entries will change to “Corner Store”.");

    await user.click(within(dialog).getByRole("radio", { name: "Corner Store #812" }));
    expect(within(dialog).getByRole("status")).toHaveTextContent("160 entries will change to “Corner Store #812”.");
    await user.click(within(dialog).getByRole("radio", { name: "Corner Store" }));
    await user.click(within(dialog).getByRole("button", { name: "Merge" }));

    expect(await screen.findByText("Merged 3 merchants into “Corner Store”. 17 entries changed.")).toBeInTheDocument();
    const post = calls.find((c) => c.path === "/v1/merchants/merge")!;
    expect(post.body).toEqual({ ids: ["1", "2", "3"], name: "Corner Store" });
    // Transactions, Trends and the rest refetch.
    expect(queryClient.getQueryState(["expenses", "month", "2026-03"])?.isInvalidated).toBe(true);
    await waitFor(() => expect(within(list()).getAllByRole("listitem")).toHaveLength(2));
    expect(item("Corner Store")).toHaveTextContent("165 entries");
  });

  it("renames a merchant in place and explains a taken name", async () => {
    const { user } = renderSection(<MerchantsSection />, merchantsBackend(sample));
    await screen.findByRole("list", { name: "Merchants" });

    await user.click(screen.getByRole("button", { name: "Rename Bakery" }));
    const field = screen.getByRole("textbox", { name: "Merchant name" });
    await user.clear(field);
    await user.type(field, "corner store{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("A merchant with that name already exists.");

    await user.clear(field);
    await user.type(field, "Village Bakery{Enter}");
    await waitFor(() => expect(item("Village Bakery")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Rename Village Bakery" })).toHaveFocus();
  });

  it("shows the empty and error states", async () => {
    renderSection(<MerchantsSection />, merchantsBackend([]));
    expect(await screen.findByText("No merchants yet")).toBeInTheDocument();
  });

  it("pauses merging when the list can't load", async () => {
    const { user } = renderSection(<MerchantsSection />, () =>
      Response.json({ error: { code: "internal", message: "Server error." } }, { status: 500 }),
    );
    expect(await screen.findByText(/Couldn’t load merchants\. .*Merging is paused/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
  });
});
