import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getAddress, createPublicClient, http, zeroAddress, type Address, type Hex } from 'viem'
import { polygonAmoy } from 'viem/chains'
import { getDeployment } from '../../_lib/chain'
import { IDENTITY_ABI, IDENTITY_REGISTRY_ABI } from '../../_lib/abis'
import { topicLabel } from '../../_lib/topics'

// All known ONCHAINID claim topics — must match CLAIM_TOPICS in IdentityDetailModal.tsx
// and the MAP in api/_lib/topics.ts
const ALL_KNOWN_TOPICS = [
  1, 2, 3,
  10101000100000, 10101000100001, 10101000100002, 10101000100003, 10101000100004,
  10101000200000, 10101000200001, 10101000200002, 10101000200008, 10101000200009,
  10101000300002, 10101000300003, 10101000300004, 10101000300005, 10101000300006,
]

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).end()

  try {
    const deployment = getDeployment()
    const walletAddr = getAddress(req.query.address as string) as Address

    const publicClient = createPublicClient({ chain: polygonAmoy, transport: http(process.env.RPC_URL!) })

    const [identityAddr, verified, country] = await Promise.all([
      publicClient.readContract({ address: deployment.identityRegistry, abi: IDENTITY_REGISTRY_ABI, functionName: 'identity', args: [walletAddr] }),
      publicClient.readContract({ address: deployment.identityRegistry, abi: IDENTITY_REGISTRY_ABI, functionName: 'isVerified', args: [walletAddr] }),
      publicClient.readContract({ address: deployment.identityRegistry, abi: IDENTITY_REGISTRY_ABI, functionName: 'investorCountry', args: [walletAddr] }),
    ])

    if (identityAddr === zeroAddress) {
      return res.status(404).json({ error: 'Identity not registered' })
    }

    const identity = { address: identityAddr as Address, abi: IDENTITY_ABI }
    const claims: object[] = []

    // Probe each known topic for claims via getClaimIdsByTopic — avoids eth_getLogs block-range limits
    for (const topicNum of ALL_KNOWN_TOPICS) {
      const rawTopic = BigInt(topicNum)
      const claimIds = await publicClient.readContract({ ...identity, functionName: 'getClaimIdsByTopic', args: [rawTopic] }) as Hex[]
      for (const claimId of claimIds) {
        const [, , issuerAddr] = await publicClient.readContract({ ...identity, functionName: 'getClaim', args: [claimId] })
        claims.push({
          id: claimId,
          topic: topicNum,
          topic_label: topicLabel(topicNum),
          issuer: issuerAddr,
          created_at: new Date().toISOString(),
        })
      }
    }

    res.json({
      wallet_address: walletAddr,
      identity_contract: identityAddr,
      country_code: Number(country),
      created_at: new Date().toISOString(),
      is_verified: verified,
      claims,
    })
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: (e as Error).message })
  }
}
