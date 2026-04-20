import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getAddress, createPublicClient, http, zeroAddress, type Address } from 'viem'
import { polygonAmoy } from 'viem/chains'
import { getDeployment, issueClaim } from '../../_lib/chain'
import { IDENTITY_REGISTRY_ABI } from '../../_lib/abis'

export const maxDuration = 60

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).end()

  try {
    const deployment = getDeployment()
    const walletAddr = getAddress(req.query.address as string) as Address
    const topic: number = req.body?.topic ?? 1

    const publicClient = createPublicClient({ chain: polygonAmoy, transport: http(process.env.RPC_URL!) })
    const identityAddr = await publicClient.readContract({
      address: deployment.identityRegistry,
      abi: IDENTITY_REGISTRY_ABI,
      functionName: 'identity',
      args: [walletAddr],
    })

    if (identityAddr === zeroAddress) {
      return res.status(404).json({ error: 'Identity not registered for this wallet' })
    }

    await issueClaim(walletAddr, identityAddr as Address, topic, deployment)

    res.status(200).end()
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: (e as Error).message })
  }
}
