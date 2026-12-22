# Backups and restore runbook

Policy: AGENTS.md §8 and the backup decisions of 2026-11-06 and 2026-12-14 (#308). Snapshots are SQLite `VACUUM INTO` copies, encrypted with [age](https://age-encryption.org), stored in a folder on the server's encrypted volume (`BACKUP_DIR`, #308). An S3-compatible bucket can be added as an extra copy, but isn't required. The server holds only the **public** key, so it can never read past backups.

## Quick reference

**Back up now** (manual snapshot, goes to `manual/` in the folder):

```bash
docker compose exec api /api backup now
```

**Restore** (on a machine with your private key and the downloaded `.sqlite.age` file):

```bash
api backup restore --in <snapshot>.sqlite.age --identity backup-key.txt --out restored.db
```

Then swap `restored.db` in for `spend.db` with the API stopped. Full steps are below.

| Prefix     | When (UTC)                         | Kept     |
|------------|------------------------------------|----------|
| `weekly/`  | Sundays, from 03:00                | last 8   |
| `monthly/` | the 1st, from 03:00                | last 12  |
| `manual/`  | `api backup now` / admin "Back up now" | not pruned |

The API checks every 15 minutes whether a weekly or monthly snapshot is due and decides from the folder's contents and the stored check results, so a restart never skips or doubles a run. A failed run is retried at the next check, until the end of that day (UTC), unless its file was saved and Verified: if only the S3 upload or the pruning failed, the day's backup counts as taken, the S3 copy of that snapshot stays missing (or bad), and pruning is tried again with the next backup of that kind. Names look like `weekly/penny-pincher-20261108T030000Z-weekly.sqlite.age`.

## Verification

Every run checks its own snapshot (#354):

1. `PRAGMA integrity_check` on the plaintext copy, before encryption. A failure saves nothing.
2. The encrypted file's SHA-256 is taken, and the saved file (and the S3 copy, if set) is read back and compared.

Either failure fails the run before any good backup is pruned, and a weekly or monthly one is taken again about 15 minutes later. Each new failed file replaces that day's earlier failed one, so at most one per kind and day is left. The admin panel shows **Verified**, **Check failed** or **Not checked** (backups made before this check). The last file that failed stays on disk for inspection, can't be downloaded from the panel and doesn't count toward retention; an S3-only mismatch fails the run but leaves the folder file Verified. Results are kept in the database, not beside the files, so a restored database shows the newest snapshots as Not checked. Files are not rechecked later.

## One-time setup

1. Install age (`brew install age`) and, **on your own machine, not the server**, run `age-keygen -o backup-key.txt`. It prints the public key (`age1...`).
2. Store `backup-key.txt` offline (password manager and a second copy). Without it backups cannot be opened; anyone who has it can read every backup.
3. On the server, create the folder on the encrypted volume, and (optional) a group whose members may copy backups without `sudo`:

```bash
sudo groupadd --system pp-backups        # note its GID: getent group pp-backups
sudo usermod -aG pp-backups "$USER"      # each SSH user who copies backups
sudo install -d -o 65532 -g pp-backups -m 0750 /srv/penny-pincher/backups
```

4. In `.env` set `BACKUP_AGE_RECIPIENT` (the public key), `BACKUP_DIR=/backups`, `BACKUP_HOST_DIR=/srv/penny-pincher/backups`, `BACKUP_SSH_HOST` (the name you `ssh` to, e.g. `macmini`) and `BACKUP_GROUP_GID` (the group's GID), then restart the API. Without `BACKUP_GROUP_GID` the files are `0600` and copying them needs `sudo`. The API refuses to start if `BACKUP_DIR` isn't writable. The log line "backups are not configured" disappears.
5. Optional extra copy in S3 (future option): also set the `BACKUP_S3_*` values (see `.env.example`). Each backup then gets an `upload` step after the local save.
6. Take a first snapshot to check the setup:

```bash
docker compose exec api /api backup now
```

## Restore

Do this on a machine that has the private key. The API container does not need to be involved.

1. Get the snapshot. After "Back up now" the admin panel shows its path on the server and an `scp` line to copy (for example `scp macmini:/srv/penny-pincher/backups/manual/penny-pincher-20261213T101500Z-manual.sqlite.age .`). "Download" in the panel works too. It is the encrypted `.sqlite.age` file.
2. Decrypt into a new database file and verify it:

```bash
api backup restore --in penny-pincher-20261108T030000Z-weekly.sqlite.age --identity backup-key.txt --out restored.db
```

   The command refuses to overwrite an existing file, and runs `PRAGMA integrity_check` before reporting success. (Without the `api` binary: `age -d -i backup-key.txt -o restored.db <file>`.)
3. **Replacing production:** stop the API, move the old `spend.db` and its `-wal`/`-shm` files aside, copy `restored.db` in as `spend.db` (in production `/srv/penny-pincher/data`, elsewhere the `api-data` volume; owned by uid 65532), start the API. Migrations run on startup, so a snapshot from an older version is upgraded.
4. **Scratch check (no downtime):** run a throwaway API against the copy: `DB_PATH=./restored.db PORT=8081 api`, sign in to it with an existing user's password, and confirm the same data appears. Passwords and sessions are restored with the data, so a password changed after the snapshot was taken is back to its old value.

## Restore drill

Required by AGENTS.md §8. Last recorded: 2026-11-06, on a scratch directory with a snapshot taken by the backup service (`internal/backup` tests cover the same path in CI):

- Snapshot encrypted and written; `api backup restore` decrypted it, `integrity_check` passed, and the users and categories in the restored file matched the source.
- Restoring over an existing file was refused; a wrong key failed to decrypt.

**On the server:** repeat it with a snapshot from the real server, and note the date here. No run is recorded.

**Folder drill (#308):** `scp` a snapshot off the Mac mini as a user in the backup group (no `sudo`), restore it with `api backup restore`, and note the date and result here. No run is recorded.
