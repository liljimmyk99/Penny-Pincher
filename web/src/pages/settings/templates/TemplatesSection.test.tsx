import { screen, waitFor, within } from "@testing-library/react";
import type { Schemas } from "../../../api";
import { conflict, renderSection } from "../../../test/renderSection";
import { TemplatesSection } from "./TemplatesSection";

type Summary = Schemas["TemplateSummary"];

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

function templatesBackend(start: Summary[], { restore = "ok" }: { restore?: "ok" | "expired" } = {}) {
  let list = [...start];
  const deleted = new Map<string, Summary>();
  return async (req: Request, url: URL) => {
    if (url.pathname === "/v1/templates" && req.method === "GET") return Response.json({ items: list });
    const [, , , id, action] = url.pathname.split("/");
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

const table = () => screen.getByRole("table", { name: "Month templates" });
const row = (name: string) => within(table()).getByRole("rowheader", { name: new RegExp(`^${name}`) }).closest("tr")!;

describe("Settings › Templates", () => {
  it("lists templates with items, last edited and the default", async () => {
    renderSection(
      <TemplatesSection />,
      templatesBackend([template("1", "Standard month", { is_default: true }), template("2", "Lean month")]),
    );
    await screen.findByRole("table", { name: "Month templates" });
    expect(row("Standard month")).toHaveTextContent("Default");
    expect(row("Standard month")).toHaveTextContent("4");
    expect(row("Standard month")).toHaveTextContent("03/04/2026");
    expect(within(row("Standard month")).queryByRole("button", { name: /Set .* as default/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open template editor" })).toHaveAttribute("href", "/templates");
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

  it("renames in place and explains a taken name", async () => {
    const { user } = renderSection(
      <TemplatesSection />,
      templatesBackend([template("1", "Standard month", { is_default: true }), template("2", "Lean month")]),
    );
    await screen.findByRole("table", { name: "Month templates" });
    await user.click(screen.getByRole("button", { name: "Rename Lean month" }));
    const field = screen.getByRole("textbox", { name: "Template name" });
    await user.clear(field);
    await user.type(field, "Standard month{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("You already have a template with that name.");
    await user.clear(field);
    await user.type(field, "Holiday month{Enter}");
    await waitFor(() => expect(row("Holiday month")).toBeInTheDocument());
  });
});
