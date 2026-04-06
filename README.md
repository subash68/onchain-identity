# OnChain ID — ERC-3643 T-REX Identity Stack

A full implementation of the [ERC-3643 (T-REX)](https://eips.ethereum.org/EIPS/eip-3643) regulated-token standard, combining on-chain identity management (ONCHAINID), KYC claims, and a compliant security token. Deployed on **Polygon Amoy testnet**.

## What is ERC-3643?

ERC-3643 (Token for Regulated EXchanges) extends ERC-20 with identity verification and compliance gating. Every token transfer is blocked unless:

1. The recipient has a registered **ONCHAINID** (one identity contract per participant)
2. That identity holds valid **claims** from **trusted issuers** covering every required claim topic (e.g. KYC)
3. The transfer passes all **compliance** rules (investor caps, balance limits, etc.)

It builds on two companion standards:
- **ERC-734** — Key Holder: manages cryptographic keys on an identity contract
- **ERC-735** — Claim Holder: stores signed claims issued by third parties

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        React UI (Vite)                       │
│  StatusPanel · IdentityTable · NewIdentityModal              │
└───────────────────────┬─────────────────────────────────────┘
                        │ /api/* (proxy → :8080)
┌───────────────────────▼─────────────────────────────────────┐
│              Axum REST Server  (crates/server)                │
│  GET  /api/status                                            │
│  GET  /api/identities                                        │
│  POST /api/identities                                        │
│  POST /api/identities/:address/claim                         │
│                                                              │
│  SQLite (in-memory)    Alloy 1.0 provider                    │
└───────────────────────┬─────────────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────────────┐
│              ERC-3643 Smart Contracts  (Solidity 0.8.24)      │
│                                                              │
│  ClaimIssuer ──► TrustedIssuersRegistry                      │
│                         │                                    │
│  ClaimTopicsRegistry ◄──┤                                    │
│                         ▼                                    │
│  Identity (per user) ──► IdentityRegistry ──► Token (WST)   │
│                                    │                         │
│                          BasicCompliance                     │
└─────────────────────────────────────────────────────────────┘
```

## Repository Layout

```
onchain-id/
├── contracts/                  # Foundry project
│   ├── src/
│   │   ├── interfaces/         # IERC734, IERC735, IIdentity, IToken, …
│   │   ├── identity/           # Identity.sol, ClaimIssuer.sol
│   │   ├── registry/           # IdentityRegistry, ClaimTopicsRegistry,
│   │   │                       #   TrustedIssuersRegistry
│   │   ├── compliance/         # BasicCompliance.sol
│   │   └── token/              # Token.sol (ERC-20 + ERC-3643 gate)
│   ├── test/
│   │   └── ERC3643.t.sol       # 21 Foundry tests
│   └── script/
│       └── Deploy.s.sol        # One-shot deployment script
│
├── crates/
│   ├── bindings/               # Auto-generated Alloy bindings (forge bind)
│   ├── client/                 # CLI demo — deploys stack on Anvil end-to-end
│   └── server/                 # Axum REST API + SQLite identity store
│
├── ui/                         # React + TypeScript (Vite)
│   └── src/
│       ├── App.tsx
│       ├── api.ts
│       └── components/
│           ├── StatusPanel.tsx
│           ├── IdentityTable.tsx
│           └── NewIdentityModal.tsx
│
├── .env.example                # Environment variable template
└── Cargo.toml                  # Rust workspace
```

## Smart Contracts

### Deployed — Polygon Amoy (chain 80002)

| Contract | Address |
|---|---|
| Token (WST) | `0x1d714E1862E394519368a56A5300b7a7240d2b66` |
| IdentityRegistry | `0x40CF11Db312AE0B2FCE3aEF03BC86508A6C559b3` |
| TrustedIssuersRegistry | `0x27AcDd58c0156c0E34a89694F2e67EaC752F1F4A` |
| ClaimTopicsRegistry | `0x9A52f06BE082b9126A8E45849AB6e8bBc659Cbb9` |
| BasicCompliance | `0x6648eb0BF1E90fF71F845eE6DB08646dabf6CaE9` |
| ClaimIssuer | `0x2f99d8631b603b4F19963d8D8EF7d6abAcC5e0b5` |

### Contract Roles

| Contract | Purpose |
|---|---|
| `Identity` | One per participant. Holds ERC-734 keys and ERC-735 claims. |
| `ClaimIssuer` | Trusted authority that signs KYC claims. Extends `Identity`. |
| `ClaimTopicsRegistry` | Declares which claim topics (e.g. `1` = KYC) the token requires. |
| `TrustedIssuersRegistry` | Maps each claim topic to the set of accepted claim issuers. |
| `IdentityRegistry` | Maps wallet addresses → identity contracts. `isVerified()` gates transfers. |
| `BasicCompliance` | Enforces per-investor caps and max-investor counts. |
| `Token` | ERC-20 that calls `isVerified` + `canTransfer` on every transfer. |

### Claim Flow

```
Claim signer key signs:
  keccak256(abi.encode(identityAddress, topic, data))
  → ETH-prefixed → ECDSA signature

Claim is stored on the user's Identity contract via addClaim().

On transfer, Token calls IdentityRegistry.isVerified(to):
  for each required topic:
    find claims on user's Identity
    verify issuer is trusted for that topic
    call issuer.isClaimValid(identity, topic, sig, data)
      → recovers signer → checks CLAIM_SIGNER_KEY on issuer
```

## Prerequisites

| Tool | Version |
|---|---|
| Rust | 1.76+ (`rustup update stable`) |
| Foundry | latest (`foundryup`) |
| Node.js | 18+ |

## Quick Start (local Anvil)

No `.env` required — the server spins up a local Anvil node automatically.

```bash
# 1. Build contracts and generate Rust bindings
cd contracts
forge build
forge bind --bindings-path ../crates/bindings --crate-name onchain-id-bindings --alloy --overwrite
cd ..

# 2. Start the REST server (deploys all contracts on Anvil, ~15 s)
cargo run -p onchain-id-server

# 3. In a second terminal — start the UI
cd ui && npm install && npm run dev
```

Open `http://localhost:5173`.

The UI polls `/api/status` every 2 seconds until contracts are ready, then shows the deployment panel.

## Running on Polygon Amoy

### First-time deployment

```bash
cp .env.example .env
# Fill in RPC_URL, DEPLOYER_PRIVATE_KEY, CLAIM_SIGNER_PRIVATE_KEY

cd contracts
export $(grep -v '^#' ../.env | grep -v '^$' | xargs)
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$RPC_URL" \
  --private-key "$DEPLOYER_PRIVATE_KEY" \
  --broadcast \
  --legacy \
  -vvv
```

Copy the printed addresses into `.env` (the `TOKEN_ADDRESS=…` block at the end of the output).

### Subsequent starts (contracts already deployed)

With all six `*_ADDRESS` variables set in `.env`, the server loads them directly and skips redeployment:

```bash
cargo run -p onchain-id-server
# → "Loaded deployment from env" — ready in < 1 second
```

### Verify deployment

```bash
cd contracts
export $(grep -v '^#' ../.env | grep -v '^$' | xargs)

# Bytecode present?
cast code "$TOKEN_ADDRESS" --rpc-url "$RPC_URL"

# Ownership correct?
cast call "$TOKEN_ADDRESS" "owner()(address)" --rpc-url "$RPC_URL"

# KYC topic registered?
cast call "$CLAIM_TOPICS_REGISTRY_ADDRESS" "getClaimTopics()(uint256[])" --rpc-url "$RPC_URL"

# ClaimIssuer trusted?
cast call "$TRUSTED_ISSUERS_REGISTRY_ADDRESS" \
  "isTrustedIssuer(address)(bool)" "$CLAIM_ISSUER_ADDRESS" --rpc-url "$RPC_URL"

# Compliance bound?
cast call "$COMPLIANCE_ADDRESS" "isTokenBound(address)(bool)" "$TOKEN_ADDRESS" --rpc-url "$RPC_URL"
```

## Environment Variables

Copy `.env.example` to `.env` and fill in:

| Variable | Required | Description |
|---|---|---|
| `RPC_URL` | For testnet/mainnet | JSON-RPC endpoint (Alchemy, Infura, public) |
| `DEPLOYER_PRIVATE_KEY` | For testnet/mainnet | EOA that pays gas and owns all contracts |
| `CLAIM_SIGNER_PRIVATE_KEY` | For testnet/mainnet | EOA whose key is registered as `CLAIM_SIGNER_KEY` on ClaimIssuer |
| `TOKEN_ADDRESS` | After first deploy | Skip redeployment on restart |
| `IDENTITY_REGISTRY_ADDRESS` | After first deploy | |
| `TRUSTED_ISSUERS_REGISTRY_ADDRESS` | After first deploy | |
| `CLAIM_TOPICS_REGISTRY_ADDRESS` | After first deploy | |
| `COMPLIANCE_ADDRESS` | After first deploy | |
| `CLAIM_ISSUER_ADDRESS` | After first deploy | |

If `RPC_URL` is absent, the server starts a local Anvil node using the first two default accounts as deployer and claim signer.

## Running Tests

```bash
cd contracts
forge test -vv
```

21 tests across three suites:

| Suite | Tests |
|---|---|
| `IERC734Test` | Key management: add, remove, purpose queries |
| `IERC735Test` | Claim management: add, get, remove, `isClaimValid` |
| `TokenTransferTest` | Full transfer gate: verified/unverified investors, freeze, compliance caps |

## REST API

All endpoints return JSON. During startup (contracts deploying) they return `503 Service Unavailable`.

### `GET /api/status`

Returns deployment addresses and network label.

```json
{
  "ready": true,
  "network": "Polygon Amoy (testnet)",
  "token": "0x1d71...",
  "identity_registry": "0x40CF...",
  "claim_issuer": "0x2f99..."
}
```

### `GET /api/identities`

Returns all registered identities with live on-chain verification status.

```json
[
  {
    "wallet_address": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    "identity_contract": "0xabc...",
    "country_code": 840,
    "is_verified": true,
    "has_kyc_claim": true
  }
]
```

### `POST /api/identities`

Deploy a new `Identity` contract and register the wallet in `IdentityRegistry`.

```json
{ "wallet_address": "0x...", "country_code": 840 }
```

### `POST /api/identities/:address/claim`

Sign and submit a KYC claim (topic 1) for the identity associated with `:address`.

```json
{ "topic": 1 }
```

## Regenerating Rust Bindings

If you modify any Solidity contracts, regenerate bindings before rebuilding the server:

```bash
cd contracts
forge build
forge bind \
  --bindings-path ../crates/bindings \
  --crate-name onchain-id-bindings \
  --alloy \
  --overwrite
```

## CLI Demo

`crates/client` runs a standalone end-to-end demo against a local Anvil node — no server required:

```bash
cargo run -p onchain-id-client
```

Deploys all contracts, registers an investor identity, issues a KYC claim, verifies eligibility, and mints 1000 WST.

## Further Reading

- [UI Documentation](ui/UI.md) — component reference, design system, API client, startup polling behavior

## Tech Stack

| Layer | Technology |
|---|---|
| Smart contracts | Solidity 0.8.24, Foundry, OpenZeppelin |
| Rust bindings | `forge bind` → Alloy 1.0 `sol!` macro |
| REST server | Axum 0.8, SQLite (sqlx, in-memory) |
| Frontend | React 18, TypeScript, Vite 5 |
| Testnet | Polygon Amoy (chain 80002) |

## License

GPL-3.0
