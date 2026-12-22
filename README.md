# Penny Pincher

A self-hosted, manual-entry spend tracker. You record income by source and expenses by category, then see totals and trends by month and year. There is no bank syncing. A web app and a native macOS app share one Go API with a SQLite database.

| Folder | What's in it |
|---|---|
| `backend/` | Go API, SQLite migrations, Dockerfile |
| `web/` | React app |
| `mac/` | SwiftUI macOS app |
| `api/` | OpenAPI spec, the contract the backend and both clients build against |
| `e2e/` | Playwright end-to-end suite and the demo stack |
| `deploy/`, `scripts/` | Caddy config and server alert script; local run scripts |
| `docs/` | Runbooks (listed under [Documentation](#documentation)) |

`AGENTS.md` holds the requirements, scope and decisions. Most folders have their own `AGENTS.md` with local rules.

## Running the stack

Requires Docker with Compose v2.

```bash
cp .env.example .env
docker compose up
```

- **Local dev** (`COMPOSE_PROFILES=dev`, the default in `.env.example`): the proxy serves `https://localhost:8443` using Caddy's internal CA. Your browser will warn until you trust it (`docker compose exec proxy-dev caddy trust`, or use `curl -k`).
  ```bash
  curl -k https://localhost:8443/healthz
  ```
- **Production** (`COMPOSE_PROFILES=prod`): set `DOMAIN` and `ACME_EMAIL` in `.env`, point DNS at the server, and open ports 80/443. Caddy obtains and renews certificates automatically. On the server, also set `COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml`, which keeps the database, certificates and `.env` on the encrypted `/srv/penny-pincher` folder ([docs/encryption.md](docs/encryption.md)). Add `docker-compose.lan.yml` on a home-LAN host, or `docker-compose.edge.yml` behind another proxy on a shared host ([docs/shared-host.md](docs/shared-host.md)).

The SQLite file lives on the `api-data` volume (in production, `/srv/penny-pincher/data`); certificates on `caddy-data`/`caddy-dev-data`. The `api` service is built from `backend/`. The `web` service is built from `web/` (static files served by Caddy); the proxy sends `/v1/*` and `/healthz` to the API and everything else to the web app.

## Running locally without the live service

To try the app on your own machine with sample data:

```bash
cd e2e
npm ci
npm run seed
```

Then sign in at `https://localhost:18443` as `demo` / `demo-password-123`. It runs the end-to-end stack (the same images and Caddy config as production) and never touches your dev stack, `.env` or `secrets/`. See **[LOCAL_DEMO.md](LOCAL_DEMO.md)** for what the data contains, resetting, signing in as other accounts, and troubleshooting.

## Signing in

Sign-in is the app's own username and password; there is no external identity provider and no secret to set up. There is no sign-up either: create the first admin with the API's CLI once the stack is up.

```bash
docker compose exec api /api user add --username <you> --role admin
```

It prompts twice for a password (at least 12 characters, not echoed). Then sign in at `https://localhost:8443` (or your domain). Add everyone else from the admin panel's **Users** tab, which sets their initial password. A forgotten password is reset there (**Reset password**) or with `docker compose exec api /api user set-password --username <name>`.

- Upgrading a server that used Firebase sign-in: follow the one-time [migration runbook](docs/security.md#moving-from-firebase-to-passwords-one-time).
- Serving it next to other apps on a shared home server (the Mac mini), and why each infrastructure change was needed: [docs/shared-host.md](docs/shared-host.md).
- Serving it on a tailnet-only host: [docs/tailscale.md](docs/tailscale.md).
- Running the API with the web or Mac app natively for development (it creates a local `demo` admin for you): [docs/running-locally.md](docs/running-locally.md).

## Web app

```bash
cd web
npm ci
npm run dev        # Vite dev server, proxies /v1 and /healthz to localhost:8080
npm run lint && npm run typecheck && npm test
```

### Adding a shadcn/ui component

```bash
cd web
npx shadcn@latest add <name>
```

The component lands in `web/src/components/ui/` and is ours to keep. Check that its `cn` import is still `@/lib/utils`, keep the file as generated unless an app-wide rule needs an edit, and wrap it outside `ui/` for app-specific looks. Radix is imported only inside `ui/` (ESLint enforces it). The full rules are in `web/AGENTS.md`, "Adding a component".

`web/.npmrc` sets `legacy-peer-deps` because npm's peer resolver currently crashes on the Vitest 4 peer set.

## Keyboard shortcuts

Listed with what each does in [web/README.md](web/README.md) and [mac/README.md](mac/README.md), and in each app under Settings.

## Mac app

Needs macOS 26, Xcode 26 or later and [Tuist](https://tuist.dev). Copy `mac/Config/Local.example.xcconfig` to `mac/Config/Local.xcconfig`, set `PP_SERVER_URL` and `DEVELOPMENT_TEAM`, then:

```bash
scripts/mac.sh
```

It starts a local API when `PP_SERVER_URL` points at `localhost`, generates the Xcode project, then builds and opens the app. Details: [docs/running-locally.md](docs/running-locally.md) and `mac/AGENTS.md`.

## Backups

The API takes weekly and monthly snapshots, encrypts them with [age](https://age-encryption.org) and saves them to a folder on the server. An S3-compatible bucket can hold an extra copy. Backups are off until `BACKUP_AGE_RECIPIENT` is set. Take one now with `docker compose exec api /api backup now`; restore with `api backup restore --in <file> --identity <key> --out restored.db`. Setup and the full restore runbook: [docs/backups.md](docs/backups.md).

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `master`:

- backend: `go vet ./...`, `go test ./...`, and `make check-generate`
- web: `npm run lint`, `npm run typecheck`, `npm test`, and `npm run check:api`
- api: Redocly lint (`recommended-strict`, so warnings fail too)
- end-to-end: the Playwright suite against the Docker stack, split over three runners
- security: `govulncheck`, `npm audit` (runtime dependencies) and a Trivy scan of both images
- Docker builds of the `backend` and `web` images (not pushed)

The Mac app isn't built in CI; run its tests locally (`mac/AGENTS.md`, "Running it").

## Documentation

| Page | What it covers |
|---|---|
| [LOCAL_DEMO.md](LOCAL_DEMO.md) | The demo stack and its sample data |
| [docs/running-locally.md](docs/running-locally.md) | Running the API with the web or Mac app for development |
| [docs/security.md](docs/security.md) | Security measures, server hardening, locking someone out, accepted risks |
| [docs/encryption.md](docs/encryption.md) | Encryption at rest and in transit, server setup, unlocking after a reboot |
| [docs/backups.md](docs/backups.md) | Backup setup and the restore runbook |
| [docs/shared-host.md](docs/shared-host.md) | Hosting next to other apps on a home server |
| [docs/tailscale.md](docs/tailscale.md) | Serving the app on a tailnet-only host |
