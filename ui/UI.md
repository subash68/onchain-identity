# OnChain ID Manager — UI Documentation

A React + TypeScript single-page application for managing ERC-3643 on-chain identities. Built with Vite, no component library — all styling is custom CSS with CSS variables.

## Running the UI

```bash
cd ui
npm install
npm run dev        # http://localhost:5173
```

All `/api/*` requests are proxied to the Axum backend on `http://localhost:8080` via Vite's dev server proxy. In production, serve `dist/` from the same origin as the API.

```bash
npm run build      # outputs to ui/dist/
```

---

## Application Layout

```text
┌─────────────────────────────────────────────────────┐
│ [ID] OnChain ID Manager      ERC-3643 · Amoy testnet │  ← Header
├─────────────────────────────────────────────────────┤
│                                                     │
│  ┌─ Deployment Card ───────────────────────────┐   │
│  │  Token · IdentityRegistry · ClaimIssuer …   │   │  ← StatusPanel
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  ┌─ Identities Card ──────────── [+ Register] ─┐   │
│  │  Wallet │ Contract │ Country │ KYC │ Status  │   │  ← IdentityTable
│  │  …      │ …        │ …       │ …   │ …       │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
└─────────────────────────────────────────────────────┘
                                    ┌──────────────────┐
                                    │  Toast (bottom-  │  ← Toasts
                                    │  right corner)   │
                                    └──────────────────┘
```

---

## Startup Behavior — Deployment Polling

When the backend starts it takes ~15 seconds to deploy the T-REX contracts (or ~1 second if addresses are pre-loaded from `.env`). The UI handles this gracefully:

1. On mount, `App.tsx` calls `GET /api/status`.
2. If the server returns **503** (contracts still deploying), a banner appears:
   > *Deploying T-REX contracts to Anvil — this takes ~15 seconds…*
3. The UI retries every **2 seconds** until it gets a 200 response.
4. Once ready, the banner disappears and the full UI renders.
5. The "Register Identity" button is disabled while deploying.

The polling is managed with a `useRef` timer so there are no stale-closure or double-fire issues across React re-renders.

---

## Components

### `App.tsx` — Root

Owns all global state and orchestrates the three child components.

#### State

| Variable | Type | Description |
| --- | --- | --- |
| `status` | `DeploymentStatus \| null` | Contract addresses + network label from `/api/status` |
| `identities` | `Identity[]` | All registered identities from `/api/identities` |
| `loading` | `boolean` | True while fetching after a refresh |
| `deploying` | `boolean` | True while server returns 503 |
| `showModal` | `boolean` | Controls the Register Identity modal |
| `actionLoading` | `string \| null` | Wallet address of the identity currently being acted on (prevents double-clicks) |
| `toasts` | `Toast[]` | Queue of notification messages |

#### Key Behaviors

- `refresh()` — increments a `tick` counter which re-triggers the `useEffect` data fetch
- `handleCreate(wallet, country)` — calls `POST /api/identities`, then refreshes
- `handleIssueClaim(wallet)` — calls `POST /api/identities/:wallet/claim`, then refreshes
- Only one action can be in-flight at a time (`actionLoading !== null` disables all action buttons)

---

### `StatusPanel.tsx` — Deployment Panel

Displays the addresses of all 8 deployed contracts/accounts in a responsive grid.

#### Data Shown

| Label | Field |
| --- | --- |
| Token (WST) | ERC-3643 security token address |
| Identity Registry | Maps wallets → identity contracts |
| Trusted Issuers Registry | Tracks which issuers are trusted for which topics |
| Claim Topics Registry | Declares required claim topics (e.g. KYC = 1) |
| Basic Compliance | Enforces investor caps |
| Claim Issuer | Signs KYC claims |
| Deployer | EOA that deployed and owns all contracts |
| Claim Signer | EOA whose key is registered as CLAIM_SIGNER_KEY |

#### Interactions

- Each tile shows a truncated address: first 10 chars + `…` + last 6 chars
- **Click any tile** to copy the full address to clipboard
- Hover highlights the tile border in the primary blue color
- The network badge (top-right of the card) shows the live network label: `Polygon Amoy (testnet)`, `Anvil (local)`, etc. — derived from the RPC URL by the server

---

### `IdentityTable.tsx` — Identity List

A full-width table of all registered identities. Each row represents one on-chain identity.

#### Columns

| Column | Description |
| --- | --- |
| **Wallet** | The user's EOA address (truncated). Click to copy full address. |
| **Identity Contract** | The deployed `Identity.sol` contract address. Click to copy. |
| **Country** | ISO-3166 numeric code rendered as a flag + abbreviation (e.g. `🇺🇸 US`). Unknown codes shown as `#NNN`. |
| **KYC Claim** | `KYC ✓` badge (blue) if the identity has a topic-1 claim on record in SQLite; `—` otherwise. |
| **Status** | Live result of calling `isVerified(wallet)` on-chain: `● Verified` (green) or `● Pending` (amber). |
| **Actions** | "Issue KYC" button — signs and submits a KYC claim on-chain. Disabled once claimed. |

#### Supported Country Flags

US, UK, Germany, France, Japan, Australia, Canada, Singapore. Any other ISO-3166 code is shown as `#NNN`.

#### Empty State

When no identities are registered, a centered empty-state message is shown:

> *No identities registered yet — Click "Register Identity" to deploy an ONCHAINID on-chain.*

#### Loading / Busy States

- While the table data is refreshing, a full-width spinner replaces the table
- While an "Issue KYC" action is in-flight for a specific row, that row's button shows an inline spinner; all other action buttons are disabled
- Once a KYC claim is issued, the button text changes to "Claimed" and becomes permanently disabled

