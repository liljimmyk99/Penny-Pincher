# Hosting on the Mac mini (a shared home server)

Since 2026-12-04, Penny Pincher runs on the owner's 2012 Mac mini (Ubuntu Server) next to Plate Pusher, at **`https://macmini/penny-pincher/`** on the home network only. Nothing on the mini listens on the internet. This page lists each infrastructure change that setup needed, and why. The step-by-step server setup is in `docs/encryption.md`. The decision is recorded in AGENTS.md §10.

## How a request reaches the app

1. The browser or Mac app connects to `https://macmini/penny-pincher/…` (or the mini's LAN IP).
2. The **host's edge proxy** (a Caddy stack in `/opt/stacks/edge`, not in this repo) answers on the LAN IP, ports 80 and 443. It terminates TLS and strips `/penny-pincher`. It then forwards to this stack's proxy on `127.0.0.1:8280`.
3. **This stack's proxy** (`deploy/Caddyfile`, plain HTTP) adds the security headers and CSP, and routes `/v1/*` and `/healthz` to `api` and everything else to `web`, as on any other host.
4. The database, Caddy's data and `.env` live in `/srv/penny-pincher` on the host's LUKS2 volume. After each reboot the volume is unlocked by hand with the host's `srv-unlock` script, which then starts every app.

## Changes and why

| Change | Where | Why it was needed |
|---|---|---|
| Database bind-mounted from `/srv/penny-pincher/data` in place of the `api-data` volume, and `env_file` from `/srv/penny-pincher/.env` | `docker-compose.prod.yml` | A named volume lives under `/var/lib/docker` on the OS disk, which is not encrypted on this host. The database must be on the encrypted volume. |
| Caddy's `/data` bind-mounted from `/srv/penny-pincher/caddy` in place of `caddy-data` | `docker-compose.prod.yml` | That folder holds TLS keys and the private key of Caddy's internal CA. On the OS disk, anyone with the disk could take them. |
| The checkout's `.env` is a symlink to `/srv/penny-pincher/.env` | `docs/encryption.md` | Compose reads `.env` for `${VAR}` interpolation, and the `environment:` entries in `docker-compose.yml` win over `env_file`. Without the link, values such as `BACKUP_*` would be empty. While `/srv` is locked the link points at nothing, so the stack can't start before the unlock. |
| Docker starts at boot with its default data-root. `/srv` is made immutable (`chattr +i`) while nothing is mounted on it | `docs/encryption.md`, AGENTS.md §10 | The host runs several apps and the dashboards (Cockpit, Dockge), which should be up before the unlock. A data-root on one app's volume would tie them all to it. With Docker on, a container restarted at boot could write an empty database to the bare mount point; the immutable flag makes that write fail. |
| Container logs and image layers stay on the OS disk | `docs/encryption.md`, `docs/security.md` | This is a consequence of the row above. It's acceptable because the logs carry no financial data: the API logs only ids, IPs and paths, and Caddy's access log drops query strings, tokens, cookies and the Referer. |
| One unlock script for the whole host, `srv-unlock`, instead of `pp-unlock` | `docs/encryption.md` | Every app shares one encrypted volume, so one passphrase after a reboot unlocks them all. The script starts each stack with plain `docker compose up -d`, so each stack's `COMPOSE_FILE` in `.env` picks its files. Passing `-f` would override that and drop this repo's server overrides. |
| `docker-compose.lan.yml` binds the proxy to `LAN_IP` only | `docker-compose.lan.yml` | Docker writes its own firewall rules, so a port it publishes skips `ufw`, and a bare `"443:443"` listens on every interface. This file is for a host that serves only this app on its LAN. The Mac mini uses the edge file below instead. |
| `default_sni {$DEFAULT_SNI:localhost}` | `deploy/Caddyfile`, `docker-compose.lan.yml` | Browsers send no server name (SNI) when they connect to an IP address. Without a default, Caddy has no certificate to pick and aborts the handshake. `DEFAULT_SNI` is its own setting so that `DOMAIN` can list several names, such as `macmini, 192.168.1.161`. |
| `ACME_EMAIL` defaults to `admin@localhost` in the LAN and edge files | `docker-compose.lan.yml`, `docker-compose.edge.yml` | Compose passes `ACME_EMAIL: ${ACME_EMAIL:-}` as an empty string, and Caddy's `email` directive rejects an empty value: the Caddyfile's own default applies only when the variable is unset. The proxy crash-looped until this was set. On these hosts nothing contacts Let's Encrypt, so the address is never used. |
| `BASE_PATH` build arg: Vite's `base`, the router's `basename` and the API client's base URL | `web/vite.config.ts`, `web/src/App.tsx`, `web/src/api/client.ts`, `web/src/auth/api.ts`, `web/Dockerfile` | Several apps share one origin (`https://macmini`), each under its own path. The single-page app has to load its files, route, and call the API under `/penny-pincher/`. The default, `/`, leaves dev, e2e and single-app hosts unchanged. |
| `docker-compose.edge.yml`: builds the web app for `BASE_PATH`, and runs this proxy as plain HTTP (`DOMAIN=:80`) on `127.0.0.1:${PROXY_PORT}` | `docker-compose.edge.yml` | The host's edge proxy owns 80 and 443 and terminates TLS for every app. This proxy stays in the chain so the app's security headers, CSP, filtered access log and API routing remain defined and tested in this repo. Loopback-only means nothing reaches it except through the edge. |

## Trade-offs accepted

- **Shared origin with Plate Pusher.** Both apps run on `https://macmini`, so they share browser storage and the CSP's `'self'`. Their storage keys don't collide: this app uses `penny-pincher.session-token`, `pp.theme` and `penny.welcome.*`. But a script running in either app could read the other's session token. The CSP still blocks inline and third-party script, which is what stops such a script. Separate origins, by hostname or port, would remove this risk, and the decision in AGENTS.md §10 says when to revisit it.
- **Per-IP rate limits see the proxy, not the device.** Behind the edge, every request reaches this stack's proxy from the same Docker gateway address. The per-IP limits therefore apply to the whole home network at once. That's stricter, not weaker, but one busy device can slow sign-in for others.
- **Certificates come from the edge's internal CA.** Each Mac or phone trusts the edge's root certificate once, or accepts a warning. The Mac app's server URL is `https://macmini/penny-pincher`, which needs that root trusted.
- **HSTS covers the whole `macmini` host.** The one-year HSTS header applies to every app on `macmini`, which is fine because all of them are served over HTTPS.
- **Home network only.** The mini isn't on Tailscale yet. `docs/tailscale.md` still describes how to reach the app from outside the home.
