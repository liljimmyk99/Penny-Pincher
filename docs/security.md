# Security

Policy: AGENTS.md §4 (tenancy), §8 (non-functional requirements) and §10 (decisions). This page lists the security measures in the project, the server runbooks, and the risks we accept. Encryption is covered in more depth in `docs/encryption.md`, and backups in `docs/backups.md`.

Last audit: 2026-11-06, a code and configuration review against a widely used list of 100 common web vulnerabilities (scorecard below). It is not a penetration test. The scorecard includes the M6 · Cyber Security issues that followed it (#105 to #110). Server settings live outside the repo, so they are checked through the runbooks below, not the code. Sign-in moved from Firebase to the app's own username and password in M10 (#182); the rows below describe the new model.

Follow-up review: 2026-12-22 (2.6.1), of the code, configuration and dependencies, with an accessibility check of every screen. It fixed: guessing the current password through "change password" (no lock-out), a sign-in with the old password outliving a reset that landed at the same moment, `HEAD /v1/export` skipping the expensive-route limit, the log redactor not looking inside groups, and a proxy image that had fallen behind and wasn't scanned. The scorecard's results are unchanged.

Every M6 issue is done, and the first deployment (#42) was closed on 2026-12-10. The dates of the server checks were not recorded, so rerun the [checks](#checks) after any server change and note the date there.

## Threat model in one paragraph

Penny Pincher holds personal financial data for a handful of users on one self-hosted server. The main threats are:
- someone on the internet reading or changing a user's data
- one user seeing another user's data
- stolen sessions or passwords
- a lost, stolen or snapshotted disk or backup
- financial data leaking into logs or third-party services
- the server being made unavailable or taken over through a vulnerable dependency

The design doesn't try to protect a running, unlocked server from someone who already has root on it (see `docs/encryption.md`).

## Measures in place

### Authentication and access control

| Measure | Where |
|---|---|
| Sign-in is the app's own username and password (#182, #185). Passwords are hashed with **argon2id** (64 MiB, 3 passes; the parameters are stored in each hash) in the API process; no more than 4 hashes run at once, so a burst of attempts can't exhaust memory. The minimum is 12 characters (`400 weak_password`). The API never returns a password or hash, and none is logged. | `backend/internal/auth/password.go` |
| Every API request needs a session token in the `Authorization: Bearer` header, checked against the `sessions` table. The only exceptions are `GET /healthz` and `POST /v1/auth/login`. | `backend/internal/auth/middleware.go`, `backend/internal/store/sessions.go` |
| **Sessions and revocation:** `POST /v1/auth/login` issues a random 256-bit token; only its SHA-256 is stored, so a copy of the database can't be used to sign in. Sign-out, a password change or reset, and removing the user delete the session row, so access stops at once (the row is read on every request, with no cache). Any other token is `401 unauthenticated`. | `backend/internal/store/sessions.go`, `backend/internal/http/auth.go` |
| **Session lifetime:** a session lasts 30 days from its creation (not extended by use); after that `401 session_expired`. An hourly job deletes expired rows. | `backend/internal/store/sessions.go`, `backend/cmd/api/main.go` |
| **Login protection:** a wrong password and an unknown username get the same `401 invalid_credentials`, and an unknown username still costs one argon2id hash, so neither the response nor its timing reveals which usernames exist. Logins are rate limited per client IP (the general limit) and per username, known or not, lower-cased (burst 8, then one per 12 s, `429 rate_limited` with `Retry-After`). After 10 failed sign-ins in a row for one username it is locked for 15 minutes (the same `429`, even with the right password); a success resets the count. Known and unknown usernames get identical answers. Failed and refused sign-ins are logged as `auth_failure` (reasons `invalid_credentials`, `rate_limited`) with the client IP and, only for a known user, the user id; never the username or password. Trade-off: anyone can lock out a known username for 15 minutes by guessing; the per-IP limit bounds how often one address can do it, and an admin reset does not clear the lock (it expires). | `backend/internal/http/auth.go`, `backend/internal/http/limits.go` |
| **Changing a password** needs the current one, and those attempts share sign-in's per-username limit and lock-out, so a stolen session can't be used to guess it. | `backend/internal/http/auth.go` |
| **A reset always wins:** a session is only created, and a password only changed, if the password that was checked is still the stored one, so a request that checked the old password just before a reset gets `401 invalid_credentials`. | `backend/internal/store/sessions.go`, `backend/internal/store/users.go` |
| **Accounts and passwords:** there is no sign-up. Accounts are created only by an admin, with the `api user add` CLI or the admin panel (`POST /v1/admin/users`), which set the initial password; an admin can reset one (`POST /v1/admin/users/{id}/password`, or `api user set-password`), which signs that user out everywhere. A user with `must_change_password` can do nothing but change it, read `/v1/me` and sign out (`403 password_change_required`). Changing a password revokes every session and issues a new one. Admin actions are logged with ids only, never a username, email or password. | `backend/internal/auth/middleware.go`, `backend/internal/http/admin.go`, `backend/cmd/api/user.go` |
| **Roles:** `/v1/admin/*` requires the `admin` role, checked on the server. The web hides admin pages from members and shows them "Page not found". A role is set when the account is created (CLI or an admin's Add user); no command or route changes it afterwards. | `backend/internal/auth/middleware.go`, `web/src/pages/settings/SettingsPage.tsx` |
| Routes not built yet return `501`, but only after authentication, so unfinished routes are never open. | `backend/internal/http/server.go` |
| `BACKUP_S3_INSECURE=1` and other test-only relaxations need `APP_TEST_MODE=1`, which only the e2e stack sets. | `backend/internal/config/config.go` |
| **Mac app tokens (#44, #191):** the session token is stored only by `SessionTokenStore`, in the data-protection Keychain under the app's own keychain access group (which is why the app is signed with a development team). Nothing else stores, caches or logs a token, and passwords are never kept after the call returns. There is no refresh and no retry: a `401 unauthenticated` or `session_expired` signs the app out and forgets the token, and a `403 password_change_required` shows Change password. | `mac/PennyPincher/Sources/Services/Auth/SessionTokenStore.swift`, `mac/PennyPincher/Sources/Services/API/AuthMiddleware.swift` |
| **Web app tokens (#189):** the session token is kept in `localStorage`, read and written only by `web/src/auth/api.ts`, and removed on sign-out and on any `401 unauthenticated` or `session_expired`. Passwords are never stored. A script running in the page could read the token, so the strict Content-Security-Policy (below) and React's escaping are what protect it; the token still expires 30 days after sign-in and dies with a password change or reset. | `web/src/auth/api.ts`, `web/src/auth/session.ts` |
| **No CSRF exposure:** auth is a bearer header, not a cookie, so another site can't make the browser send authenticated requests. No CORS headers are sent, so other origins can't read API responses. | — |
| **No account enumeration in the UI:** a wrong username and a wrong password show the same message (from the API's single `invalid_credentials`). There is no sign-up or "Forgot password" flow that could reveal whether an account exists; the sign-in screen says to ask an admin for a reset. | `web/src/auth/SignInScreen.tsx`, `mac/PennyPincher/Sources/Services/Auth/APIAuthService.swift` |

### Tenancy (one user can't reach another's data)

| Measure | Where |
|---|---|
| Every table has `user_id`, and every query filters on the authenticated user's id, taken from the verified token and never from the request. | `backend/internal/store/*.go` |
| **Composite foreign keys** `(id, user_id)` make it impossible at the database level to point an expense at another user's category, merchant, template or income source. | `backend/migrations/0001_init.sql` |
| Triggers enforce the domain rules (protected "Other", refund links to the same user's positive expense, source deletion rules) even if backend code is wrong. | `backend/migrations/0001_init.sql` |
| Tests check that one user can't see or change another user's records, including through reorder lists that mix in another user's ids. | `backend/internal/http/*_test.go` |

### Input handling and injection

| Measure | Where |
|---|---|
| **SQL injection:** every value is passed as a `?` parameter. Where SQL is built from parts (filters, partial updates), only constant fragments are joined. Table names come from code, never from input. | `backend/internal/store/*.go` |
| Request parsing and types are generated from the OpenAPI spec, so malformed bodies and parameters are rejected with `400` before handlers run, and web and API share one contract. | `api/openapi.yaml`, `backend/internal/api`, `web/src/api/schema.gen.ts` |
| Server-side limits: names ≤ 100 characters, notes ≤ 500, trend text bounded, batches ≤ 200 items, pages ≤ 1000 rows. Pagination cursors are decoded and validated. | `backend/internal/store`, `backend/internal/http/expenses.go` |
| Money is integer cents everywhere. Derived values (refund type, tax rate) are computed, never accepted from clients. | AGENTS.md §5 |
| **No code-execution paths:** the backend doesn't use `os/exec`, server-side templates, XML, `gob` or redirects. JSON is decoded into typed structs only. The server never fetches a URL that came from a user (no SSRF). | `backend/` |
| **XSS:** React escapes all output, and there is no `dangerouslySetInnerHTML`, `eval` or `postMessage`. `localStorage` holds UI preferences (welcome dismissed) and the session token (above), never financial data. The Content-Security-Policy (below) is a second layer if an escaping bug ever lands. | `web/src/` |

### Transport and data at rest

See `docs/encryption.md` for details and the server runbook.

| Measure | Where |
|---|---|
| HTTPS only through Caddy with automatic certificates. HTTP redirects to HTTPS. HSTS for one year (not for `localhost`). | `deploy/Caddyfile` |
| `api` and `web` ports are only `expose`d on Docker's internal network. Only the proxy publishes 80/443. | `docker-compose.yml` |
| **Published ports never skip the firewall:** Docker's own firewall rules bypass `ufw`, so the proxy's ports are bound to one address: the LAN IP on a home-LAN host (`docker-compose.lan.yml`), or `127.0.0.1` behind a shared host's edge proxy (`docker-compose.edge.yml`). | `docker-compose.lan.yml`, `docker-compose.edge.yml` |
| **Shared host (the Mac mini):** the host's edge proxy terminates TLS with its own internal CA and forwards plain HTTP to this proxy on loopback; this proxy still adds every header below. Connections by IP have no SNI, so Caddy uses `default_sni`. Why each change was needed: `docs/shared-host.md`. | `deploy/Caddyfile`, `docs/shared-host.md` |
| Every outbound connection uses TLS (the backup bucket). Plain HTTP to the bucket is refused unless `APP_TEST_MODE=1`. | `backend/internal/config/config.go` |
| **Mac app (#44):** the server address must be `https`; plain `http` is accepted only for `localhost` and loopback addresses, for development. App Transport Security enforces HTTPS too, with one exception, `NSAllowsLocalNetworking`, which allows plain HTTP only to local names (a dev API on `localhost`). The app is sandboxed (outgoing network and files the user picks only) with the hardened runtime. | `mac/PennyPincher/Sources/Models/AppConfig.swift`, `mac/Project.swift`, `mac/PennyPincher/PennyPincher.entitlements` |
| The database, Caddy's certificates, `.env` and `secrets/` live on a LUKS2 volume that is unlocked by hand after each reboot. | `docs/encryption.md` |
| Backups are `VACUUM INTO` copies in a memory-only `tmpfs`, encrypted with `age` to a public key before they are saved. The server can't decrypt its own backups, and admins can download only the encrypted file. | `backend/internal/backup`, `docs/backups.md` |
| **Backup verification (#354):** `PRAGMA integrity_check` runs on the plaintext copy (in `tmpfs`) before encryption, and the saved file (and any S3 copy) is read back and compared by SHA-256. A failure fails the run before pruning. It detects corrupt or truncated writes, not tampering: the hash sits in the live database, and a later change to a file is not rechecked. | `backend/internal/backup` |
| **Backup folder (#308):** only encrypted files are written to `BACKUP_DIR` (temp name, `fsync`, rename). Folders `0750`/files `0640` in `BACKUP_GROUP_GID` when set, else `0700`/`0600`; group read is acceptable because the files are `age`-encrypted. The host path and SSH name (`BACKUP_HOST_DIR`, `BACKUP_SSH_HOST`) are validated at startup, shown only in admin responses, shell-quoted in the `scp` line, and never put in `error_message` or logs. | `backend/internal/backup`, `backend/internal/config` |

### Browser security headers

The public proxy adds these to every response, from the web app and the API alike, and checks them in the e2e suite (`e2e/tests/security-headers.spec.ts`).

| Measure | Where |
|---|---|
| **Content-Security-Policy:** `default-src 'self'`. Scripts only from our own files: no inline script, no `eval`, no third-party script. Connections only to our own origin (the API, which also handles sign-in, #182). Styles from our own files and the Google Fonts stylesheet, fonts from Google Fonts' file host. `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` and `frame-ancestors 'none'`. No Google sign-in or Firebase origin is allowed. | `deploy/Caddyfile` |
| **No inline code to allow:** the page has no script but the bundle; the dark theme is set in the markup (`class="dark"` on `<html>`, #247), so nothing runs before first paint. Dependencies that would inject a `<style>` element add the same CSS as a constructed stylesheet (`adoptedStyleSheets`) instead, which the policy doesn't restrict (audit below). Neither `script-src` nor `style-src` has `'unsafe-inline'`, and no hash or nonce is needed. | `web/index.html`, `web/src/lib/cspStyleSingleton.ts`, `web/src/lib/cspAdoptedStyles.ts`, `web/plugins/cspSafeStyles.ts`, `web/vite.config.ts` |
| **Clickjacking:** `frame-ancestors 'none'`, plus `X-Frame-Options: DENY` for older browsers. | `deploy/Caddyfile` |
| **MIME sniffing:** `X-Content-Type-Options: nosniff`. | `deploy/Caddyfile` |
| `Referrer-Policy: strict-origin-when-cross-origin` (no paths or query strings to other sites), `Permissions-Policy` turning off camera, microphone, geolocation and payment, and `Cross-Origin-Opener-Policy: same-origin` (isolates the window; there is no sign-in popup any more). | `deploy/Caddyfile` |
| **No caching of financial data:** `Cache-Control: no-store` on every `/v1/*` and `/healthz` response. | `deploy/Caddyfile` |
| The `Server` and `Via` headers, which name Caddy, are removed. | `deploy/Caddyfile` |
| The e2e stack runs exactly this policy: it adds no test-only origin (the Firebase Auth emulator and its CSP exception were removed in #192). | `e2e/compose.yml` |

**shadcn/ui dependencies under the CSP (#168).** Each package the web app adds for shadcn/ui was checked for `<style>` elements and for inline `style` attributes set from script. The policy blocks both a `<style>` element and an attribute written with `setAttribute("style", …)` or HTML markup; it allows CSS files, constructed stylesheets, and styles set through the CSSOM (`element.style.…`, which is what React's `style` prop and `style.setProperty` use). The policy is unchanged.

| Package | What it does | How it's handled |
|---|---|---|
| Radix dialogs, alert dialogs, menus, popovers, selects (`radix-ui` / `@radix-ui/*`, through `react-remove-scroll`) | The scroll lock injects a `<style>` element with the scrollbar's width | `react-style-singleton` is aliased to `cspStyleSingleton.ts`, which adopts the CSS instead |
| Radix Select and ScrollArea | Render a `<style>` element that hides the viewport's scrollbar | `cspSafeStyles` rewrites it to `CspStyle`, which adopts that CSS while mounted |
| Sonner (`sonner`) | Injects its whole stylesheet as a `<style>` element when imported | `cspSafeStyles` rewrites its `__insertCSS` to `insertCss`, which adopts it |
| cmdk (`cmdk`) | No `<style>`; sets `--cmdk-list-height` with `style.setProperty` and hides its label through React's `style` prop | Allowed as is; its dialog is Radix's (above) |
| Radix positioning (Floating UI), presence and other primitives | Inline positions and CSS variables through React's `style` prop | Allowed as is |
| Tailwind CSS v4, `tw-animate-css` | Compiled into the app's static CSS file | Allowed as is |

`cspSafeStyles` fails the build if an upgrade changes the code it rewrites, so a new version is rechecked instead of shipping a violation. Vitest runs the same rewrites and checks that each overlay (dialog, alert dialog, menu, select, scroll area, popover with a cmdk combobox, cmdk dialog, tooltip, the phone navigation sheet, Sonner toast) adds no `<style>` element (`web/src/lib/cspSafeStyles.test.tsx`); the e2e CSP tour opens a dialog, an alert dialog, a menu, the merchant combobox and a toast with no violation (`e2e/tests/security-headers.spec.ts`). Vite's dev server doesn't send the CSP and skips the rewrites. Where constructed stylesheets aren't supported, those rules are simply missing: cosmetic (scroll lock, hidden scrollbars) for Radix; toasts unstyled for Sonner.

### Request limits and rate limiting (#106)

| Measure | Where |
|---|---|
| **Body caps:** every request body is wrapped in `http.MaxBytesReader`, 1 MB by default and 11 MiB for the import upload (a 10 MB file plus multipart overhead). A `Content-Length` over the cap is refused before the token is checked; a body that runs over while being read is refused too. Both answer `413 request_too_large` (`file_too_large` on the import upload). | `backend/internal/http/limits.go` |
| Caddy caps `/v1/*` bodies at 12 MiB as a backstop, so the API's JSON 413 is what clients normally see. | `deploy/Caddyfile` |
| **Slow clients at the edge:** Caddy times out request headers after 10 s and bodies after 2 min, and closes idle connections after 2 min. It has no write timeout, so long streams keep working. | `deploy/Caddyfile` |
| **Slow clients at the API:** besides `ReadHeaderTimeout`, `ReadTimeout` and `IdleTimeout` are 2 min. There is no server-wide `WriteTimeout`: each response gets a 30 s write deadline through `http.ResponseController`, except the streaming routes (import progress over SSE, backup download, export), which clear both deadlines (backup progress over SSE, #308, too). | `backend/cmd/api/main.go`, `backend/internal/http/limits.go` |
| **Per-IP rate limit, before the token is verified:** a token bucket of 20 requests a second, burst 40. A flood of bad tokens is refused without verifying them. The client IP is the address Caddy appends to `X-Forwarded-For`; that is trusted only because the API port is never published. Behind a shared host's edge proxy that address is the Docker gateway for every device, so the limit applies to the whole home network at once (`docs/shared-host.md`). | `backend/internal/http/limits.go` |
| **Per-user rate limit, after auth:** 10 requests a second, burst 60, plus 5 in a row then one every 10 s on expensive routes (back up now, add a user, reset a password, import upload, export, `HEAD` included). One user's burst never affects another. | `backend/internal/http/limits.go` |
| Over a limit, the API answers `429 rate_limited` with `Retry-After` in seconds, and the web shows "Too many requests, try again in a moment". Buckets live in memory (one process) and idle ones are evicted after 10 minutes. | `backend/internal/ratelimit`, `web/src/api/errors.ts` |
| The per-IP, per-user and per-username sign-in limits can be overridden with `RATE_LIMIT_PER_IP` / `RATE_LIMIT_PER_USER` / `RATE_LIMIT_LOGIN` (`rate/burst`). Production leaves them unset. Only the e2e stack raises them, because all its tests come from one address. | `backend/internal/config`, `e2e/compose.yml` |
| Web queries that get a 429 retry once `Retry-After` has passed, so a page that loads during a burst recovers by itself. Saves are never retried automatically. | `web/src/api/queryClient.ts` |
| Checked in the backend tests and in the e2e suite (`e2e/tests/request-limits.spec.ts`). | — |

### Dependencies and patching (#107)

| Measure | Where |
|---|---|
| **Dependabot** opens weekly update PRs (Mondays) for Go modules, npm packages (`web`, `e2e`), Dockerfile base images (`backend`, `web` and the proxy in `deploy`), the tool image in `e2e/compose.yml`, and GitHub Actions. Minor and patch updates are grouped into one PR per ecosystem; majors come one at a time. | `.github/dependabot.yml` |
| **`govulncheck`** fails CI when backend code reaches a known Go vulnerability. Vulnerable modules our code never calls are reported but don't fail the build. | `.github/workflows/ci.yml` (`security` job) |
| **`npm audit --omit=dev --audit-level=high`** fails CI on high or critical advisories in the web app's runtime dependencies. Dev tools never ship, so they don't count; `e2e/package.json` overrides two vulnerable packages that `exceljs` pins. | `.github/workflows/ci.yml`, `web/package.json` |
| **Trivy** scans the built `backend`, `web` and proxy images (OS packages and the Go binaries inside) and fails on HIGH or CRITICAL findings that have a fix. Accepted findings live in `.trivyignore.yaml`, each scoped to one binary and with an expiry date, so CI fails again if the fix hasn't landed by then. | `.github/workflows/ci.yml`, `.trivyignore.yaml` |
| **No floating image tags:** every image is pinned by digest. Caddy (`caddy:2.11`, `caddy:2.11-alpine`), Node (`node:26.13-alpine`) and Go (`golang:1.27-alpine`) keep their minor-version tag next to the digest, so a rebuilt tag can't change what is pulled; the distroless runtime image is pinned by digest too. Dependabot proposes each bump, tag and digest together, so a deploy only gets an image CI has tested. One exception: the web and proxy images run `apk upgrade` on top of their pinned Caddy bases, so Alpine security fixes land before upstream rebuilds the image. Their OS packages can therefore differ between builds, and Trivy checks each build. The third-party Trivy action is pinned by commit SHA. | `docker-compose.yml`, `e2e/compose.yml`, `*/Dockerfile`, `.github/workflows/ci.yml` |
| **Secret scanning with push protection** is on for the repository (GitHub settings, not in the repo). A push containing a recognised secret is blocked, and any secret already committed raises an alert. | GitHub → Settings → Code security |

#### Patching

- **Dependabot PRs:** review and merge them weekly once CI is green. Merge a security update (CI's `security` job failing on master, or a Dependabot security alert) within a few days.
- **Redeploy** after merging updates that change what runs: Go modules, web runtime packages, Dockerfiles or the Caddy tag. On the server, in `/opt/stacks/penny-pincher`: `git pull`, then `docker compose build --pull && docker compose up -d` (`--pull` fetches patched base images; the profile comes from `COMPOSE_PROFILES` in `.env`). Updates to tests, dev tools or CI need no redeploy.
- **When a `.trivyignore.yaml` entry expires,** CI fails again. Bump the image if a fixed release exists; otherwise re-check that the finding still doesn't reach us, and extend the date.
- **Server OS:** unattended-upgrades installs security updates daily, with automatic reboots off (`docs/encryption.md`). Once a month, or when a kernel or `libc` update is waiting (`/var/run/reboot-required` exists), SSH in, run `sudo apt update && sudo apt full-upgrade`, reboot, and then run the unlock script from `docs/encryption.md` ("After every reboot"). The app is down until it is unlocked.

### Secrets, logging and errors

| Measure | Where |
|---|---|
| Secrets live in `.env` and `secrets/`, both git-ignored. No identity-provider key or service account is needed any more (#182). The Mac app's server and signing values live in the git-ignored `mac/Config/Local.xcconfig`. | `.gitignore`, `.env.example`, `mac/Config/Local.example.xcconfig` |
| Logs are JSON through a **redacting handler** that blanks any attribute, inside groups too, whose key looks like money, a merchant, a note, a token or a secret. Handlers log only error *types*, never error text. It is also slog's default logger, so nothing in the API logs around it. | `backend/internal/logging`, `backend/cmd/api/main.go` |
| **Security events (#110):** every refused request logs one `"event":"auth_failure"` line with a `reason` (`missing_token`, `invalid_token`, `session_expired`, `admin_required`, `invalid_credentials`, `password_change_required`), the status, client IP, method and path (never the query string or the token), and the local `user_id` once it is known (never the submitted username or password, and never for a token that failed lookup). Starting and downloading a backup, adding a user and resetting a password each log one `"event":"admin_action"` line with the `action`, the admin's `user_id` and the `backup_id`. A user signing out one of their own sessions or every other session (Settings, #251), or deleting all of their data, logs one `"event":"account_action"` line with the `action` (`session_revoked`, `other_sessions_revoked`, `delete_all_data` (#253)), their `user_id` and the session id or count; these are not alerted on. Tests check that no token, query string, amount, merchant or note reaches these lines. | `backend/internal/auth/middleware.go`, `backend/internal/http/admin.go` |
| **Proxy access logs (#110):** Caddy writes one JSON line per request to stdout with the query string cut from the URI (the trends `?text=` filter matches note text), and the `Authorization`, `Cookie`, `Referer` (the full previous URL on same-origin requests) and `Set-Cookie` headers removed. | `deploy/Caddyfile` |
| **Log rotation (#110):** every container uses Docker's `json-file` driver with at most 5 files of 10 MB, so logs can't fill the disk. They live under Docker's data-root on the OS disk, which is not encrypted, so they never carry financial data: the API logs ids, IPs and paths only, and Caddy's access log is filtered. | `docker-compose.yml` |
| **Alerting (#110):** an external uptime monitor on `/healthz`, and an hourly cron job that reports many failed sign-ins or any admin action. See [Alerting](#alerting). | `deploy/security-alert.sh` |
| Errors to clients are generic ("Something went wrong.") with stable codes. No stack traces or SQL errors leave the server. | `backend/internal/http/errors.go`, `server.go` |
| Web server state (TanStack Query) is in memory only. Nothing financial is persisted in the browser. | `web/src/api/queryClient.ts` |

### Containers, build and slow clients

| Measure | Where |
|---|---|
| The API image is `distroless/static`, running as the `nonroot` user, with a static Go binary (no shell or package manager). | `backend/Dockerfile` |
| The internal web Caddy has its admin API off, no directory listing, and serves static files only. It runs as a non-root user (uid 10001) on `:8080`. | `web/Caddyfile`, `web/Dockerfile` |
| **Every container is locked down (#109):** `no-new-privileges`, all Linux capabilities dropped (the public proxy gets back only `NET_BIND_SERVICE`, to bind 80/443), and a read-only root filesystem. They write only where they must: the API to its data folder (the `api-data` volume, or in production `/srv/penny-pincher/data` on the encrypted mount, bind-mounted by `docker-compose.prod.yml`) and a memory-only `/tmp`; the proxy to its certificate volume (`/data`) and a `tmpfs` `/config`; the web Caddy to `tmpfs` only. A bug in one container can't install tools, change its own binaries or gain privileges. | `docker-compose.yml` (+ `docker-compose.prod.yml` on the server), mirrored in `e2e/compose.yml` (so e2e tests the locked-down stack) |
| **Memory and process limits** on every container (API 768 MB, which includes the backup copy in `/tmp`; proxy 256 MB; web 128 MB; 128–256 processes), so a runaway or fork-bombed container can't starve the host. | `docker-compose.yml` |
| Only the proxy publishes ports (80/443 in prod, 8080/8443 in dev). The host firewall, SSH and brute-force protection are in the server runbook below. | `docker-compose.yml`, [Server hardening](#server-hardening-one-time-setup) |
| The API server has a 5-second `ReadHeaderTimeout` against slow-header attacks. | `backend/cmd/api/main.go` |
| CI runs vet, tests, lint, type checks, spec lint, the generated-code checks, the end-to-end suite and the vulnerability scans on every PR. GitHub Actions has read-only `contents` permission. | `.github/workflows/ci.yml` |

### Excel uploads (#95)

`.xlsx` files are zipped XML, so an upload could be a zip or XML bomb (audit items 39 and 65). In `backend/internal/imports` and `backend/internal/http/imports.go`, uploads are opened with `UnzipSizeLimit` 100 MB and `UnzipXMLSizeLimit` 20 MB and read with the streaming `Rows` iterator. A file over 10 MB answers `413 file_too_large`; more than 50,000 data rows (blank rows are skipped, and scanning stops at 200,000 rows) or a file that is not a template answers `400 invalid_import_file`. Cell values, file contents and file names are never logged, and error text is never logged, only its type. Text echoed back into the problem-rows workbook goes through the same formula-injection guard as export, except dates and dollar amounts, which are written back as found so a fixed file can be uploaded again. Review imports expire after 24 hours, on read and from a 15-minute sweep, and their checked rows are deleted.

## Runbooks

### Lock someone out now

Use this when an account is compromised, a device is lost, or someone should no longer have access. Both steps work at once; their data stays in the database. On the server in `/opt/stacks/penny-pincher`:

1. **Sign them out everywhere but keep the account** (a lost device): 
   ```bash
   docker compose exec api /api user revoke --username <username>
   ```
   Signing in again still works.
2. **Compromised password:** set a new one, which also signs them out everywhere (it prompts for the password without echo; it is never taken from a flag):
   ```bash
   docker compose exec api /api user set-password --username <username> --must-change
   ```
   Or use **Reset password** in the admin panel's Users tab.
3. Accounts that existed before the move from Firebase have the placeholder username `user-<id>` and no usable password until `set-password` is run for them; see [Moving from Firebase to passwords](#moving-from-firebase-to-passwords-one-time).
4. Check afterwards that the account is being refused:
   ```bash
   docker compose logs --since 1h api | grep '"event":"auth_failure"'
   ```

### Alerting

Chosen in #110: two checks, both of which notify the admin without any new service on the server.

1. **Uptime monitor on `https://<domain>/healthz`.** Any external uptime service (for example UptimeRobot or Better Stack) checking every 5 minutes and emailing the admin when it fails. This also catches the app being down after a reboot, until the volume is unlocked (`docs/encryption.md`). `/healthz` is public and shows no data.
2. **Hourly security check** (`deploy/security-alert.sh`). It counts the last hour's `auth_failure` and `admin_action` lines in the API log and sends one notification when there are 20 or more failed sign-ins (`AUTH_FAILURE_THRESHOLD`) or any admin action at all (only the owner is an admin, so an action they didn't take means the account is compromised). The message holds counts only. `ALERT_URL` is any URL that notifies you on a plain-text POST, for example a private [ntfy](https://ntfy.sh) topic with a long random name. In the crontab of a user that can run Docker (`crontab -e`):
   ```
   0 * * * * ALERT_URL=https://ntfy.sh/<private-topic> /opt/stacks/penny-pincher/deploy/security-alert.sh
   ```
   Check it once: run the script with `AUTH_FAILURE_THRESHOLD=0` and confirm the notification arrives.

To read the events by hand: `docker compose logs --since 24h api | grep '"event"'`.

### Moving from Firebase to passwords (one time)

For a server that ran a release from before #182, when users signed in with Firebase. Migration `0003` keeps every user and all their data, but gives each user the username `user-<id>` (ids start at 1, so the owner is usually `user-1`) and a password that never matches. Nobody can sign in until step 4. Usernames can't be changed in v1, so the placeholder stays. On the server in `/opt/stacks/penny-pincher`:

1. **Back up first**, and keep the file until the new release is verified. Rollback needs it, because `0003` rebuilds the `users` table and the old release can't read the new one:
   ```bash
   docker compose exec api /api backup now
   ```
   Then copy that snapshot (`manual/` in the backup folder or bucket) to your own machine ([docs/backups.md](backups.md)).
2. **Deploy:**
   ```bash
   git pull && docker compose up -d --build --wait
   ```
   Migrations run on start, before the API listens; if one fails the API stops, so `--wait` reports it. `.env` no longer needs any `FIREBASE_*` value, and the API ignores them if present.
3. **Set a password for each existing user** (it prompts twice, without echo; at least 12 characters):
   ```bash
   docker compose exec api /api user set-password --username user-1 --must-change
   ```
   For another user, change the id. A user who doesn't exist answers `no user named "user-…"`.
4. **Sign in** on the web as `user-1` with that password. `--must-change` sends you to the Change password screen first: choose your own. Then sign in on the Mac app. For anyone else, pass the username and password on to them; they choose their own at first sign-in.
5. **Clean up:** remove `secrets/firebase-sa.json` and any `FIREBASE_*` lines from `.env`.

**Rolling back** (only before anyone has made changes worth keeping, since they would be lost):

1. `docker compose down`, then `git checkout <previous release>`.
2. Restore the snapshot from step 1 over `spend.db` with the API stopped ([docs/backups.md](backups.md), "Replacing production").
3. Put `secrets/firebase-sa.json` and the `FIREBASE_*` values back, and `docker compose up -d --build --wait`.

### Retiring Firebase

Once the new release is verified (everyone has signed in with a password, on web and Mac), Firebase has no part in the app. Delete the Firebase project in the Firebase console (or at least its Authentication users), delete the service account and every key on it in the Google Cloud console (IAM & Admin → Service accounts), and delete `secrets/firebase-sa.json` from the server and from wherever else you kept a copy. Keep them until then, because the rollback above needs them.

## Server hardening (one-time setup)

Do this on the server, together with `docs/encryption.md`, **before** the app goes live on it. Commands are for Debian or Ubuntu. Keep a second SSH session open while changing SSH or the firewall, so a mistake can't lock you out.

### 1. A non-root sudo user

Log in as the provider's initial user (or root) once, then:

```bash
sudo adduser pp
```

```bash
sudo usermod -aG sudo,docker pp
```

Copy your public key to `/home/pp/.ssh/authorized_keys` (mode `600`, owned by `pp`), and check that `ssh pp@<server>` works with the key before going on. Membership of `docker` is root-equivalent; it is fine here because `pp` already has `sudo`, and no other account should get it.

### 2. SSH: keys only, no root

Create `/etc/ssh/sshd_config.d/10-hardening.conf`:

```
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
AllowUsers pp
```

Then `sudo sshd -t && sudo systemctl reload ssh`, and confirm a new session still logs in from the second terminal. Some images ship a `50-cloud-init.conf` in the same folder that turns passwords back on; the first value sshd reads wins, so `10-` must sort before it (or delete that file).

### 3. Firewall: only 22, 80 and 443

```bash
sudo apt install ufw
```

```bash
sudo ufw default deny incoming && sudo ufw default allow outgoing
```

```bash
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
```

```bash
sudo ufw enable
```

**Docker bypasses `ufw`.** A port published by Docker is forwarded to the container by Docker's own iptables rules before `ufw`'s rules see it, so `ufw deny` doesn't block it. Today only 80 and 443 are published, which the firewall allows anyway, but a later `ports:` line (or a debugging `docker run -p`) would be open to the internet. **Chosen fix:** filter in Docker's `DOCKER-USER` chain, which Docker evaluates first and never overwrites, so that only 80 and 443 reach containers from outside. Append to `/etc/ufw/after.rules`, with `eth0` replaced by the public interface (`ip route get 1.1.1.1` shows it):

```
# Docker: from the internet, containers are reachable only on published 80/443 (#109).
*filter
:DOCKER-USER - [0:0]
-A DOCKER-USER -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
-A DOCKER-USER -i eth0 -p tcp -m conntrack --ctorigdstport 80 --ctdir ORIGINAL -j RETURN
-A DOCKER-USER -i eth0 -p tcp -m conntrack --ctorigdstport 443 --ctdir ORIGINAL -j RETURN
-A DOCKER-USER -i eth0 -j DROP
COMMIT
```

Then `sudo ufw reload`. Traffic between containers and the containers' own outbound connections (the backup bucket, Tailscale) don't come in on `eth0` as new connections, so they are untouched. This relies on Docker's default iptables firewall backend; don't switch Docker to its nftables backend without redoing this step. Docker networks here are IPv4-only, so no IPv6 rule is needed; `ufw` already applies its defaults to IPv6.

If the provider has its own cloud firewall, mirror the same rule there (22, 80, 443 in; everything else dropped) as a second layer.

### 4. Brute-force protection for SSH

Key-only SSH already makes password guessing useless; `fail2ban` also bans addresses that keep trying, which cuts the noise.

```bash
sudo apt install fail2ban
```

Create `/etc/fail2ban/jail.local`:

```
[sshd]
enabled  = true
backend  = systemd
maxretry = 5
findtime = 10m
bantime  = 1h
```

Then `sudo systemctl enable --now fail2ban`. (`backend = systemd` matters on Debian 12 and later, which have no `/var/log/auth.log`.) fail2ban starts at boot, before the volume is unlocked, which is what we want: SSH is the only thing listening then.

### 5. Automatic security updates, no automatic reboots

```bash
sudo apt install unattended-upgrades
```

```bash
sudo dpkg-reconfigure -plow unattended-upgrades
```

Answer yes. `/etc/apt/apt.conf.d/20auto-upgrades` should then contain `APT::Periodic::Update-Package-Lists "1";` and `APT::Periodic::Unattended-Upgrade "1";`. Leave automatic reboots off (`Unattended-Upgrade::Automatic-Reboot "false";`, `docs/encryption.md` step 6), because the app stays down after a reboot until it is unlocked. Reboot by hand as described under [Patching](#patching).

### 6. The provider's account

Turn on MFA for the cloud provider's console account (and the DNS registrar's, and the backup bucket's), preferably with an authenticator app or a security key. Someone with that account can reset the server, open its console, or snapshot its disks, whatever the server's own settings say.

### Checks

Run these after setup and after any server change, and record the date here.

- Last done: not recorded.

- **Ports:** from another machine, `nmap -Pn -p- <server>` shows only 22, 80 and 443 open. On the server, `sudo ss -tlnp` lists nothing else on a public address apart from Docker's `docker-proxy` on 80/443.
- **Docker bypass is closed:** `sudo docker run --rm -d -p 9999:80 --name fwtest caddy:2.11`, then from another machine `curl -m 5 http://<server>:9999` times out. Remove it with `sudo docker rm -f fwtest`.
- **SSH:** `ssh -o PubkeyAuthentication=no pp@<server>` is refused with `Permission denied (publickey)`, and `ssh root@<server>` is refused. `sudo sshd -T | grep -Ei 'passwordauthentication|permitrootlogin'` shows `no` for both.
- **fail2ban:** `sudo fail2ban-client status sshd` shows the jail running.
- **Updates:** `sudo unattended-upgrade --dry-run` runs without errors, and `apt-config dump | grep Automatic-Reboot` shows `"false"`.
- **Containers:** in `/opt/stacks/penny-pincher`, `docker compose ps` shows only the proxy with published ports, and `docker inspect $(docker compose ps -q) --format '{{.Name}} ro={{.HostConfig.ReadonlyRootfs}} {{.HostConfig.SecurityOpt}} drop={{.HostConfig.CapDrop}} add={{.HostConfig.CapAdd}} mem={{.HostConfig.Memory}} pids={{.HostConfig.PidsLimit}}'` shows every container read-only, with `no-new-privileges`, `ALL` dropped and limits set.
- **Provider MFA:** sign out of the provider's console and back in; it asks for the second factor.

## Accepted risks

- **No in-app MFA in v1 (item 21).** A reused or phished password still gives access to that user's data. The 12-character minimum, argon2id hashing, login rate limits and lock-out, and the server being reachable only over Tailscale or the home network reduce the risk; in-app TOTP is v2 (AGENTS.md §10).

- **DDoS (item 61).** One server with no CDN. A large network flood will take the app down. At this scale that is acceptable, and the data stays safe.
- **`/healthz` is public** and shows the version and uptime, because the admin status and container health checks read it (AGENTS.md §6.12). It shows no data.
- **CVE-2026-78661 in Caddy's bundled `golang.org/x/net/html`** (a denial of service on crafted HTML). Caddy 2.11.9, the latest release, still bundles the affected version. Our Caddy serves static files and proxies requests; it never parses HTML, so the code isn't reached. Ignored in `.trivyignore.yaml`. Re-checked on 2026-12-09: no Caddy release has the fix yet (only Caddy's unreleased master has `x/net` v0.62.0), so the entry was renewed until 2027-01-07, when it is checked again.
- **CVE-2026-116591 in Caddy's bundled `github.com/klauspost/compress`** (a denial of service on crafted zstd input, GO-2026-6865). Caddy 2.11.9, the latest release, bundles v1.20.1; the fix is in v1.20.2, which only Caddy's unreleased master has. The bug is in the zstd decoder. Our Caddy only compresses responses with zstd (`encode zstd gzip` in `web/Caddyfile`) and never decodes zstd input, so the code isn't reached. Ignored in `.trivyignore.yaml` until 2027-01-07, when it is checked again. The API's own copy was updated to v1.20.2 (#269).
- **Six Go fixes not yet in Caddy (CVE-2026-97044, -97047, -97048, -97049, -97050, -97053),** published 2026-12-16 in Go 1.27.5 and `golang.org/x/net` 0.64.0. Caddy 2.11.9, the latest release, is built with Go 1.27.3 and `x/net` v0.60.0. -97044 (a very long Unicode hostname) may be reached through a request's Host or SNI, but it is a denial of service only, and Caddy is reachable only over Tailscale or the home network (the API's rate limits sit behind Caddy, so they don't help here). The others aren't reached by our config: Caddy proxies only to our own `api` and `web` containers (-97047, a malicious backend), matches no request `Content-Type` or `Content-Disposition` (-97048, -97049), decodes no JSON from clients, since its admin API is off in the web image and loopback-only in the proxy (-97050, `encoding/json` building many errors from hostile input), and uses no outbound proxy (-97053). Ignored in `.trivyignore.yaml` until 2027-01-16, when they are checked again; dropped once a Caddy release ships the fixes.
- **One origin shared with Plate Pusher on the Mac mini.** Both apps are served from `https://macmini` under their own paths, so they share browser storage and the CSP's `'self'`. A script running in either app could read the other's session token; the CSP's ban on inline and third-party script is what prevents that. Revisit with a hostname per app (AGENTS.md §10, `docs/shared-host.md`).
- **Container logs on the unencrypted OS disk** on the shared host. Acceptable because they carry only ids, IPs and paths, never financial data (`docs/encryption.md`).
- **A running, unlocked server** is not protected from someone with root, or from a VPS provider reading memory (`docs/encryption.md`).

## Audit scorecard (2026-11-06)

✅ guarded · ⚠️ partly guarded · ❌ not guarded · — doesn't apply.

**Totals: 82 ✅ · 1 ⚠️ · 1 ❌ · 16 —.** Of the 84 that apply, 97.6% are fully guarded (70% at the audit; the M6 issues #105 to #110 closed most of the rest). The two left, items 21 and 61, are accepted risks.

| # | Item | Status | Notes / issue |
|---|---|---|---|
| **Injection** ||||
| 1 | SQL injection | ✅ | Parameterized queries only |
| 2 | Cross-site scripting | ✅ | React escaping, plus a strict CSP (#105) |
| 3 | CSRF | ✅ | Bearer header, no cookies |
| 4 | Remote code execution | ✅ | No exec, templates or dynamic code; distroless image |
| 5 | Command injection | ✅ | No `os/exec` |
| 6 | XML injection | — | No XML except inside `.xlsx` files ([Excel uploads](#excel-uploads-95)) |
| 7 | LDAP injection | — | |
| 8 | XPath injection | — | |
| 9 | HTML injection | ✅ | React escaping |
| 10 | SSI injection | — | Caddy `templates` not used |
| 11 | OS command injection | ✅ | No `os/exec` |
| 12 | Blind SQL injection | ✅ | Parameterized queries only |
| 13 | Server-side template injection | — | No server templates |
| **Authentication and sessions** ||||
| 14 | Session fixation | ✅ | A new random token on every sign-in and password change (#185) |
| 15 | Brute force | ✅ | Per-IP and per-username login limits, plus per-IP API limits (#106, #185) |
| 16 | Session hijacking | ✅ | HTTPS/HSTS and CSP, revocation at once, 30-day sessions, only token hashes stored (#185) |
| 17 | Password cracking | ✅ | argon2id with per-password salt (#185) |
| 18 | Weak password storage | ✅ | argon2id hashes only, never returned or logged (#185) |
| 19 | Insecure authentication | ✅ | Session token checked on every request; accounts only created by an admin (#185) |
| 20 | Cookie theft | ✅ | No auth cookies |
| 21 | Credential reuse | ⚠️ | 12-character minimum enforced by the API (#185); MFA is v2, an accepted risk |
| **Sensitive data exposure** ||||
| 22 | Inadequate encryption | ✅ | TLS, LUKS, `age` |
| 23 | IDOR | ✅ | `user_id` scoping + composite FKs + tests |
| 24 | Data leakage | ✅ | Redacting logger, generic errors |
| 25 | Unencrypted data storage | ✅ | LUKS, `tmpfs` for snapshots |
| 26 | Missing security headers | ✅ | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP (#105) |
| 27 | Insecure file handling | ✅ | Backup ids mapped to known keys only |
| **Security misconfiguration** ||||
| 28 | Default passwords | ✅ | None exist |
| 29 | Directory listing | ✅ | Not enabled |
| 30 | Unprotected API endpoints | ✅ | Auth middleware wraps every route |
| 31 | Open ports and services | ✅ | Only the proxy publishes 80/443; host firewall allows 22/80/443 and closes Docker's `ufw` bypass; SSH key-only with fail2ban (#109) |
| 32 | Improper access controls | ✅ | Server-side role check |
| 33 | Information disclosure | ✅ | Version on `/healthz` (accepted). Security-event log, proxy logs without query strings (#110). `Server`/`Via` removed (#105) |
| 34 | Unpatched software | ✅ | Dependabot, `govulncheck`, `npm audit` and Trivy in CI; pinned image tags (#107) |
| 35 | Misconfigured CORS | ✅ | No CORS headers sent |
| 36 | Security headers misconfiguration | ✅ | One policy for every response, checked in e2e (#105) |
| **XML** ||||
| 37 | XXE | — | No XML. Go's parser doesn't load external entities |
| 38 | XML entity expansion | — | Go's parser doesn't expand custom entities |
| 39 | XML bomb | ✅ | Unzipped and XML size limits on uploads ([Excel uploads](#excel-uploads-95)) |
| **Broken access control** ||||
| 40 | Inadequate authorization | ✅ | |
| 41 | Privilege escalation | ✅ | Roles set only by an admin or the CLI, when the account is created |
| 42 | IDOR (repeat) | ✅ | |
| 43 | Forceful browsing | ✅ | API enforces; web shows "Page not found" |
| 44 | Missing function-level access control | ✅ | `/v1/admin/*` checked in middleware |
| **Insecure deserialization** ||||
| 45 | RCE via deserialization | ✅ | JSON into typed structs only |
| 46 | Data tampering | ✅ | Server validates; derived values computed |
| 47 | Object injection | ✅ | |
| **API security** ||||
| 48 | Insecure API endpoints | ✅ | |
| 49 | API key exposure | ✅ | Secrets git-ignored; no key is built into the clients |
| 50 | Lack of rate limiting | ✅ | Per-IP and per-user token buckets, tighter on expensive routes (#106) |
| 51 | Inadequate input validation | ✅ | Spec-generated parsing + server limits |
| **Insecure communication** ||||
| 52 | Man-in-the-middle | ✅ | TLS + HSTS |
| 53 | Insufficient transport security | ✅ | |
| 54 | Insecure TLS configuration | ✅ | Caddy's modern defaults |
| 55 | Insecure protocols | ✅ | Plain HTTP redirected or refused |
| **Client-side** ||||
| 56 | DOM-based XSS | ✅ | No `innerHTML`/`eval` |
| 57 | Insecure cross-origin communication | ✅ | No `postMessage` |
| 58 | Browser cache poisoning | ✅ | No reflected headers. API responses `no-store` (#105) |
| 59 | Clickjacking | ✅ | `frame-ancestors 'none'` + `X-Frame-Options: DENY` (#105) |
| 60 | HTML5 security issues | ✅ | Storage holds UI preferences and the session token, never financial data |
| **Denial of service** ||||
| 61 | DDoS | ❌ | Accepted risk |
| 62 | Application-layer DoS | ✅ | Rate limits, body caps and timeouts (#106) |
| 63 | Resource exhaustion | ✅ | Body caps in the API and Caddy (#106) |
| 64 | Slowloris | ✅ | Header, body and idle timeouts in Caddy and the API (#106) |
| 65 | XML denial of service | ✅ | Unzipped and XML size limits on uploads ([Excel uploads](#excel-uploads-95)) |
| **Other** ||||
| 66 | SSRF | ✅ | Outbound hosts come from config only |
| 67 | HTTP parameter pollution | ✅ | Generated typed parameter binding |
| 68 | Open redirects | ✅ | No redirects from input |
| 69 | File inclusion | ✅ | Migrations embedded; static root only |
| 70 | Security header bypass | ✅ | Set by the proxy after the upstreams, on every response (#105) |
| 71 | Clickjacking (repeat) | ✅ | See 59 |
| 72 | Inadequate session timeout | ✅ | 30 days from sign-in, enforced by the API (#108, #185); idle sign-out is v2 |
| 73 | Insufficient logging and monitoring | ✅ | Auth-failure and admin-action logs, access logs, rotation, uptime and hourly alerts (#110) |
| 74 | Business logic | ✅ | Triggers + transactions + tests |
| 75 | API abuse | ✅ | Accounts only created by an admin, plus per-user rate limits (#106) |
| **Mobile** ||||
| 76 | Insecure data storage on mobile | ✅ | No mobile app. The Mac app keeps its session token only in the Keychain and no financial data on disk, since v1 is online-only (#44) |
| 77 | Insecure data transmission on mobile | ✅ | Mac app: HTTPS only, enforced by its config check and App Transport Security; plain HTTP only to local names, for development (#44) |
| 78 | Insecure mobile API endpoints | ✅ | Same API and checks |
| 79 | Mobile app reverse engineering | — | No secrets in clients |
| **IoT and Web of Things** ||||
| 80–84 | IoT device management, weak IoT auth, IoT device bugs, smart-home access, IoT data privacy | — | |
| **Authentication bypass** ||||
| 85 | Insecure "remember me" | ✅ | Sessions end 30 days after sign-in and are revoked at once on sign-out or a password change (#185) |
| 86 | CAPTCHA bypass | — | No public sign-up |
| **SSRF** ||||
| 87 | Blind SSRF | ✅ | |
| 88 | Time-based blind SSRF | ✅ | |
| **Content spoofing** ||||
| 89 | MIME sniffing | ✅ | `X-Content-Type-Options: nosniff` (#105) |
| 90 | X-Content-Type-Options bypass | ✅ | On every response, correct content types (#105) |
| 91 | CSP bypass | ✅ | No `'unsafe-inline'`, `'unsafe-eval'` or wildcards; `object-src 'none'`, `base-uri 'self'` (#105) |
| **Business logic flaws** ||||
| 92 | Inconsistent validation | ✅ | One spec; DB triggers back up the backend |
| 93 | Race conditions | ✅ | SQLite transactions, unique constraints, backup lock |
| 94 | Order processing | — | |
| 95 | Price manipulation | — | |
| 96 | Account enumeration | ✅ | One `invalid_credentials` answer for an unknown username or a wrong password, with matching timing (#185); no sign-up or email reset |
| 97 | User-based flaws | ✅ | |
| **Zero-day** ||||
| 98 | Unknown vulnerabilities | ✅ | Containers read-only, no capabilities, `no-new-privileges`, resource limits; non-root API and web (#109) |
| 99 | Unpatched vulnerabilities | ✅ | Scanning in CI, weekly updates and a patching routine (#107) |
| 100 | Day-zero exploits | ✅ | Same container lockdown and host firewall limit what an exploit can reach; unattended security updates (#109) |