---

### `NewIdentityModal.tsx` — Register Identity

A modal dialog for deploying a new identity on-chain and registering it in the IdentityRegistry.

#### Opening / Closing

- Opens when "+ Register Identity" is clicked in the table card header
- Closes via: Cancel button, clicking the backdrop, or a successful submission
- Backdrop has a `blur(4px)` filter; clicking outside the modal box dismisses it

#### Form Fields

**Wallet Address**

- Free-text input accepting any `0x…` Ethereum address
- Auto-focused on open
- Disabled while submission is in progress

**Quick-fill chips** (below the address input)

Pre-fills the address field with one of the five non-reserved Anvil default accounts. Useful for local testing — accounts #0 (deployer) and #2 (claim signer) are intentionally excluded.

| Chip | Address |
| --- | --- |
| Account #1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| Account #3 | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |
| Account #4 | `0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65` |
| Account #5 | `0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc` |
| Account #6 | `0x976EA74026E726554dB657fA54763abd0C3a0aa9` |

**Country (ISO-3166)**

- Dropdown defaulting to United States (840)
- Options: US, UK, Germany, France, Japan, Australia, Canada, Singapore

#### Submit Button States

| State | Button text | Enabled |
| --- | --- | --- |
| Address empty | "Register on Chain" | No |
| Address filled | "Register on Chain" | Yes |
| Submitting | spinner + "Deploying…" | No |

#### What Happens on Submit

1. `POST /api/identities` is called with `{ wallet_address, country_code }`
2. The server deploys a new `Identity.sol` contract owned by the deployer, then calls `IdentityRegistry.registerIdentity(wallet, identityAddr, country)`
3. The new identity is persisted to SQLite
4. The modal closes and the table refreshes
5. The new row shows `● Pending` status (no KYC claim yet)

---

## Toast Notifications

Notifications slide in from the bottom-right corner and auto-dismiss after **4.5 seconds**. Multiple toasts stack vertically.

| Event | Type | Message |
| --- | --- | --- |
| Identity registered | success | "Identity registered on-chain" |
| KYC claim issued | success | "KYC claim issued — identity is now verified" |
| Any API error | error | The error message from the server |
| Initial load failure (non-503) | error | "Load failed: `<message>`" |

---

## API Client (`api.ts`)

Thin fetch wrapper — no library. All calls go to `/api` which Vite proxies to `:8080`.

| Function | Method | Endpoint | Description |
| --- | --- | --- | --- |
| `getStatus()` | GET | `/api/status` | Deployment addresses + network. Throws `Error('503: deploying')` on 503. |
| `listIdentities()` | GET | `/api/identities` | All identities with live `is_verified` flag. |
| `createIdentity(wallet, country)` | POST | `/api/identities` | Deploy + register a new identity. |
| `issueClaim(wallet)` | POST | `/api/identities/:wallet/claim` | Sign and submit KYC claim (topic 1). |

503 responses from `getStatus` are explicitly detected so `App.tsx` can enter polling mode rather than show an error toast.

---

## Design System

All styling lives in [index.css](src/index.css). No external CSS framework.

### Color Tokens (dark theme)

| Variable | Value | Usage |
| --- | --- | --- |
| `--bg` | `#0d0f14` | Page background |
| `--surface` | `#13161f` | Cards, header |
| `--surface-2` | `#1a1e2a` | Table row hover, inputs, chips |
| `--border` | `#252836` | All borders |
| `--primary` | `#4f6ef7` | Primary buttons, focus rings, hover highlights |
| `--success` | `#22c55e` | Verified badge, success toasts |
| `--warning` | `#f59e0b` | Pending badge |
| `--text` | `#e2e8f0` | Body text |
| `--text-muted` | `#6b7280` | Labels, placeholders |
| `--text-dim` | `#9ca3af` | Secondary values, addresses |
| `--mono` | JetBrains Mono / Fira Code | All addresses and contract values |

### UI Primitives

| Class | Description |
| --- | --- |
| `.card` | Dark surface panel with border and padding |
| `.badge-verified` | Green pill — "Verified" |
| `.badge-pending` | Amber pill — "Pending" |
| `.badge-kyc` | Blue pill — "KYC ✓" |
| `.btn-primary` | Filled blue button |
| `.btn-ghost` | Outlined button for secondary actions |
| `.addr` | Monospace clickable address span with copy icon |
| `.spinner` | CSS-only rotating ring, inline-block |
| `.chip` | Monospace quick-fill button for addresses |
| `.toast-success` | Dark green slide-in notification |
| `.toast-error` | Dark red slide-in notification |

### Responsive Layout

- The status grid uses `repeat(auto-fill, minmax(270px, 1fr))` — tiles reflow from 4 columns down to 1 on narrow viewports
- The table wraps in a `div.table-wrap { overflow-x: auto }` so it scrolls horizontally on small screens rather than breaking layout
- Max content width is `1400px`, centered

---

## File Structure

```text
ui/
├── index.html
├── vite.config.ts          # Dev proxy: /api → localhost:8080
├── tsconfig.json
├── package.json
└── src/
    ├── main.tsx            # React entry point
    ├── App.tsx             # Root component, global state, polling logic
    ├── api.ts              # Fetch wrapper for all REST calls
    ├── index.css           # Full design system — no external CSS
    └── components/
        ├── StatusPanel.tsx      # Deployment address grid
        ├── IdentityTable.tsx    # Identity rows with live status
        └── NewIdentityModal.tsx # Register identity form
```
