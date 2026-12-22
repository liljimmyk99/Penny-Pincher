import { QueryClient } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiProvider, createApiClient, type Schemas } from "../../api";
import { AdminSection } from "./AdminSection";
import { BackupsSection } from "./BackupsSection";
import { formatBytes, formatUptime } from "./format";
import { Toaster } from "../../components/ui/sonner";

const stamp = "2026-11-01T10:00:00Z";

/**
 * A finished, successful backup as the API returns it.
 * @param id - Its id.
 * @param kind - Weekly, monthly or manual.
 * @param extra - Fields to change.
 * @returns The backup.
 */
function backup(
  id: string,
  kind: Schemas["Backup"]["kind"],
  extra: Partial<Schemas["Backup"]> = {},
): Schemas["Backup"] {
  return {
    id,
    kind,
    status: "succeeded",
    started_at: stamp,
    finished_at: stamp,
    size_bytes: 2048,
    error_message: null,
    location: null,
    host_path: null,
    copy_command: null,
    verification: null,
    phase: null,
    bytes_done: null,
    bytes_total: null,
    duration_ms: null,
    ...extra,
  };
}

const status: Schemas["AdminStatus"] = {
  version: "1.2.3",
  started_at: stamp,
  uptime_seconds: 90061,
  database: { size_bytes: 1536, last_write_at: stamp },
  backups: {
    schedule: "Weekly on Sundays, monthly on the 1st",
    retention: { weekly: 8, monthly: 12 },
    last_run: backup("1", "weekly"),
    next_weekly_at: "2026-11-08T03:00:00Z",
    next_monthly_at: "2026-12-01T03:00:00Z",
  },
};

/**
 * An event stream response that sends a ping and the frames, then closes.
 * @param frames - Each event's name and data.
 * @returns The response.
 */
