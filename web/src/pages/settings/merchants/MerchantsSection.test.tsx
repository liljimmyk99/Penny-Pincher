import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { DEFAULT_PREFERENCES, type Schemas } from "../../../api";
import { conflict, renderSection } from "../../../test/renderSection";
import { MerchantsSection } from "./MerchantsSection";

type Merchant = Schemas["Merchant"];

/**
 * An in-memory API for the merchant routes. Deleting a merchant named "Raced" is refused as if it
 * had just been used.
 * @param start - The merchants.
 * @param pairs - The suggested pairs, as ids.
 * @param undoError - Makes undoing a merge a 409 with this code and message.
 * @returns A handler for `renderSection`.
 */
function merchantsBackend(start: Merchant[], pairs: [string, string][] = [], undoError?: [string, string]) {
  let merchants = [...start];
  let beforeMerge = merchants;
  let open = [...pairs];
  return async (req: Request, url: URL) => {
    if (url.pathname === "/v1/expenses") return Response.json({ items: [], next_cursor: null });
    if (url.pathname === "/v1/categories") return Response.json({ items: [] });
    if (url.pathname === "/v1/me/preferences") return Response.json(DEFAULT_PREFERENCES);
    if (url.pathname === "/v1/merchants/suggestions") {
      const items = open
        .map((ids) => ({ merchants: merchants.filter((m) => ids.includes(m.id)) }))
        .filter((s) => s.merchants.length === 2);
      return Response.json({ items });
    }
    if (url.pathname === "/v1/merchants/suggestions/dismiss") {
      const { merchant_ids } = (await req.json()) as Schemas["MerchantSuggestionDismiss"];
      open = open.filter((ids) => !ids.every((id) => merchant_ids.includes(id)));
      return new Response(null, { status: 204 });
    }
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
      beforeMerge = merchants;
      merchants = merchants.filter((m) => !ids.slice(1).includes(m.id)).map((m) => (m.id === kept.id ? kept : m));
      return Response.json({ merchant: kept, entries_changed: changed, saved_trends_changed: 0, undo_id: "1" });
    }
    if (url.pathname === "/v1/merchants/merges/1/undo") {
      if (undoError) return conflict(...undoError);
      merchants = beforeMerge;
      return Response.json({ entries_changed: 17, saved_trends_changed: 0 });
    }
    if (url.pathname.startsWith("/v1/merchants/") && req.method === "DELETE") {
      const id = url.pathname.split("/").pop()!;
      const m = merchants.find((x) => x.id === id);
      if (!m) return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
      if ((m.entry_count ?? 0) + (m.template_item_count ?? 0) > 0 || m.name === "Raced") {
        return conflict("merchant_in_use", "Entries or template items use this merchant.");
      }
      merchants = merchants.filter((x) => x.id !== id);
      return new Response(null, { status: 204 });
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

/**
 * The merchants list.
 * @returns The element.
 */
const list = () => screen.getByRole("list", { name: "Merchants" });
/**
 * A merchant's row by its exact name.
 * @param name - The merchant's name.
 * @returns The element.
 */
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
    const listCall = calls.find((c) => c.path === "/v1/merchants")!;
    expect(listCall.search).toContain("include_counts=true");
    expect(listCall.search).toContain("match=contains");
    expect(screen.queryByRole("region", { name: "Similar names" })).not.toBeInTheDocument();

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

  it("merges into a new name, keeping the busiest merchant", async () => {
    const { calls, user } = renderSection(<MerchantsSection />, merchantsBackend(sample));
    await screen.findByRole("list", { name: "Merchants" });
    await user.click(screen.getByRole("checkbox", { name: "CORNER STORE" }));
    await user.click(screen.getByRole("checkbox", { name: "Corner Store" }));
    await user.click(screen.getByRole("button", { name: "Merge 2" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Merge 2 merchants" });
    const field = within(dialog).getByRole("textbox", { name: "New merchant name" });
    expect(field).toBeDisabled();

    await user.click(within(dialog).getByRole("radio", { name: "A new name" }));
    expect(within(dialog).getByRole("status")).toHaveTextContent("Enter the name to keep.");
    expect(within(dialog).getByRole("button", { name: "Merge" })).toBeDisabled();

    await user.type(field, "  Corner Shop ");
    expect(within(dialog).getByRole("status")).toHaveTextContent("will change to “Corner Shop”.");
    await user.click(within(dialog).getByRole("button", { name: "Merge" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(calls.find((c) => c.path === "/v1/merchants/merge")!.body).toEqual({ ids: ["1", "2"], name: "Corner Shop" });
  });

  it("merges or dismisses suggested pairs, hiding the card when none are left", async () => {
    const { calls, user } = renderSection(
      <MerchantsSection />,
      merchantsBackend(sample, [
        ["1", "2"],
        ["1", "3"],
      ]),
    );
    const card = await screen.findByRole("region", { name: "Similar names" });
    expect(card).toHaveTextContent("Similar names found in your history: 2 pairs.");

    await user.click(within(card).getByRole("button", { name: "Dismiss Corner Store and Corner Store #812" }));
    await waitFor(() => expect(card).toHaveTextContent("1 pair."));
    expect(calls.find((c) => c.path === "/v1/merchants/suggestions/dismiss")!.body).toEqual({
      merchant_ids: ["1", "3"],
    });

    await user.click(within(card).getByRole("button", { name: "Merge Corner Store and CORNER STORE" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Merge 2 merchants" });
    await user.click(within(dialog).getByRole("button", { name: "Merge" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Similar names" })).not.toBeInTheDocument());
    expect(calls.find((c) => c.path === "/v1/merchants/merge")!.body).toEqual({ ids: ["1", "2"], name: "Corner Store" });
  });

  /**
   * Merges the suggested pair through the dialog and waits for the toast.
   * @param user - The user to act as.
   */
  async function mergeSuggested(user: ReturnType<typeof renderSection>["user"]) {
    await user.click(await screen.findByRole("button", { name: "Merge Corner Store and CORNER STORE" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Merge" }));
    expect(await screen.findByText("Merged 2 merchants into “Corner Store”. 12 entries changed.")).toBeInTheDocument();
  }

  it("Undo after a merge brings the merchants and suggestion back, even after leaving the screen", async () => {
    /**
     * The section with a button that unmounts it, as leaving the screen does.
     * @returns The two.
     */
    function Screen() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button onClick={() => setOpen(!open)}>navigate</button>
          {open && <MerchantsSection />}
        </>
      );
    }
    const { calls, queryClient, user } = renderSection(<Screen />, merchantsBackend(sample, [["1", "2"]]));
    await mergeSuggested(user);
    await user.click(screen.getByRole("button", { name: "navigate" }));
    queryClient.setQueryData(["expenses", "month", "2026-03"], { items: [] });
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Merge undone. 17 entries moved back.")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/merchants/merges/1/undo")).toBe(true);
    expect(queryClient.getQueryState(["expenses", "month", "2026-03"])?.isInvalidated).toBe(true);
    await user.click(screen.getByRole("button", { name: "navigate" }));
    await screen.findByRole("region", { name: "Similar names" });
    await waitFor(() => expect(within(list()).getAllByRole("listitem")).toHaveLength(4));
  });

  it.each([
    ["not_latest_batch", "Undo the newer merge first."],
    ["restore_expired", "This merge can no longer be undone."],
    ["name_taken", "A merchant with one of the old names exists now. Rename it and try again."],
  ])("says why undoing a merge failed (%s)", async (code, message) => {
    const { user } = renderSection(<MerchantsSection />, merchantsBackend(sample, [["1", "2"]], [code, message]));
    await mergeSuggested(user);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText(`Couldn’t undo the merge into “Corner Store”. ${message}`)).toBeInTheDocument();
  });

  it("renames a merchant in the edit dialog and explains a taken name", async () => {
    const { user } = renderSection(<MerchantsSection />, merchantsBackend(sample));
    await screen.findByRole("list", { name: "Merchants" });

    await user.click(screen.getByRole("button", { name: "Edit Bakery" }));
    const field = screen.getByRole("textbox", { name: "Merchant name" });
    await user.clear(field);
    await user.type(field, "corner store{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("A merchant with that name already exists.");

    await user.clear(field);
    await user.type(field, "Village Bakery{Enter}");
    expect(await screen.findByRole("dialog", { name: "Edit “Village Bakery”" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit Village Bakery" })).toHaveFocus());
  });

  it("sorts by entries, fewest first, or by name, and remembers the choice", async () => {
    window.sessionStorage.clear();
    const ties: Merchant[] = [
      { id: "1", name: "Busy", entry_count: 9 },
      { id: "2", name: "zoo", entry_count: 2 },
      { id: "3", name: "Apple", entry_count: 2 },
    ];
    /**
     * The merchants' names in the order shown.
     * @returns The names.
     */
    const names = () => within(list()).getAllByRole("checkbox").map((c) => (c as HTMLElement).id);
    const { user } = renderSection(<MerchantsSection />, merchantsBackend(ties));
    await screen.findByRole("list", { name: "Merchants" });
    expect(names()).toEqual(["merchant-3", "merchant-2", "merchant-1"]);

    /**
     * Picks an order in the sort menu.
     * @param name - The option.
     */
    const pick = async (name: string) => {
      await user.click(screen.getByRole("combobox", { name: "Sort" }));
      await user.click(await screen.findByRole("option", { name }));
    };
    await pick("Entries: largest first");
    expect(names()).toEqual(["merchant-1", "merchant-3", "merchant-2"]);
    await pick("Name: Z–A");
    expect(names()).toEqual(["merchant-2", "merchant-1", "merchant-3"]);

    cleanup();
    renderSection(<MerchantsSection />, merchantsBackend(ties));
    await screen.findByRole("list", { name: "Merchants" });
    expect(names()).toEqual(["merchant-2", "merchant-1", "merchant-3"]);
    window.sessionStorage.clear();
  });

  it("deletes an unused merchant after a confirm and refreshes the list", async () => {
    const unused: Merchant[] = [...sample, { id: "5", name: "Old Kiosk", entry_count: 0, template_item_count: 0, saved_trend_count: 0 }];
    const { calls, queryClient, user } = renderSection(<MerchantsSection />, merchantsBackend(unused));
    queryClient.setQueryData(["expenses", "month", "2026-03"], { items: [] });
    await screen.findByRole("list", { name: "Merchants" });

    const del = screen.getByRole("button", { name: "Delete Old Kiosk" });
    expect(del).not.toHaveAttribute("aria-disabled");
    await user.click(del);
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “Old Kiosk”?" });
    expect(dialog).not.toHaveTextContent("saved trend");
    await user.click(within(dialog).getByRole("button", { name: "Delete merchant" }));

    expect(await screen.findByText("Deleted “Old Kiosk”")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/v1/merchants/5")).toBe(true);
    expect(queryClient.getQueryState(["expenses", "month", "2026-03"])?.isInvalidated).toBe(true);
    await waitFor(() => expect(screen.queryByText("Old Kiosk")).not.toBeInTheDocument());
  });

  it("says how many saved trends go with the merchant", async () => {
    const { user } = renderSection(
      <MerchantsSection />,
      merchantsBackend([{ id: "9", name: "Old Kiosk", entry_count: 0, template_item_count: 0, saved_trend_count: 2 }]),
    );
    await user.click(await screen.findByRole("button", { name: "Delete Old Kiosk" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “Old Kiosk”?" });
    expect(dialog).toHaveTextContent("2 saved trends for this merchant will also be removed.");
  });

  it("disables delete for a merchant in use, saying why", async () => {
    const { calls, user } = renderSection(
      <MerchantsSection />,
      merchantsBackend([
        { id: "1", name: "Corner Store", entry_count: 3, template_item_count: 1 },
        { id: "2", name: "Rent Co", entry_count: 0, template_item_count: 1 },
      ]),
    );
    await screen.findByRole("list", { name: "Merchants" });
    const del = screen.getByRole("button", { name: "Delete Corner Store" });
    expect(del).toHaveAttribute("aria-disabled", "true");
    expect(del).toHaveAccessibleDescription(
      "Used by 3 entries and 1 template item, so it can't be deleted. Merge it into another merchant or rename it instead.",
    );
    expect(screen.getByRole("button", { name: "Delete Rent Co" })).toHaveAccessibleDescription(/^Used by 1 template item,/);
    await user.click(del);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("explains a merchant that came into use before the delete", async () => {
    const { user } = renderSection(
      <MerchantsSection />,
      merchantsBackend([{ id: "7", name: "Raced", entry_count: 0, template_item_count: 0 }]),
    );
    await user.click(await screen.findByRole("button", { name: "Delete Raced" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete merchant" }));
    expect(await within(dialog).findByText(/now use this merchant, so it can't be deleted/)).toBeInTheDocument();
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
