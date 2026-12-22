# Encryption at rest and in transit

Policy: AGENTS.md §8 and the 2026-11-06 encryption decision. Why the shared-host layout looks the way it does: `docs/shared-host.md`. Do the server setup below **before** the app first runs on a server.

## What is covered

**In transit**

| Hop | How |
|---|---|
| Browser / Mac app → Caddy | HTTPS with a Let's Encrypt certificate, or one from Caddy's internal CA on a home-LAN host. Plain HTTP is redirected to HTTPS, and HSTS (`max-age` one year) stops browsers from trying HTTP again. |
| Caddy → `api` / `web` containers | Plain HTTP on Docker's internal network, inside the same host. Those ports are `expose`d only, never published. |
| API → backup bucket (optional S3 copy) | HTTPS. The API refuses `BACKUP_S3_INSECURE=1` unless `APP_TEST_MODE=1`, which only the e2e stack sets. Snapshots are also `age`-encrypted before upload. |
| Backup download from the admin panel | HTTPS, and the file is still `age`-encrypted. |

**At rest**

| Data | How |
|---|---|
| SQLite database, `-wal` / `-shm` files | Encrypted LUKS volume at `/srv`, in `/srv/penny-pincher/data` (below). |
| Caddy's certificates and its internal CA keys | The same volume, in `/srv/penny-pincher/caddy`. |
| `.env`, and the Tailscale certificate folder (`TLS_DIR`) on a tailnet host | The same volume. The checkout's `.env` is a symlink to `/srv/penny-pincher/.env`. |
| Container logs and image layers | Docker's default data-root on the OS disk, **not encrypted**. They hold no financial data: the API logs only ids, IPs and paths, and Caddy's access log drops query strings, tokens, cookies and the Referer (`docs/security.md`). |
| The code checkout (`/opt/stacks/penny-pincher`) | The OS disk. It is the public repo plus the `.env` symlink; nothing secret. |
| Plaintext snapshot during a backup | `tmpfs` (memory only) at the API's `/tmp`, so it never touches disk. |
| Backup snapshots | `age`-encrypted to a public key, in `/srv/penny-pincher/backups` on the encrypted volume (#308); see `docs/backups.md`. |

**What this protects, and what it doesn't.** LUKS protects the data when the server is off or the disk is removed: a stolen or discarded disk, a disk snapshot, a disk moved to another machine. It does not protect a running, unlocked server from someone with root access. Nothing does: the API needs the plaintext to work.

## Server layout

The server is a shared host (the Mac mini, Ubuntu Server) that runs several apps, each as its own Compose stack:

- **One LUKS2 data partition mounted at `/srv`**, with a folder per app: `/srv/penny-pincher`, `/srv/plate-pusher`, and so on. Databases, `.env` files and certificates go there.
- **Stack checkouts in `/opt/stacks/<app>/`** on the OS disk, so Dockge lists them.
- **Docker starts at boot**; the apps don't. Each app's `.env` symlink points at nothing until `/srv` is unlocked, and `/srv` is made immutable while nothing is mounted on it, so a container Docker restarts at boot can't create an empty database on the unencrypted disk.
- **One unlock script, `/usr/local/sbin/srv-unlock`**, opens the volume, mounts it at `/srv`, then runs `docker compose up -d` in each app's stack folder.

## One-time server setup (Linux)

Written for Ubuntu Server. Run as a user with `sudo`. Do the server hardening in `docs/security.md` first or alongside. Below the data partition is `/dev/sdX`; **check the name with `lsblk` first**, because `luksFormat` wipes it.

### 1. Create, open and mount the encrypted volume

Make the mount point immutable while nothing is mounted on it, then encrypt, open, format and mount the partition:

```bash
sudo apt install -y cryptsetup
sudo chattr +i /srv
sudo cryptsetup luksFormat --type luks2 /dev/sdX
sudo cryptsetup open /dev/sdX srvdata
sudo mkfs.ext4 -L srvdata /dev/mapper/srvdata
sudo mount /dev/mapper/srvdata /srv
```

Choose a long passphrase and store it in your password manager. Without it the data is gone (off-server backups are then the only copy).

Do **not** add the volume to `/etc/fstab` or `/etc/crypttab`. You unlock it over SSH instead (step 5).

### 2. Install Docker

Install Docker Engine from Docker's apt repository (docs.docker.com/engine/install), not the snap. Leave it enabled at boot with its default data-root.

### 3. The app's folders and `.env`

Clone the repo to its stack folder:

```bash
sudo mkdir -p /opt/stacks/penny-pincher && sudo chown "$USER" /opt/stacks/penny-pincher
git clone https://github.com/liljimmyk99/Penny-Pincher.git /opt/stacks/penny-pincher
```

Create the data folders on the volume. The database folder is owned by the API image's nonroot user (uid 65532); `docker-compose.prod.yml` bind-mounts it at `/data` in place of the `api-data` volume, and Caddy's folder in place of `caddy-data`:

```bash
sudo install -d -m 755 /srv/penny-pincher
sudo install -d -o 65532 -g 65532 -m 700 /srv/penny-pincher/data
sudo install -d -m 700 /srv/penny-pincher/caddy
sudo install -d -o 65532 -g 65532 -m 700 /srv/penny-pincher/backups
```

The last one holds the encrypted backups. To let an SSH user copy them without `sudo`, give it a backup group instead (`docs/backups.md`, "One-time setup").

Create the real `.env` at `/srv/penny-pincher/.env` (never anywhere else on the server), mode `600`, with `COMPOSE_PROFILES=prod` and the production override on. On a home-LAN host such as the Mac mini, also bind the proxy to the server's LAN address and use that address as `DOMAIN`:

```
COMPOSE_PROFILES=prod
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml:docker-compose.lan.yml
LAN_IP=192.168.1.x
DOMAIN=192.168.1.x
```

`docker-compose.lan.yml` publishes 80 and 443 on `LAN_IP` only. Docker writes its own firewall rules, so a port published on every interface would skip ufw. With an IP address as `DOMAIN`, Caddy issues the certificate from its internal CA; browsers warn until you trust its root (`/srv/penny-pincher/caddy/caddy/pki/authorities/local/root.crt`). A host with a public domain leaves out the LAN file and `LAN_IP`.

On a shared host where an edge proxy serves several apps on one origin, each under its own path (the Mac mini: `https://macmini/penny-pincher/`), use `docker-compose.edge.yml` instead of the LAN file, with `BASE_PATH=/penny-pincher/`, `DOMAIN=:80` and `PROXY_PORT=8280`. The web app is then built for that path, and this stack's proxy keeps the security headers but serves plain HTTP on `127.0.0.1:8280`. The edge proxy terminates HTTPS, strips the path and forwards to it; its certificate store belongs on the encrypted volume too. The apps on that origin share browser storage, so each keeps its own keys (`penny-pincher.session-token`, `pp.*`).

Then link the checkout's `.env` to it, so Compose's own `${VAR}` lookups read the same values as the container's `env_file`, and every `docker compose …` command in these docs works from the checkout:

```bash
sudo touch /srv/penny-pincher/.env && sudo chown "$USER" /srv/penny-pincher/.env && chmod 600 /srv/penny-pincher/.env
ln -s /srv/penny-pincher/.env /opt/stacks/penny-pincher/.env
```

While `/srv` is locked the link points at nothing, so the app can't start.

**Moving from the `api-data` volume** (only if this server already ran the stack without the override): stop the API, copy the volume's files across with ownership kept, then start the stack with the override.

```bash
cd /opt/stacks/penny-pincher && docker compose stop api
```

```bash
sudo cp -a "$(docker volume inspect -f '{{.Mountpoint}}' penny-pincher_api-data)/." /srv/penny-pincher/data/
```

(The volume name is `<project>_api-data`; `docker volume ls` shows it.) Run `docker compose up -d`, check that sign-in shows your data, and only then remove the old volume with `docker volume rm`.

On a tailnet host, keep the certificate folder on this volume too (`docs/tailscale.md`).

### 4. Swap

Plaintext from memory can be written to swap. Check with `swapon --show`. If it lists anything, either turn swap off (`sudo swapoff -a` and remove its line from `/etc/fstab`) or encrypt it with a random key at each boot (a `swap` line in `/etc/crypttab` with `/dev/urandom` as the key).

### 5. Unlock script

The host has one unlock script for every app, `/usr/local/sbin/srv-unlock`. Find the partition's UUID with `sudo blkid /dev/sdX` (the `TYPE="crypto_LUKS"` line). Adding an app is one more name in `APPS`:

```sh
#!/bin/sh
# Unlocks /srv and starts every app in APPS. Run after every reboot.
set -eu
APPS="penny-pincher plate-pusher"
cryptsetup open /dev/disk/by-uuid/PUT-UUID-HERE srvdata
mount /dev/mapper/srvdata /srv
for app in $APPS; do
  (cd "/opt/stacks/$app" && docker compose up -d)
done
```

```bash
sudo chmod 700 /usr/local/sbin/srv-unlock
```

It doesn't start or stop Docker, which is already running.

### 6. Reboots

The app is down after every reboot until you run the unlock script. Turn off automatic reboots after updates, so that happens only when you choose to: in `/etc/apt/apt.conf.d/50unattended-upgrades` set `Unattended-Upgrade::Automatic-Reboot "false";` (Ubuntu's default).

## After every reboot

```bash
ssh <server> sudo /usr/local/sbin/srv-unlock
```

It asks for the LUKS passphrase, then starts every app's stack.

## Checks

Run these once after setup, and the reboot check again after any server change.

**Reboot check** (the volume really is locked when the server is off):

```bash
sudo reboot
```

After it comes back, `findmnt /srv` prints nothing, `ls /opt/stacks/penny-pincher/.env` reports a broken link target, and `docker compose ps` in the checkout lists nothing running, while `systemctl is-active docker` says `active`. Run the unlock script; the app comes back with its data.

**Nothing lands on the bare mount point:**

```bash
lsattr -d /srv
```

run while `/srv` is locked shows the `i` flag.

**Volume is encrypted:**

```bash
sudo cryptsetup status srvdata
```

shows `type: LUKS2` and an `aes-xts` cipher.

**Backups use memory, not disk:**

```bash
docker compose exec api /api backup now
```

succeeds (the snapshot goes through the `tmpfs` at `/tmp`).

**HTTPS and HSTS:**

```bash
curl -sI "http://$DOMAIN/" | head -3
```

shows a `308` redirect to `https://`.

```bash
curl -sI "https://$DOMAIN/healthz" | grep -i strict-transport-security
```

shows `max-age=31536000`.

**Only Caddy is reachable, and only where intended:**

```bash
docker compose ps --format '{{.Service}} {{.Ports}}'
```

shows published ports only for `proxy`: bound to `LAN_IP` on a home-LAN host (never `0.0.0.0`), or `0.0.0.0:80` and `:443` on a public host.

Record the date each check last passed here.

- Last done: not recorded.