function sse(...frames: [string, unknown][]) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(": ping\n\n"));
        for (const [event, data] of frames)
          c.enqueue(
            enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        c.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

/**
 * A stream that sends its frames and then stays open.
 * @param frames - Each event's name and data.
 * @returns The response.
 */
function openSse(...frames: [string, unknown][]) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const [event, data] of frames)
          c.enqueue(
            enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

/**
 * Renders the admin section and the backups section with a fake API and no users.
 * @param items - The backups listed; starting one adds to them.
 * @param overrides - Other answers: the status, a download, an event stream per backup id, or the
 *   whole list.
 * @returns The calls so far, each as method and path, and a user to act with.
 */
function renderPage(
  items: Schemas["Backup"][],
  overrides: {
    status?: Schemas["AdminStatus"];
    download?: Response;
    events?: (id: string) => Response;
    list?: () => Schemas["Backup"][];
  } = {},
) {
  const calls: string[] = [];
  const fetch = (async (req: Request) => {
    const { pathname } = new URL(req.url);
    calls.push(`${req.method} ${pathname}`);
    if (pathname === "/v1/admin/users") return Response.json({ items: [] });
    if (pathname === "/v1/admin/status")
      return Response.json(overrides.status ?? status);
    if (req.method === "POST" && pathname === "/v1/admin/backups") {
      const started = backup("9", "manual", {
        status: "running",
        finished_at: null,
        size_bytes: null,
      });
      items = [started, ...items];
      return Response.json(started, { status: 202 });
    }
    if (pathname === "/v1/admin/backups")
      return Response.json({ items: overrides.list?.() ?? items });
    if (pathname.endsWith("/events")) {
      const id = pathname.split("/")[4];
      return overrides.events?.(id) ?? new Response(null, { status: 500 });
    }
    if (pathname.endsWith("/download"))
      return overrides.download ?? new Response("x", { status: 200 });
    return Response.json(
      { error: { code: "not_found", message: "no" } },
      { status: 404 },
    );
  }) as unknown as typeof globalThis.fetch;
  const api = createApiClient({
    getToken: () => "t",
    baseUrl: "http://api.test",
    fetch,
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <ApiProvider client={api} queryClient={queryClient}>
      <AdminSection />
      <BackupsSection />
      <Toaster />
    </ApiProvider>,
  );
  return { calls, user: userEvent.setup() };
}

describe("Admin and Backups sections", () => {
  it("shows the status tiles", async () => {
    renderPage([backup("1", "weekly")]);
    const tiles = await screen.findByRole("region", { name: "App status" });
    expect(within(tiles).getByText("1.2.3")).toBeInTheDocument();
    expect(within(tiles).getByText("1d 1h")).toBeInTheDocument();
    expect(within(tiles).getByText("1.5 KB")).toBeInTheDocument();
    expect(within(tiles).getByText("Weekly · Succeeded")).toBeInTheDocument();
  });

  it("lists backups with Download only for succeeded ones", async () => {
    renderPage([
      backup("3", "manual", {
        status: "failed",
        size_bytes: null,
        error_message: "bucket unreachable",
      }),
      backup("2", "monthly"),
      backup("1", "weekly"),
    ]);
    const table = await screen.findByRole("table", {
      name: /backup snapshots/i,
    });
    expect(
      within(table).getAllByRole("button", { name: /download/i }),
    ).toHaveLength(2);
    expect(within(table).getByText("bucket unreachable")).toBeInTheDocument();
  });

  it("says whether each backup passed its check", async () => {
    renderPage([
      backup("3", "manual", { status: "failed", verification: "failed" }),
      backup("2", "monthly", { verification: "verified" }),
      backup("1", "weekly"),
    ]);
    const table = await screen.findByRole("table", {
      name: /backup snapshots/i,
    });
    for (const label of ["Check failed", "Verified", "Not checked"])
      expect(within(table).getByText(label)).toBeInTheDocument();
  });

  it("starts a backup and confirms with a toast", async () => {
    const { calls, user } = renderPage([backup("1", "weekly")]);
    await user.click(
      await screen.findByRole("button", { name: "Back up now" }),
    );
    await waitFor(() => expect(calls).toContain("POST /v1/admin/backups"));
    expect(await screen.findByText("Backup started")).toBeInTheDocument();
  });

  /**
   * A manual backup that is still running.
   * @param extra - Fields to change.
   * @returns The backup.
   */
  const running = (extra: Partial<Schemas["Backup"]> = {}) =>
    backup("run-1", "manual", {
      status: "running",
      finished_at: null,
      size_bytes: null,
      ...extra,
    });
  /**
   * The same backup once finished, with its stored id and location.
   * @param extra - Fields to change.
   * @returns The backup.
   */
  const done = (extra: Partial<Schemas["Backup"]> = {}) =>
    backup("manual-20261101", "manual", {
      location: "/backups/manual/pp.sqlite.age",
      host_path: "/srv/pp/backups/manual/pp.sqlite.age",
      copy_command: "scp host:/srv/pp/backups/manual/pp.sqlite.age .",
      duration_ms: 65000,
      ...extra,
    });

  it("shows the running step and bar from streamed events, picking up a running backup on load", async () => {
    renderPage([running(), backup("1", "weekly")], {
      events: () =>
        openSse([
          "progress",
          running({ phase: "encrypt", bytes_done: 1024, bytes_total: 4096 }),
        ]),
    });
    const panel = await screen.findByRole("region", {
      name: "Backup progress",
    });
    expect(await within(panel).findByText("Encrypting…")).toBeInTheDocument();
    const bar = within(panel).getByRole("progressbar", { name: "Encrypting" });
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(within(panel).getByText("1.0 KB of 4.0 KB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Backing up…" })).toBeDisabled();
  });

  it("shows an indeterminate bar without a total", async () => {
    renderPage([running()], {
      events: () => openSse(["progress", running({ phase: "snapshot" })]),
    });
    const bar = await screen.findByRole("progressbar", {
      name: "Taking a snapshot",
    });
    expect(bar).not.toHaveAttribute("aria-valuenow");
  });

  it("counts the elapsed time up every second", async () => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      now: new Date("2026-11-01T10:00:05Z"),
    });
    try {
      renderPage([running()], {
        events: () => openSse(["progress", running({ phase: "snapshot" })]),
      });
      const panel = await screen.findByRole("region", {
        name: "Backup progress",
      });
      expect(within(panel).getByText("0:05")).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(within(panel).getByText("0:08")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("after Back up now, shows where it was saved and the scp line, each with a copy button", async () => {
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    const { user } = renderPage([backup("1", "weekly")], {
      events: (id) => {
        expect(id).toBe("9");
        return sse(
          ["progress", running({ id: "9", phase: "save" })],
          ["finished", done()],
        );
      },
    });
    await user.click(
      await screen.findByRole("button", { name: "Back up now" }),
    );
    const result = await screen.findByRole("region", { name: "Backup result" });
    expect(
      within(result).getByText("Backup finished in 1:05"),
    ).toBeInTheDocument();
    expect(
      within(result).getByText("/srv/pp/backups/manual/pp.sqlite.age"),
    ).toBeInTheDocument();
    expect(
      within(result).getByText(
        "scp host:/srv/pp/backups/manual/pp.sqlite.age .",
      ),
    ).toBeInTheDocument();
    expect(
      within(result).queryByText(/inside the API container/),
    ).not.toBeInTheDocument();
    await user.click(
      within(result).getByRole("button", { name: "Copy: Saved to" }),
    );
    expect(writeText).toHaveBeenLastCalledWith(
      "/srv/pp/backups/manual/pp.sqlite.age",
    );
    await user.click(
      within(result).getByRole("button", {
        name: "Copy: Copy it to your computer",
      }),
    );
    expect(writeText).toHaveBeenLastCalledWith(
      "scp host:/srv/pp/backups/manual/pp.sqlite.age .",
    );
    expect(await screen.findByText("Backup finished")).toBeInTheDocument();
  });

  it("shows the container path with a note, and no scp line, without host settings", async () => {
    renderPage([running()], {
      events: () =>
        sse(["finished", done({ host_path: null, copy_command: null })]),
    });
    const result = await screen.findByRole("region", { name: "Backup result" });
    expect(
      within(result).getByText("/backups/manual/pp.sqlite.age"),
    ).toBeInTheDocument();
    expect(
      within(result).getByText(/inside the API container/),
    ).toBeInTheDocument();
    expect(
      within(result).queryByText("Copy it to your computer"),
    ).not.toBeInTheDocument();
  });

  it("falls back to the list when the stream drops", async () => {
    let calls = 0;
    renderPage([], {
      // Drops after one progress event, before `finished`.
      events: () => sse(["progress", running({ phase: "encrypt" })]),
      // Running at first; the refetch after the drop finds it finished under its stored id.
      list: () => (calls++ === 0 ? [running()] : [done()]),
    });
    const result = await screen.findByRole("region", { name: "Backup result" });
    expect(
      within(result).getByText("/srv/pp/backups/manual/pp.sqlite.age"),
    ).toBeInTheDocument();
    // The table shows the stored backup with its location.
    const table = screen.getByRole("table", { name: /backup snapshots/i });
    expect(
      within(table).getByText("Location: /srv/pp/backups/manual/pp.sqlite.age"),
    ).toBeInTheDocument();
  });

  it("shows the failure message", async () => {
    renderPage([running()], {
      events: () =>
        sse([
          "finished",
          backup("run-1", "manual", {
            status: "failed",
            size_bytes: null,
            error_message: "disk full",
          }),
        ]),
    });
    const result = await screen.findByRole("alert");
    expect(within(result).getByText("Backup failed")).toBeInTheDocument();
    expect(within(result).getByText("disk full")).toBeInTheDocument();
  });

  it("has no Firebase link or sign-in provider tile", async () => {
    renderPage([]);
    await screen.findByRole("region", { name: "App status" });
    expect(screen.queryByText(/firebase/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /console/i }),
    ).not.toBeInTheDocument();
  });
});

describe("format", () => {
  it("formats sizes and uptime", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(20 * 1024 * 1024)).toBe("20 MB");
    expect(formatUptime(42)).toBe("42s");
    expect(formatUptime(3700)).toBe("1h 1m");
  });
});

