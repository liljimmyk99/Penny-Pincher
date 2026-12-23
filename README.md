<div align="center">

<img src="web/public/favicon.svg" width="72" alt="">

# Penny Pincher

**Know where your money goes, without handing over your bank login.**

A self-hosted spend tracker for the web and macOS. You enter your income and expenses;<br>
it shows you what's left, what changed, and where it all went.

[Try the demo](#try-it-in-one-command) · [Features](#what-it-does) · [Setup guide](docs/setup.md) · [Security](docs/security.md)

<img src="docs/images/summary.webp" width="860" alt="Monthly summary: what's left over, income by source with tax rate, and spending ranked by category">

</div>

There is no bank syncing, on purpose. Bills that repeat come from a template, the rest takes a few seconds to type, and the data stays in one SQLite file on a server you own.

> Every screenshot here shows the built-in demo account. All names and amounts are made up.

## What it does

### See the month at a glance

What's left over, what you saved, and every category's share of your income, with the change from last month. Income shows gross, taxable and net for each source, and works out the tax rate for you.

### Start each month from a template

Save a typical month once, then copy it into a new one. The copies stay marked **Unconfirmed** until you check them, and applying a template can be undone.

<img src="docs/images/transactions.webp" width="860" alt="Transactions for a month started from a template, with unconfirmed bills highlighted and some purchases labelled Unnecessary">

### Spot what's changing

Compare this year with last, see which categories moved the most, or follow one thing over time: a merchant, a category, or any word in your notes.

<table>
<tr>
<td width="50%"><img src="docs/images/trends.webp" alt="Trends by category: this year against last year, and the biggest movers"></td>
<td width="50%"><img src="docs/images/custom-trend.webp" alt="A saved trend of food spending per month, with average and peak month"></td>
</tr>
<tr>
<td align="center"><b>By category</b>: year over year and biggest movers</td>
<td align="center"><b>Custom trends</b>: saved, by amount or by count</td>
</tr>
</table>

### Step back to the whole year

Income against spending, what was left over each month, monthly averages and category totals.

<img src="docs/images/yearly.webp" width="860" alt="Yearly view: income against spending per month, and left over by month">

### Find anything, fix it in bulk

Search every entry, then change the merchant, category, date or note on many at once. You see a preview first, and you can undo it afterwards.

<img src="docs/images/search.webp" width="860" alt="Search results with four entries selected and the bulk edit actions shown">

### Bring your old spreadsheet

Fill in the Excel template and upload it. Every row is checked, and you can fix problems in the app before anything is saved. A finished import can be undone as one batch.

<img src="docs/images/import.webp" width="860" alt="Import review listing the rows that need attention, grouped by problem">

### Use it on your phone

The web app adapts to small screens, with adding an entry one tap away.

<table>
<tr>
<td width="25%"><img src="docs/images/phone-summary.webp" alt="Summary on a phone"></td>
<td width="25%"><img src="docs/images/phone-add.webp" alt="Adding an entry on a phone"></td>
<td width="25%"><img src="docs/images/phone-trends.webp" alt="Saved trends on a phone"></td>
<td width="25%"><img src="docs/images/phone-yearly.webp" alt="Yearly view on a phone"></td>
</tr>
</table>

### And also

- **A native Mac app** in SwiftUI, with quick add from the menu bar.
- **Labels** such as "Unnecessary", to track purchases you regret across categories.
- **Refunds**, full or partial, linked to the original purchase.
- **Keyboard shortcuts** throughout, plus a command palette on the web ([web](web/README.md), [Mac](mac/README.md)).
- **Merchant clean-up**: rename, merge, and suggestions for likely duplicates.
- **Export** to CSV or Excel.
- **Several users**, each with fully private data. Admins manage accounts but never see anyone's entries.

## Try it in one command

With Docker running and Node 24 installed:

```bash
git clone https://github.com/liljimmyk99/Penny-Pincher.git && cd Penny-Pincher/e2e && npm ci && npm run seed
```

Open **https://localhost:18443**, accept the local certificate warning, and sign in as `demo` with the password `demo-password-123`. The first run takes a few minutes to build. You get almost two years of sample data to explore; [LOCAL_DEMO.md](LOCAL_DEMO.md) says what's in it and how to reset it.

Ready to use it for real? The [setup guide](docs/setup.md) covers running the stack, HTTPS and creating your first account.

## Private by design

- **Your server, your data.** No bank connection and no outside sign-in service.
- **Passwords** are hashed with argon2id. Sign-in attempts are rate limited, and sessions can be revoked.
- **Encrypted backups**, weekly and monthly once you set a key. The server never holds the key that opens them.
- **Locked-down containers**, HTTPS and a strict Content-Security-Policy.

[docs/security.md](docs/security.md) has the details, including the accepted risks.

## How it's built

```mermaid
flowchart LR
  W[Web app<br/>React, Tailwind, shadcn/ui] --> P[Caddy<br/>HTTPS]
  M[Mac app<br/>SwiftUI] --> P
  P --> A[Go API]
  A --> D[(SQLite)]
  A --> B[Encrypted backups]
```

Both apps are built against one [OpenAPI spec](api/openapi.yaml). Money is stored as integer cents, never as floats.

| Folder | What's in it |
|---|---|
| `backend/` | Go API, SQLite migrations, Dockerfile |
| `web/` | React app |
| `mac/` | SwiftUI macOS app |
| `api/` | OpenAPI spec, the contract the backend and both clients build against |
| `e2e/` | Playwright end-to-end suite and the demo stack |
| `deploy/`, `scripts/` | Caddy config and server alert script; local run scripts |
| `docs/` | Guides and runbooks |

## Documentation

| Page | What it covers |
|---|---|
| [docs/setup.md](docs/setup.md) | Running the stack, creating accounts, web and Mac development, CI |
| [LOCAL_DEMO.md](LOCAL_DEMO.md) | The demo stack and its sample data |
| [docs/running-locally.md](docs/running-locally.md) | Running the API with the web or Mac app for development |
| [docs/security.md](docs/security.md) | Security measures, server hardening, locking someone out, accepted risks |
| [docs/encryption.md](docs/encryption.md) | Encryption at rest and in transit, server setup, unlocking after a reboot |
| [docs/backups.md](docs/backups.md) | Backup setup and the restore runbook |
| [docs/shared-host.md](docs/shared-host.md) | Hosting next to other apps on a home server |
| [docs/tailscale.md](docs/tailscale.md) | Serving the app on a tailnet-only host |
| [AGENTS.md](AGENTS.md) | Requirements, scope and decisions; most folders have their own with local rules |

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): you may use, change and share Penny Pincher for any noncommercial purpose. Commercial use needs separate permission.
