import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDeployment } from './_lib/chain'

export default function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const d = getDeployment()
    res.json({
      ready: true,
      network: 'Polygon Amoy (80002)',
      token: d.token,
      identity_registry: d.identityRegistry,
      trusted_issuers_registry: d.trustedIssuersRegistry,
      claim_topics_registry: d.claimTopicsRegistry,
      compliance: d.compliance,
      claim_issuer: d.claimIssuer,
      deployer: d.deployerAddress,
      claim_signer: d.claimSignerAddress,
    })
  } catch (e) {
    res.status(503).json({ error: (e as Error).message })
  }
}
