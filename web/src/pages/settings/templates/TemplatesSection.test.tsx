import { screen, waitFor, within } from "@testing-library/react";
import type { Schemas } from "../../../api";
import { conflict, renderSection } from "../../../test/renderSection";
import { TemplatesSection } from "./TemplatesSection";

type Summary = Schemas["TemplateSummary"];

/**
 * A template as the list returns it, not the default.
 * @param id - Its id.
 * @param name - Its name.
 * @param extra - Fields to change.
 * @returns The template.
 */
const template = (id: string, name: string, extra: Partial<Summary> = {}): Summary => ({
  id,
  name,
  is_default: false,
  expense_item_count: 3,
  income_item_count: 1,
  created_at: "2026-01-02T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
  ...extra,
});

/**
 * An in-memory API for the template routes.
 * @param start - The templates to start with.
 * @param options - `restore: "expired"` refuses every restore.
 * @returns A handler for `renderSection`.
 */
function templatesBackend(start: Summary[], { restore = "ok" }: { restore?: "ok" | "expired" } = {}) {
  let list = [...start];
  const deleted = new Map<string, Summary>();
  return async (req: Request, url: URL) => {
    if (url.pathname === "/v1/templates" && req.method === "GET") return Response.json({ items: list });
    const [, , , id, action] = url.pathname.split("/");
    if (action === "duplicate") {
      const source = list.find((t) => t.id === id);
      if (!source) return undefined;
      const copy = { ...source, id: `${id}-copy`, name: `${source.name} copy`, is_default: false };
      list = [...list, copy];
      return Response.json({ id: copy.id, name: copy.name, is_default: false, expense_items: [], income_items: [] }, { status: 201 });
    }
    if (action === "restore") {
      if (restore === "expired") return conflict("restore_expired", "This template can no longer be restored.");
      const t = deleted.get(id)!;
      list = [...list, t];
      return Response.json({ id: t.id, name: t.name, is_default: t.is_default, expense_items: [], income_items: [] });
    }
    if (req.method === "DELETE") {
      deleted.set(id, list.find((t) => t.id === id)!);
      list = list.filter((t) => t.id !== id);
      return new Response(null, { status: 204 });
    }
    if (req.method === "PATCH") {
      const body = (await req.json()) as Schemas["TemplateUpdate"];
      if (body.name && list.some((t) => t.id !== id && t.name === body.name)) {
        return conflict("name_taken", "You already have a template with that name.");
      }
      list = list.map((t) =>
        t.id === id ? { ...t, ...body, is_default: body.is_default ?? t.is_default } : body.is_default ? { ...t, is_default: false } : t,
      );
      return Response.json(list.find((t) => t.id === id));
    }
    return undefined;
  };
}

/**
 * The templates table.
 * @returns The element.
 */
const table = () => screen.getByRole("table", { name: "Month templates" });
/**
 * A template's row by the start of its name.
 * @param name - How the name starts.
 * @returns The row.
 */
const row = (name: string) => within(table()).getByRole("rowheader", { name: new RegExp(`^${name}`) }).closest("tr")!;

describe("Settings › Templates", () => {
  it("lists templates with items, last edited and the default", async () => {
    renderSection(
      <TemplatesSection />,
      templatesBackend([template("1", "Standard month", { is_default: true }), template("2", "Lean month")]),
    );
    await screen.findByRole("table", { name: "Month templates" });
    expect(row("Standard month")).toHaveTextContent("Default");
    expect(row("Standard month")).toHaveTextContent("3 expenses · 1 income");
    expect(row("Standard month")).toHaveTextContent("03/04/2026");
    expect(within(row("Standard month")).queryByRole("button", { name: /Set .* as default/ })).not.toBeInTheDocument();
  });

  it("sets another template as the default", async () => {
    const { calls, user } = renderSection(
      <TemplatesSection />,
      templatesBackend([template("1", "Standard month", { is_default: true }), template("2", "Lean month")]),
    );
    await screen.findByRole("table", { name: "Month templates" });
    await user.click(screen.getByRole("button", { name: "Set Lean month as default" }));
    expect(await screen.findByText("“Lean month” is now the default template")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ is_default: true });
    await waitFor(() => expect(row("Lean month")).toHaveTextContent("Default"));
    expect(row("Standard month")).not.toHaveTextContent("Default");
  });

  it("duplicates from the list", async () => {
    const { calls, user } = renderSection(<TemplatesSection />, templatesBackend([template("1", "Standard month", { is_default: true })]));
    await screen.findByRole("table", { name: "Month templates" });
    await user.click(screen.getByRole("button", { name: "Duplicate Standard month" }));
    expect(await screen.findByText("Duplicated “Standard month” as “Standard month copy”")).toBeInTheDocument();
    await waitFor(() => expect(row("Standard month copy")).not.toHaveTextContent("Default"));
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/templates/1/duplicate")).toBe(true);
  });

  it("duplicates from the detail view and opens the copy", async () => {
    const { user } = renderSection(<TemplatesSection />, templatesBackend([template("1", "Standard month")]));
    await user.click(await screen.findByRole("button", { name: "Standard month" }));
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(await screen.findByRole("heading", { name: "Standard month copy" })).toBeInTheDocument();
  });

  it("says when a duplicate fails", async () => {
    const list = templatesBackend([template("1", "Standard month")]);
    const { user } = renderSection(<TemplatesSection />, async (req, url) =>
      url.pathname.endsWith("/duplicate") ? conflict("not_found", "Not found.") : list(req, url),
    );
    await user.click(await screen.findByRole("button", { name: "Duplicate Standard month" }));
    expect(await screen.findByText(/^Couldn’t duplicate “Standard month”\./)).toBeInTheDocument();
  });

  it("deletes at once and Undo restores it", async () => {
    const { calls, user } = renderSection(
      <TemplatesSection />,
      templatesBackend([template("1", "Standard month", { is_default: true }), template("2", "Lean month")]),
    );
    await screen.findByRole("table", { name: "Month templates" });
    await user.click(screen.getByRole("button", { name: "Delete Lean month" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Template “Lean month” deleted")).toBeInTheDocument();
    await waitFor(() => expect(within(table()).queryByText("Lean month")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Template “Lean month” restored")).toBeInTheDocument();
    await waitFor(() => expect(row("Lean month")).toBeInTheDocument());
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/templates/2/restore")).toBe(true);
  });

  it("says when Undo is too late", async () => {
    const { user } = renderSection(
      <TemplatesSection />,
      templatesBackend([template("1", "Standard month", { is_default: true }), template("2", "Lean month")], {
        restore: "expired",
      }),
    );
    await screen.findByRole("table", { name: "Month templates" });
    await user.click(screen.getByRole("button", { name: "Delete Lean month" }));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Couldn’t restore “Lean month”. This template can no longer be restored.")).toBeInTheDocument();
  });
});
