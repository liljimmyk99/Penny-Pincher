/**
 * Admin panel · Back up now (#308): the backup is saved to the folder, the
 * panel shows where it is on the server and the scp line, the progress stream
 * ends with `finished`, and the file downloads, still encrypted.
 */
import { readFile } from "node:fs/promises";
import { expect, signIn, test } from "../support/fixtures";
import { Api, createAccount } from "../support/stack";

// e2e/compose.yml: BACKUP_DIR=/backups, BACKUP_HOST_DIR=/srv/penny-pincher/backups, BACKUP_SSH_HOST=macmini, no S3.
const HOST_PATH = /^\/srv\/penny-pincher\/backups\/manual\/penny-pincher-\d{8}T\d{6}Z-manual\.sqlite\.age$/;

test("Back up now shows progress, then where the file was saved and an scp line, and the file downloads encrypted", async ({ page }) => {
  const admin = createAccount("admin", { role: "admin" });
  await signIn(page, admin, "/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Admin dashboard" })).toBeVisible();

  await page.getByRole("button", { name: "Back up now" }).click();
  // A small database backs up in well under a second, so either the progress
  // panel or the result may be the first thing seen; the result must follow.
  await expect(page.getByRole("region", { name: "Backup progress" }).or(page.getByRole("region", { name: "Backup result" }))).toBeVisible();
  const result = page.getByRole("region", { name: "Backup result" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result).toContainText("Saved to");
  await expect(result).toContainText(/\/srv\/penny-pincher\/backups\/manual\/penny-pincher-.*-manual\.sqlite\.age/);
  await expect(result).toContainText(/scp macmini:'\/srv\/penny-pincher\/backups\/manual\/.*' \./);
  await expect(result.getByRole("button", { name: "Copy: Saved to" })).toBeVisible();
  await expect(result.getByRole("button", { name: "Copy: Copy it to your computer" })).toBeVisible();

  // The stored backup carries its location; the stream for it ends at once with `finished`.
  const api = await Api.as(admin);
  const list = (await (await api.raw("GET", "/v1/admin/backups")).json()) as {
    items: { id: string; kind: string; status: string; location: string | null; host_path: string | null; copy_command: string | null; error_message: string | null }[];
  };
  const done = list.items.find((b) => b.kind === "manual" && b.status === "succeeded");
  expect(done).toBeDefined();
  expect(done!.location).toMatch(/^\/backups\/manual\/penny-pincher-.*-manual\.sqlite\.age$/);
  expect(done!.host_path).toMatch(HOST_PATH);
  expect(done!.copy_command).toBe(`scp macmini:'${done!.host_path}' .`);
  const events = await api.raw("GET", `/v1/admin/backups/${done!.id}/events`);
  expect(events.status()).toBe(200);
  expect(events.headers()["content-type"]).toContain("text/event-stream");
  expect(await events.text()).toMatch(/event: finished\ndata: .*"status":"succeeded"/);
  expect((await api.raw("GET", "/v1/admin/backups/run-999999/events")).status()).toBe(404);

  // Download reads the file from the folder; it is the age-encrypted file, never plaintext.
  const row = page.getByRole("button", { name: /^Download manual backup from / }).first();
  const [download] = await Promise.all([page.waitForEvent("download"), row.click()]);
  const bytes = await readFile((await download.path())!);
  expect(bytes.subarray(0, 21).toString()).toBe("age-encryption.org/v1");
  expect(bytes.includes(Buffer.from("SQLite format 3"))).toBe(false);
});

test("a member can't follow backup progress", async () => {
  const member = createAccount("member");
  const api = await Api.as(member);
  expect((await api.raw("GET", "/v1/admin/backups/run-1/events")).status()).toBe(403);
});
