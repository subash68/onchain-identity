import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getAddress, createPublicClient, http, type Address } from 'viem'
import { polygonAmoy } from 'viem/chains'
import { put, list } from '@vercel/blob'
import { getDeployment, createIdentity } from '../_lib/chain'
import { IDENTITY_REGISTRY_ABI } from '../_lib/abis'

export const maxDuration = 60

// ── Blob-backed wallet store ─────────────────────────────────────────────────
// Stores a JSON array of { wallet, identity, country } in a single Blob file.
// This avoids eth_getLogs block-range limits on free-tier RPCs.

const BLOB_PATHNAME = 'identities.json'

interface WalletRecord {
  wallet: Address
  identity: Address
  country: number
}

async function readWallets(): Promise<WalletRecord[]> {
  try {
    const { blobs } = await list({ prefix: BLOB_PATHNAME })
    const blob = blobs.find(b => b.pathname === BLOB_PATHNAME)
    if (!blob) return []
    // Private blobs require Authorization header with the RW token
    const r = await fetch(blob.url, {
      headers: { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}` },
    })
    if (!r.ok) return []
    return (await r.json()) as WalletRecord[]
  } catch {
    return []
  }
}

async function writeWallets(wallets: WalletRecord[]): Promise<void> {
  await put(BLOB_PATHNAME, JSON.stringify(wallets), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
  })
}

async function upsertWallet(record: WalletRecord): Promise<void> {
  const list = await readWallets()
  const idx = list.findIndex(w => w.wallet.toLowerCase() === record.wallet.toLowerCase())
  if (idx >= 0) list[idx] = record
  else list.push(record)
  await writeWallets(list)
}

// ── Handler ──────────────────────────────────────────────────────────────────

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(204).end()

  try {
    const deployment = getDeployment()

    if (req.method === 'GET') {
      const wallets = await readWallets()
      const publicClient = createPublicClient({ chain: polygonAmoy, transport: http(process.env.RPC_URL!) })

      const records = await Promise.all(wallets.map(async ({ wallet, identity, country }) => {
        const [verified, countryOnChain] = await Promise.all([
          publicClient.readContract({ address: deployment.identityRegistry, abi: IDENTITY_REGISTRY_ABI, functionName: 'isVerified', args: [wallet] }),
          publicClient.readContract({ address: deployment.identityRegistry, abi: IDENTITY_REGISTRY_ABI, functionName: 'investorCountry', args: [wallet] }),
        ])
        return {
          wallet_address: wallet,
          identity_contract: identity,
          country_code: Number(countryOnChain) || country,
          is_verified: verified,
          has_kyc_claim: false,
        }
      }))

      return res.json(records)
    }

    if (req.method === 'POST') {
      const { wallet_address, country_code } = req.body as { wallet_address: string; country_code: number }
      if (!wallet_address) return res.status(400).json({ error: 'wallet_address required' })
      if (!country_code) return res.status(400).json({ error: 'country_code required' })

      const walletAddr = getAddress(wallet_address) as Address
      const identityAddr = await createIdentity(walletAddr, country_code, deployment)

      // Persist to Blob so GET /api/identities can list it without eth_getLogs
      await upsertWallet({ wallet: walletAddr, identity: identityAddr, country: country_code })

      return res.json({
        wallet_address: walletAddr,
        identity_contract: identityAddr,
        country_code,
        is_verified: false,
        has_kyc_claim: false,
      })
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: (e as Error).message })
  }
}
