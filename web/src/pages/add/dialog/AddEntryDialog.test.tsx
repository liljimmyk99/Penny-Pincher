import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ApiProvider, createApiClient } from "../../../api";
import { AddEntryDialog } from "./AddEntryDialog";

const stamp = "2020-01-01T00:00:00Z";
/**
 * A category as the API returns it.
 * @param id - Its id, also used as its sort order.
 * @param name - Its name.
 * @returns The category.
 */
const cat = (id: string, name: string) => ({ id, name, color: null, is_saving: false, is_protected: false, sort_order: Number(id), created_at: stamp, updated_at: stamp });
/**
 * An income source as the API returns it.
 * @param id - Its id, also used as its sort order.
 * @param name - Its name.
 * @returns The source.
 */
const src = (id: string, name: string) => ({ id, name, is_protected: false, has_entries: false, sort_order: Number(id), created_at: stamp, updated_at: stamp });

/**
 * Opens the dialog for March 2020 with a fake API that knows one merchant, "Cinema".
 * @returns The entries posted, the close spy and a user to act with.
 */
function setup() {
  const posts: { path: string; body: { items: Record<string, unknown>[] } & Record<string, unknown> }[] = [];
  const fetch = vi.fn(async (req: Request) => {
    const { pathname } = new URL(req.url);
    if (req.method === "GET" && pathname === "/v1/categories") return Response.json({ items: [cat("1", "Food"), cat("2", "Fun")] });
    if (req.method === "GET" && pathname === "/v1/income-sources") return Response.json({ items: [src("1", "Job")] });
    if (req.method === "GET" && pathname === "/v1/merchants")
      return Response.json({
        items: new URL(req.url).searchParams.get("q")?.toLowerCase().startsWith("cine")
          ? [{ id: "m1", name: "Cinema", entry_count: 3, top_category_id: "2" }]
          : [],
        next_cursor: null,
      });
    if (req.method === "GET") return Response.json({ items: [], next_cursor: null });
    posts.push({ path: pathname, body: (await req.json()) as never });
    return Response.json({ items: [] }, { status: 201 });
  });
  const client = createApiClient({ baseUrl: "http://api.test", getToken: () => "tok", fetch: fetch as unknown as typeof globalThis.fetch });
  const onClose = vi.fn();
  render(
    <ApiProvider client={client} queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AddEntryDialog month="2020-03" onClose={onClose} />
      </MemoryRouter>
    </ApiProvider>,
  );
  return { posts, onClose, user: userEvent.setup() };
}

/**
 * The expense form's amount field.
 * @returns The element.
 */
const amount = () => screen.getByLabelText("Amount") as HTMLInputElement;

test("Save posts one expense and closes", async () => {
  const { posts, onClose, user } = setup();
  await screen.findByRole("dialog");
  await user.type(amount(), "12.50");
  await user.type(screen.getByRole("combobox", { name: "Merchant" }), "Corner Cafe");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(posts[0].path).toBe("/v1/expenses/batch");
  expect(posts[0].body.items).toEqual([
    expect.objectContaining({ amount_cents: 1250, merchant_name: "Corner Cafe", category_id: "1", date: "2020-03-01", confirmed: true }),
  ]);
});

test("Save and add another keeps the dialog, date and category and clears the rest", async () => {
  const { posts, onClose, user } = setup();
  await screen.findByRole("dialog");
  await user.type(amount(), "5");
  await user.type(screen.getByRole("combobox", { name: "Merchant" }), "Shop");
  await user.click(screen.getByRole("button", { name: "Save and add another" }));
  await screen.findByText(/Saved Shop/);
  expect(posts).toHaveLength(1);
  expect(onClose).not.toHaveBeenCalled();
  expect(amount()).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "Merchant" })).toHaveValue("");
  expect(screen.getByLabelText("Date")).toHaveValue("2020-03-01");
  expect(amount()).toHaveFocus();
});

test.each([
  ["picking", async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("option", { name: /^Cinema.*Fun · 3 entries$/ }));
  }],
  ["typing", async (user: ReturnType<typeof userEvent.setup>) => user.tab()],
])("%s a known merchant pre-fills its usual category", async (_, finish) => {
  setup();
  await screen.findByRole("dialog");
  const category = screen.getByRole("combobox", { name: "Category" });
  await waitFor(() => expect(category).toHaveTextContent("Food"));
  await userEvent.type(screen.getByRole("combobox", { name: "Merchant" }), "cinema");
  await finish(userEvent.setup());
  await waitFor(() => expect(category).toHaveTextContent("Fun"));
});

test("a refund is saved negative", async () => {
  const { posts, user } = setup();
  await screen.findByRole("dialog");
  await user.type(amount(), "9");
  await user.type(screen.getByRole("combobox", { name: "Merchant" }), "Shop");
  await user.click(screen.getByRole("switch", { name: "This is a refund" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].body.items[0].amount_cents).toBe(-900);
});

test("an empty form shows errors and posts nothing", async () => {
  const { posts, user } = setup();
  await screen.findByRole("dialog");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Enter an amount.")).toBeInTheDocument();
  expect(posts).toHaveLength(0);
});

test("income saves", async () => {
  const { posts, onClose, user } = setup();
  await screen.findByRole("dialog");
  await user.click(screen.getByRole("radio", { name: "Income" }));
  await user.type(await screen.findByLabelText("Gross"), "1000");
  await user.type(screen.getByLabelText("Gross taxable"), "900");
  await user.type(screen.getByLabelText("Net"), "700");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(posts[0].path).toBe("/v1/income-entries");
  expect(posts[0].body).toMatchObject({ gross_cents: 100000, gross_taxable_cents: 90000, net_cents: 70000, income_source_id: "1" });
});
