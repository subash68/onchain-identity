import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getAddress, createPublicClient, http, zeroAddress, type Address, type Hex } from 'viem'
import { polygonAmoy } from 'viem/chains'
import { getDeployment } from '../_lib/chain'

// All known ONCHAINID claim topics — must match CLAIM_TOPICS in IdentityDetailModal.tsx
// and the MAP in api/_lib/topics.ts
const ALL_KNOWN_TOPICS = [
  1, 2, 3,
  10101000100000, 10101000100001, 10101000100002, 10101000100003, 10101000100004,
  10101000200000, 10101000200001, 10101000200002, 10101000200008, 10101000200009,
  10101000300002, 10101000300003, 10101000300004, 10101000300005, 10101000300006,
]
import {
  IDENTITY_ABI,
  IDENTITY_REGISTRY_ABI,
  CLAIM_TOPICS_REGISTRY_ABI,
  TRUSTED_ISSUERS_REGISTRY_ABI,
  CLAIM_ISSUER_ABI,
} from '../_lib/abis'
import { topicLabel } from '../_lib/topics'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).end()

  try {
    const deployment = getDeployment()
    const walletAddr = getAddress(req.query.address as string) as Address
    const publicClient = createPublicClient({ chain: polygonAmoy, transport: http(process.env.RPC_URL!) })

    const registry = { address: deployment.identityRegistry, abi: IDENTITY_REGISTRY_ABI }

    const [isVerified, identityAddr, requiredTopics] = await Promise.all([
      publicClient.readContract({ ...registry, functionName: 'isVerified', args: [walletAddr] }),
      publicClient.readContract({ ...registry, functionName: 'identity', args: [walletAddr] }),
      publicClient.readContract({ address: deployment.claimTopicsRegistry, abi: CLAIM_TOPICS_REGISTRY_ABI, functionName: 'getClaimTopics' }),
    ])

    const resolvedIdentity = identityAddr === zeroAddress ? null : identityAddr as Address

    const requiredTopicNums = new Set(requiredTopics.map(t => Number(t)))
    const topicChecks: object[] = []

    // ── Required topics (determine isVerified)
    for (const rawTopic of requiredTopics) {
      const topicNum = Number(rawTopic)
      const claimChecks: object[] = []
      let topicSatisfied = false

      if (resolvedIdentity) {
        const identity = { address: resolvedIdentity, abi: IDENTITY_ABI }
        const claimIds = await publicClient.readContract({ ...identity, functionName: 'getClaimIdsByTopic', args: [rawTopic] })

        for (const claimId of claimIds as Hex[]) {
          const [, , issuerAddr, claimSig, claimData] = await publicClient.readContract({ ...identity, functionName: 'getClaim', args: [claimId] })

          const issuerTrusted = await publicClient.readContract({
            address: deployment.trustedIssuersRegistry,
            abi: TRUSTED_ISSUERS_REGISTRY_ABI,
            functionName: 'hasClaimTopic',
            args: [issuerAddr, rawTopic],
          })

          let sigValid = false
          if (issuerTrusted) {
            sigValid = await publicClient.readContract({
              address: issuerAddr,
              abi: CLAIM_ISSUER_ABI,
              functionName: 'isClaimValid',
              args: [resolvedIdentity, rawTopic, claimSig, claimData],
            })
          }

          if (issuerTrusted && sigValid) topicSatisfied = true
          claimChecks.push({
            claim_id: claimId,
            issuer: issuerAddr,
            issuer_trusted: issuerTrusted,
            signature_valid: sigValid,
          })
        }
      }

      topicChecks.push({
        topic: topicNum,
        topic_label: topicLabel(topicNum),
        required: true,
        claims_found: claimChecks.length,
        satisfied: topicSatisfied,
        claims: claimChecks,
      })
    }

    // ── Additional claims (not in required topics)
    // Probe all known ONCHAINID topics via getClaimIdsByTopic to avoid eth_getLogs block-range limits.
    if (resolvedIdentity) {
      const seenTopics = new Set(ALL_KNOWN_TOPICS)

      for (const topicNum of seenTopics) {
        if (requiredTopicNums.has(topicNum)) continue

        const rawTopic = BigInt(topicNum)
        const identity = { address: resolvedIdentity, abi: IDENTITY_ABI }
        const claimIds = await publicClient.readContract({ ...identity, functionName: 'getClaimIdsByTopic', args: [rawTopic] })
        if ((claimIds as Hex[]).length === 0) continue // no claims for this topic, skip
        const claimChecks: object[] = []

        for (const claimId of claimIds as Hex[]) {
          const [, , issuerAddr, claimSig, claimData] = await publicClient.readContract({ ...identity, functionName: 'getClaim', args: [claimId] })
          let sigValid = false
          try {
            sigValid = await publicClient.readContract({
              address: issuerAddr,
              abi: CLAIM_ISSUER_ABI,
              functionName: 'isClaimValid',
              args: [resolvedIdentity, rawTopic, claimSig, claimData],
            })
          } catch { /* issuer may not implement ClaimIssuer */ }

          claimChecks.push({
            claim_id: claimId,
            issuer: issuerAddr,
            issuer_trusted: false,
            signature_valid: sigValid,
          })
        }

        topicChecks.push({
          topic: topicNum,
          topic_label: topicLabel(topicNum),
          required: false,
          claims_found: claimChecks.length,
          satisfied: false,
          claims: claimChecks,
        })
      }
    }

    res.json({
      wallet: walletAddr,
      identity_contract: resolvedIdentity,
      is_verified: isVerified,
      topics: topicChecks,
    })
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: (e as Error).message })
  }
}