describe("Accounts", () => {
  /**
   * An account as the admin list returns it. Only id "1" has been active and has its own password.
   * @param id - Its id.
   * @param username - Its username; the email is made from it.
   * @param role - Its role.
   * @returns The account.
   */
  const user = (
    id: string,
    username: string,
    role: Schemas["AdminUser"]["role"] = "member",
  ): Schemas["AdminUser"] => ({
    id,
    username,
    email: `${username}@example.com`,
    display_name: null,
    role,
    must_change_password: id !== "1",
    created_at: stamp,
    last_active_at: id === "1" ? stamp : null,
  });

  /**
   * Renders the same two sections with one admin account, "root".
   * @param post - Answers Add user from the request's body. When it succeeds the user joins the
   *   list.
   * @param reset - Answers Reset password from the request's body.
   * @returns The bodies posted, the resets asked for, and a user to act with.
   */
  function renderUsers(
    post: (body: unknown) => Response,
    reset: (body: unknown) => Response = () =>
      new Response(null, { status: 204 }),
  ) {
    const resets: { path: string; body: unknown }[] = [];
    let items = [user("1", "root", "admin")];
    const bodies: unknown[] = [];
    const fetch = (async (req: Request) => {
      const { pathname } = new URL(req.url);
      if (pathname === "/v1/admin/status") return Response.json(status);
      if (pathname === "/v1/admin/backups") return Response.json({ items: [] });
      if (pathname === "/v1/admin/users" && req.method === "POST") {
        const body = await req.json();
        bodies.push(body);
        const res = post(body);
        if (res.ok) items = [...items, user("2", body.username)];
        return res;
      }
      if (
        /^\/v1\/admin\/users\/[^/]+\/password$/.test(pathname) &&
        req.method === "POST"
      ) {
        const body = await req.json();
        resets.push({ path: pathname, body });
        return reset(body);
      }
      if (pathname === "/v1/admin/users") return Response.json({ items });
      return Response.json(
        { error: { code: "not_found", message: "no" } },
        { status: 404 },
      );
    }) as unknown as typeof globalThis.fetch;
    const api = createApiClient({
      getToken: () => "t",
      baseUrl: "http://api.test",
      fetch,
    });
    render(
      <ApiProvider
        client={api}
        queryClient={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <AdminSection />
        <BackupsSection />
        <Toaster />
      </ApiProvider>,
    );
    return { bodies, resets, user: userEvent.setup() };
  }

  it("lists users and adds one with an initial password", async () => {
    const { bodies, user: u } = renderUsers((body) =>
      Response.json(body, { status: 201 }),
    );
    expect(await screen.findByText("root")).toBeInTheDocument();
    expect(screen.getByText("Set by user")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Last active" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Never")).not.toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.type(within(dialog).getByLabelText("Username"), " newbie ");
    await u.type(
      within(dialog).getByLabelText("Initial password"),
      "a-long-initial-password",
    );
    expect(
      within(dialog).getByRole("checkbox", {
        name: "Ask them to choose their own password",
      }),
    ).toBeChecked();
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));

    const details = await screen.findByRole("dialog", {
      name: "Sign-in details",
    });
    expect(
      within(details).getByText("a-long-initial-password"),
    ).toBeInTheDocument();
    expect(
      within(details).getByText("They choose a new password"),
    ).toBeInTheDocument();
    await u.click(within(details).getByRole("button", { name: "Done" }));

    expect(
      screen.queryByText("a-long-initial-password"),
    ).not.toBeInTheDocument();
    expect(await screen.findByText("newbie")).toBeInTheDocument();
    expect(screen.getByText("User added")).toBeInTheDocument();
    expect(screen.getByText("Must change at sign-in")).toBeInTheDocument();
    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(bodies).toEqual([
      {
        username: "newbie",
        password: "a-long-initial-password",
        must_change_password: true,
        email: null,
        display_name: null,
        role: "member",
      },
    ]);
  });

  it("requires a username and a long password, and shows a taken username", async () => {
    const { bodies, user: u } = renderUsers(() =>
      Response.json(
        {
          error: {
            code: "user_exists",
            message: "That username is already taken.",
          },
        },
        { status: 409 },
      ),
    );
    await u.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    expect(
      within(dialog).getByText(/Use 3–32 letters/, {
        selector: "[data-slot=field-error]",
      }),
    ).toBeInTheDocument();
    await u.type(within(dialog).getByLabelText("Username"), "root");
    await u.type(within(dialog).getByLabelText("Initial password"), "short");
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    expect(
      within(dialog).getByText("Use at least 12 characters."),
    ).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await u.type(
      within(dialog).getByLabelText("Initial password"),
      "-now-long-enough",
    );
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    expect(
      await within(dialog).findByText("That username is already taken."),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Username")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("generates a password of at least 12 characters", async () => {
    const { user: u } = renderUsers(() => Response.json({}, { status: 201 }));
    await u.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.click(within(dialog).getByRole("button", { name: "Generate" }));
    expect(
      (within(dialog).getByLabelText("Initial password") as HTMLInputElement)
        .value.length,
    ).toBeGreaterThanOrEqual(12);
  });

  it("shows a weak_password error on the password field", async () => {
    const { user: u } = renderUsers(() =>
      Response.json(
        {
          error: {
            code: "weak_password",
            message: "Too weak.",
            details: [{ field: "password", issue: "Too weak." }],
          },
        },
        { status: 400 },
      ),
    );
    await u.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.type(within(dialog).getByLabelText("Username"), "newbie");
    await u.type(
      within(dialog).getByLabelText("Initial password"),
      "a-long-initial-password",
    );
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    expect(await within(dialog).findByText("Too weak.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Initial password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("copies the sign-in details", async () => {
    const { user: u } = renderUsers((body) =>
      Response.json(body, { status: 201 }),
    );
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    await u.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.type(within(dialog).getByLabelText("Username"), "newbie");
    await u.type(
      within(dialog).getByLabelText("Initial password"),
      "a-long-initial-password",
    );
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    const details = await screen.findByRole("dialog", {
      name: "Sign-in details",
    });
    await u.click(
      within(details).getByRole("button", { name: "Copy sign-in details" }),
    );
    expect(writeText).toHaveBeenCalledWith(
      [
        "Your Penny Pincher sign-in",
        `Sign in at: ${window.location.origin}`,
        "Username: newbie",
        "Temporary password: a-long-initial-password",
        "You'll choose your own password when you first sign in.",
      ].join("\n"),
    );
    const toast = await screen.findByText("Sign-in details copied");
    expect(toast).not.toHaveTextContent("a-long-initial-password");
  });

  it("says so in a toast when copying fails", async () => {
    const { user: u } = renderUsers((body) =>
      Response.json(body, { status: 201 }),
    );
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("denied"),
    );
    await u.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.type(within(dialog).getByLabelText("Username"), "newbie");
    await u.type(
      within(dialog).getByLabelText("Initial password"),
      "a-long-initial-password",
    );
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    const details = await screen.findByRole("dialog", {
      name: "Sign-in details",
    });
    await u.click(
      within(details).getByRole("button", { name: "Copy sign-in details" }),
    );
    expect(await screen.findByText(/Couldn't copy/)).toBeInTheDocument();
  });

  it("never writes a generated password to storage or the address", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { user: u } = renderUsers((body) =>
      Response.json(body, { status: 201 }),
    );
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await u.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = await screen.findByRole("dialog", { name: "Add user" });
    await u.type(within(dialog).getByLabelText("Username"), "newbie");
    await u.click(within(dialog).getByRole("button", { name: "Generate" }));
    const password = (
      within(dialog).getByLabelText("Initial password") as HTMLInputElement
    ).value;
    await u.click(within(dialog).getByRole("button", { name: "Add user" }));
    const details = await screen.findByRole("dialog", {
      name: "Sign-in details",
    });
    expect(details).toHaveTextContent(password);
    await u.click(
      within(details).getByRole("button", { name: "Copy sign-in details" }),
    );
    await screen.findByText("Sign-in details copied");

    for (const [, value] of setItem.mock.calls)
      expect(value).not.toContain(password);
    expect(window.location.href).not.toContain(password);
    expect(Object.values(window.sessionStorage)).not.toContain(password);
    setItem.mockRestore();
  });

  it("resets a password and shows the details once", async () => {
    const { resets, user: u } = renderUsers(() =>
      Response.json({}, { status: 201 }),
    );
    await u.click(
      await screen.findByRole("button", { name: "Reset password for root" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: /Set a new password for root/,
    });
    expect(
      within(dialog).getByText(/signed out on every device/),
    ).toBeInTheDocument();
    await u.type(within(dialog).getByLabelText("New password"), "short");
    await u.click(
      within(dialog).getByRole("button", { name: "Reset password" }),
    );
    expect(
      within(dialog).getByText("Use at least 12 characters."),
    ).toBeInTheDocument();
    expect(resets).toHaveLength(0);

    await u.type(
      within(dialog).getByLabelText("New password"),
      "-now-long-enough",
    );
    await u.click(
      within(dialog).getByRole("button", { name: "Reset password" }),
    );
    const details = await screen.findByRole("dialog", {
      name: "Sign-in details",
    });
    expect(
      within(details).getByText(
        "Password reset. root was signed out everywhere.",
      ),
    ).toBeInTheDocument();
    expect(
      within(details).getByText("short-now-long-enough"),
    ).toBeInTheDocument();
    expect(resets).toEqual([
      {
        path: "/v1/admin/users/1/password",
        body: { password: "short-now-long-enough", must_change_password: true },
      },
    ]);
    await u.click(within(details).getByRole("button", { name: "Done" }));
    expect(screen.queryByText("short-now-long-enough")).not.toBeInTheDocument();
  });
});
