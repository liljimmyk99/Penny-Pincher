import { screen, waitFor, within } from "@testing-library/react";
import type { Schemas } from "../../../api";
import { renderSection, type Handler } from "../../../test/renderSection";
import { DangerZone } from "./DangerZone";
import { DataSection } from "./DataSection";
import { ImportHistory } from "../../import/ImportHistory";
import { ExportCard } from "./ExportCard";

/**
 * A finished import as the history lists it.
 * @param extra - Fields to change.
 * @returns The summary.
 */
const imp = (extra: Partial<Schemas["ImportSummary"]>): Schemas["ImportSummary"] =>
  ({
    id: "1",
    file_name: "budget.xlsx",
    status: "completed",
    entries_imported: 1214,
    created_at: "2026-12-03T15:00:00Z",
    first_month: "2025-01",
    last_month: "2026-11",
    ...extra,
  }) as Schemas["ImportSummary"];

describe("Settings › Data", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  it("exports the chosen format and year", async () => {
    const year = new Date().getFullYear();
    const { calls, user } = renderSection(
      <ExportCard />,
      () => new Response("x", { headers: { "Content-Disposition": 'attachment; filename="export.xlsx"' } }),
    );
    expect(screen.getByRole("radio", { name: /CSV/ })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: /Excel/ }));
    await user.click(screen.getByRole("combobox", { name: "Range" }));
    await user.click(screen.getByRole("option", { name: String(year - 1) }));
    await user.click(screen.getByRole("button", { name: "Export Excel" }));

    expect(await screen.findByText("Downloaded export.xlsx")).toBeInTheDocument();
    expect(calls[0].path).toBe("/v1/export");
    const params = new URLSearchParams(calls[0].search);
    expect(Object.fromEntries(params)).toEqual({ format: "xlsx", from: `${year - 1}-01-01`, to: `${year - 1}-12-31` });
  });

  it("exports everything by default and checks a custom range", async () => {
    const { calls, user } = renderSection(
      <ExportCard />,
      () => new Response("x", { headers: { "Content-Disposition": 'attachment; filename="export.zip"' } }),
    );
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    await screen.findByText("Downloaded export.zip");
    expect(Object.fromEntries(new URLSearchParams(calls[0].search))).toEqual({ format: "csv" });

    await user.click(screen.getByRole("combobox", { name: "Range" }));
    await user.click(screen.getByRole("option", { name: "Custom range…" }));
    await user.type(screen.getByLabelText("From"), "2026-05-01");
    await user.type(screen.getByLabelText("To"), "2026-04-01");
    expect(screen.getByText("“From” must be on or before “To”.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("shows the server's export error", async () => {
    const { user } = renderSection(<ExportCard />, () =>
      Response.json({ error: { code: "rate_limited", message: "Slow down" } }, { status: 429 }),
    );
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("has no import card or history: those are on the Import screen", async () => {
    const { calls } = renderSection(<DataSection />, () => undefined);
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Import" })).toHaveAttribute("href", "/import");
    expect(screen.queryByRole("link", { name: "Upload file" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Import history" })).not.toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("lists imports and undoes a batch after confirming", async () => {
    let status: Schemas["ImportSummary"]["status"] = "completed";
    /**
     * A fake API with one import that can be undone.
     * @param _req - Not used.
     * @param url - The request's URL.
     * @returns The answer, or undefined for any other route.
     */
    const handler: Handler = (_req, url) => {
      if (url.pathname === "/v1/imports") return Response.json({ items: [imp({ status })] });
      if (url.pathname === "/v1/imports/1/undo") {
        status = "undone";
        return Response.json({ ...imp({ status }) });
      }
      return undefined;
    };
    const { calls, user } = renderSection(<ImportHistory />, handler);
    const table = await screen.findByRole("table", { name: "Recent imports" });
    const row = within(table).getByRole("row", { name: /budget\.xlsx/ });
    expect(row).toHaveTextContent("1,214");
    expect(row).toHaveTextContent("Completed");

    await user.click(within(row).getByRole("button", { name: "Undo import budget.xlsx" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Undo this import?" });
    expect(dialog).toHaveAccessibleDescription(
      "This removes all 1,214 entries added from budget.xlsx on 12/03/2026. Entries you added by hand stay.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Undo import" }));
    expect(await screen.findByText("Import of budget.xlsx undone")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/imports/1/undo")).toBe(true);
    await waitFor(() => expect(within(table).getByRole("row", { name: /budget\.xlsx/ })).toHaveTextContent("Undone"));
  });

  it("shows the empty and error import history", async () => {
    renderSection(<ImportHistory />, (_req, url) =>
      url.pathname === "/v1/imports" ? Response.json({ items: [imp({ status: "review" })] }) : undefined,
    );
    expect(await screen.findByText("No imports yet")).toBeInTheDocument();
  });

  it("explains a failed import history load", async () => {
    renderSection(<ImportHistory />, (_req, url) =>
      url.pathname === "/v1/imports"
        ? Response.json({ error: { code: "internal", message: "Server error." } }, { status: 500 })
        : undefined,
    );
    expect(await screen.findByText(/Couldn’t load import history\. Past imports are still in your data\./)).toBeInTheDocument();
  });
});

describe("Settings › Data › Danger zone", () => {
  const deleted: Schemas["DeleteAllDataResult"] = {
    expenses: 12,
    income_entries: 3,
    templates: 1,
    merchants: 0,
    saved_trends: 0,
    imports: 0,
  };

  it("deletes everything only once DELETE is typed", async () => {
    const { calls, queryClient, user } = renderSection(<DangerZone />, (req, url) =>
      url.pathname === "/v1/me/data" && req.method === "DELETE" ? Response.json(deleted) : undefined,
    );
    queryClient.setQueryData(["expenses", "month", "2026-03"], { items: [] });
    await user.click(screen.getByRole("button", { name: "Delete all data" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete all data?" });
    const confirm = within(dialog).getByRole("button", { name: "Delete everything" });
    expect(confirm).toBeDisabled();

    const field = within(dialog).getByRole("textbox", { name: "Type DELETE to confirm" });
    await user.type(field, "delete");
    expect(confirm).toBeDisabled();
    await user.clear(field);
    await user.type(field, "DELETE");
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(await screen.findByText("Deleted 12 expenses, 3 income entries and 1 template.")).toBeInTheDocument();
    expect(calls).toEqual([{ method: "DELETE", path: "/v1/me/data", search: "", body: { confirm: "DELETE" } }]);
    expect(queryClient.getQueryState(["expenses", "month", "2026-03"])?.isInvalidated).toBe(true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("explains that a running import blocks it", async () => {
    const { user } = renderSection(<DangerZone />, () =>
      Response.json({ error: { code: "import_in_progress", message: "An import is running." } }, { status: 409 }),
    );
    await user.click(screen.getByRole("button", { name: "Delete all data" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByRole("textbox", { name: "Type DELETE to confirm" }), "DELETE{Enter}");
    expect(await within(dialog).findByText("An import is running. Cancel it or wait for it to finish, then try again.")).toBeInTheDocument();
  });
});
