/**
 * The pieces of the e2e stack (compose.yml) that tests drive directly: the
 * API's `user add` CLI (how accounts are made, with test-generated passwords),
 * an API client for arranging and checking data, and a database tool for the
 * one thing no route can do (ageing a session past its 30 days).
 */
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, request, type APIRequestContext } from "@playwright/test";

export const BASE_URL = "https://localhost:18443";
const E2E_DIR = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * `docker compose ...` for this stack (project pp-e2e).
 * @param args - The arguments after `docker compose`.
 * @returns What it printed on stdout. It throws when the command fails.
 */
export function compose(...args: string[]): string {
  return composeWithInput(undefined, ...args);
}

/**
 * Like `compose`, with `input` on the command's stdin.
 * @param input - The text for stdin; undefined gives it none.
 * @param args - The arguments after `docker compose`.
 * @returns What it printed on stdout. It throws when the command fails.
 */
export function composeWithInput(input: string | undefined, ...args: string[]): string {
  return execFileSync("docker", ["compose", ...args], {
    cwd: E2E_DIR,
    encoding: "utf8",
    input,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
}

export interface TestAccount {
  username: string;
  password: string;
  email?: string;
  name?: string;
}

/**
 * A fresh username, unique per call: `label-xxxxxxxx`.
 * @param label - The part before the dash.
 * @returns The username.
 */
export function newUsername(label = "user"): string {
  return `${label}-${randomUUID().slice(0, 8)}`;
}

/**
 * A generated test password (never a real one), well over the 12-character minimum.
 * @returns The password.
 */
export function newPassword(): string {
  return `pw-${randomBytes(12).toString("base64url")}`;
}

export interface AccountOptions {
  role?: "admin" | "member";
  /** `--must-change`: they choose their own password at first sign-in. */
  mustChange?: boolean;
  email?: string;
  name?: string;
}

/**
 * Adds a user with the real admin CLI, `api user add`, the way the first admin
 * is made. The password goes in on stdin, as the CLI reads it when not on a terminal.
 * Throws with the CLI's message (for example "is already taken") on failure.
 * @param account - The username and password.
 * @param opts - The role (member by default) and the other options.
 */
export function addUser(account: Pick<TestAccount, "username" | "password">, opts: AccountOptions = {}): void {
  const args = ["exec", "-T", "api", "/api", "user", "add", "--username", account.username, "--role", opts.role ?? "member"];
  if (opts.email) args.push("--email", opts.email);
  if (opts.name) args.push("--name", opts.name);
  if (opts.mustChange) args.push("--must-change");
  try {
    composeWithInput(`${account.password}\n`, ...args);
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr ?? "";
    throw new Error(`api user add ${account.username} failed: ${stderr.trim() || String(err)}`);
  }
}

/**
 * A new user with a generated username and test password, added with the CLI.
 * @param label - The start of the username.
 * @param opts - The role (member by default) and the other options.
 * @returns The account, with its password in plain text for signing in.
 */
export function createAccount(label = "user", opts: AccountOptions = {}): TestAccount {
  const account: TestAccount = { username: newUsername(label), password: newPassword(), email: opts.email, name: opts.name };
  addUser(account, opts);
  return account;
}

export interface LoginResult {
  token: string;
  must_change_password: boolean;
}

/**
 * `POST /v1/auth/login`, as is: the response, for checking refusals.
 * @param username - The username.
 * @param password - The password.
 * @returns The status, headers and JSON body (null when it isn't JSON).
 */
export async function login(username: string, password: string) {
  const ctx = await request.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
  try {
    const res = await ctx.post("/v1/auth/login", { data: { username, password } });
    return { status: res.status(), headers: res.headers(), body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } finally {
    await ctx.dispose();
  }
}

/**
 * Signs in and throws when it is refused.
 * @param account - Who signs in.
 * @returns The session token.
 */
async function token(account: Pick<TestAccount, "username" | "password">): Promise<string> {
  const res = await login(account.username, account.password);
  if (res.status !== 200) throw new Error(`sign-in as ${account.username} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as unknown as LoginResult).token;
}

/**
 * Moves a session's start back by `days` in the database, through the
 * compose `dbtool` service (Node's built-in SQLite on the API's volume, while
 * the API keeps running; WAL allows the second writer). Sessions are found by
 * the SHA-256 of their token, as the API stores them.
 * @param sessionToken - The session's token. It throws when no session has it.
 * @param days - How many days before now the session starts.
 */
export function ageSession(sessionToken: string, days: number): void {
  const out = compose(
    "run", "--rm", "-T", "-e", `TOKEN=${sessionToken}`, "-e", `DAYS=${days}`, "dbtool", "node", "-e",
    `const { DatabaseSync } = require("node:sqlite");
     const { createHash } = require("node:crypto");
     const db = new DatabaseSync("/data/spend.db");
     db.exec("PRAGMA busy_timeout = 5000");
     const hash = createHash("sha256").update(process.env.TOKEN).digest();
     const r = db.prepare("UPDATE sessions SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?) WHERE token_hash = ?")
       .run("-" + process.env.DAYS + " days", hash);
     console.log(r.changes);`,
  );
  if (out.trim().split("\n").pop() !== "1") throw new Error(`expected to age one session, got: ${out}`);
}

/* ---- API ---------------------------------------------------------------- */

export interface Category { id: string; name: string; color: string; is_saving: boolean; is_protected: boolean; sort_order: number }
export interface IncomeSource { id: string; name: string; is_protected: boolean }
export interface Merchant { id: string; name: string }
export interface Expense {
  id: string;
  date: string;
  amount_cents: number;
  category_id: string;
  merchant: Merchant;
  note: string | null;
  refunded_expense_id: string | null;
  refunded_total_cents: number;
  confirmed?: boolean;
  import_id?: string | null;
}
export interface IncomeEntry { id: string; date: string; income_source_id: string; gross_cents: number; gross_taxable_cents: number; net_cents: number; note: string | null }

export interface ImportRecord { id: string; file_name: string; status: string }

/**
 * The entries of a list answer.
 * @param body - The answer: an array, or an object with `items`.
 * @returns The entries.
 */
const items = <T>(body: unknown): T[] => (Array.isArray(body) ? body : (body as { items: T[] }).items);

/** The API as one signed-in user, for arranging data and checking what was saved. */
export class Api {
  /**
   * Use `Api.as` or `Api.withToken` instead.
   * @param ctx - The request context that carries the session token.
   */
  private constructor(private readonly ctx: APIRequestContext) {}

  /**
   * Signs in with the account's password (its own session, separate from any browser's).
   * @param account - Who signs in. It throws when the sign-in is refused.
   * @returns The API; call `dispose` when done.
   */
  static async as(account: Pick<TestAccount, "username" | "password">): Promise<Api> {
    return Api.withToken(await token(account));
  }

  /**
   * The API as whoever holds this session token.
   * @param sessionToken - The token. It isn't checked here.
   * @returns The API; call `dispose` when done.
   */
  static async withToken(sessionToken: string): Promise<Api> {
    const ctx = await request.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: { authorization: `Bearer ${sessionToken}` },
    });
    return new Api(ctx);
  }

  /**
   * One request, with no retry on 429 (for checking the rate limits themselves).
   * @param method - The HTTP method.
   * @param path - The path, from `/v1`.
   * @param data - The JSON body, if any.
   * @returns The response, whatever its status.
   */
  async once(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, data?: unknown) {
    return this.ctx.fetch(path, { method, data });
  }

  /**
   * Like any well-behaved client, waits for Retry-After and tries again on 429 (#106).
   * @param method - The HTTP method.
   * @param path - The path, from `/v1`.
   * @param data - The JSON body, if any.
   * @returns The response, whatever its status; a 429 only after ten retries.
   */
  async raw(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, data?: unknown) {
    for (let attempt = 0; ; attempt++) {
      const res = await this.ctx.fetch(path, { method, data });
      if (res.status() !== 429 || attempt >= 10) return res;
      const wait = Number(res.headers()["retry-after"]) || 1;
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }

  /**
   * One request that must succeed. It throws with the answer's text otherwise.
   * @param method - The HTTP method.
   * @param path - The path, from `/v1`.
   * @param data - The JSON body, if any.
   * @returns The answer's body; undefined for a 204.
   */
  private async json<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, data?: unknown): Promise<T> {
    const res = await this.raw(method, path, data);
    if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()} ${await res.text()}`);
    return res.status() === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  /**
   * The user's categories.
   * @returns The list.
   */
  async categories() { return items<Category>(await this.json("GET", "/v1/categories")); }
  /**
   * A category by its exact name. It throws when there is none.
   * @param name - The category's name.
   * @returns The category.
   */
  async category(name: string) {
    const c = (await this.categories()).find((x) => x.name === name);
    if (!c) throw new Error(`no category ${name}`);
    return c;
  }
  /**
   * The user's income sources.
   * @returns The list.
   */
  async sources() { return items<IncomeSource>(await this.json("GET", "/v1/income-sources")); }
  /**
   * Adds an income source.
   * @param name - Its name.
   * @returns The source.
   */
  async createSource(name: string) { return this.json<IncomeSource>("POST", "/v1/income-sources", { name }); }
  /**
   * The user's merchants, the first 200.
   * @returns The list.
   */
  async merchants() { return items<Merchant>(await this.json("GET", "/v1/merchants?limit=200")); }
  /**
   * A month's expenses and refunds, the first 200.
   * @param month - `YYYY-MM`.
   * @returns The list.
   */
  async expenses(month: string) { return items<Expense>(await this.json("GET", `/v1/expenses?month=${month}&limit=200`)); }
  /**
   * One expense or refund.
   * @param id - Its id.
   * @returns The expense.
   */
  async expense(id: string) { return this.json<Expense>("GET", `/v1/expenses/${id}`); }
  /**
   * The user's import history.
   * @returns The list.
   */
  async imports() { return items<ImportRecord>(await this.json("GET", "/v1/imports")); }
  /**
   * A month's income entries, the first 200.
   * @param month - `YYYY-MM`.
   * @returns The list.
   */
  async income(month: string) { return items<IncomeEntry>(await this.json("GET", `/v1/income-entries?month=${month}&limit=200`)); }

  /**
   * Adds an expense, or a refund when the amount is negative.
   * @param e - The entry: amounts in integer cents, the category by name, and a merchant name that
   *   is matched or created.
   * @returns The saved expense.
   */
  async createExpense(e: { date: string; amount_cents: number; category: string; merchant: string; note?: string; refunded_expense_id?: string }) {
    const category = await this.category(e.category);
    return this.json<Expense>("POST", "/v1/expenses", {
      date: e.date,
      amount_cents: e.amount_cents,
      category_id: category.id,
      merchant_name: e.merchant,
      note: e.note ?? null,
      ...(e.refunded_expense_id ? { refunded_expense_id: e.refunded_expense_id } : {}),
    });
  }

  /**
   * Adds an income entry.
   * @param e - The entry, with its amounts in integer cents.
   * @returns The saved entry.
   */
  async createIncome(e: { date: string; source: IncomeSource; gross: number; taxable: number; net: number; note?: string }) {
    return this.json<IncomeEntry>("POST", "/v1/income-entries", {
      date: e.date,
      income_source_id: e.source.id,
      gross_cents: e.gross,
      gross_taxable_cents: e.taxable,
      net_cents: e.net,
      note: e.note ?? null,
    });
  }

  /**
   * Uploads a file and leaves the import in review (not started), for the review screens.
   * @param file - The workbook, as `asFile` makes it.
   * @returns The import.
   */
  async uploadImport(file: { name: string; mimeType: string; buffer: Buffer }) {
    const uploaded = await this.ctx.fetch("/v1/imports", { method: "POST", multipart: { file } });
    if (!uploaded.ok()) throw new Error(`POST /v1/imports: ${uploaded.status()} ${await uploaded.text()}`);
    return (await uploaded.json()) as ImportRecord;
  }

  /**
   * Uploads a workbook, starts the import and waits for it to finish: a finished import to arrange,
   * without driving the Import screen (import.spec does that). It fails when the import isn't
   * completed within 30 seconds.
   * @param file - The workbook, as `asFile` makes it.
   * @returns The finished import.
   */
  async importFile(file: { name: string; mimeType: string; buffer: Buffer }) {
    const uploaded = await this.ctx.fetch("/v1/imports", { method: "POST", multipart: { file } });
    if (!uploaded.ok()) throw new Error(`POST /v1/imports: ${uploaded.status()} ${await uploaded.text()}`);
    const { id } = (await uploaded.json()) as ImportRecord;
    await this.json("POST", `/v1/imports/${id}/start`);
    await expect
      .poll(async () => (await this.json<ImportRecord>("GET", `/v1/imports/${id}`)).status, { timeout: 30_000 })
      .toBe("completed");
    return this.json<ImportRecord>("GET", `/v1/imports/${id}`);
  }

  /** Closes the request context. The session itself stays signed in. */
  async dispose() { await this.ctx.dispose(); }
}
