const BASE = '/api'

export interface Identity {
  wallet_address: string
  identity_contract: string
  country_code: number
  is_verified: boolean
  has_kyc_claim: boolean
}

export interface DeploymentStatus {
  ready: boolean
  network: string
  token: string
  identity_registry: string
  trusted_issuers_registry: string
  claim_topics_registry: string
  compliance: string
  claim_issuer: string
  deployer: string
  claim_signer: string
}

export async function getStatus(): Promise<DeploymentStatus> {
  const res = await fetch(`${BASE}/status`)
  if (res.status === 503) throw new Error('503: deploying')
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function listIdentities(): Promise<Identity[]> {
  const res = await fetch(`${BASE}/identities`)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function createIdentity(
  wallet_address: string,
  country_code: number,
): Promise<Identity> {
  const res = await fetch(`${BASE}/identities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet_address, country_code }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function issueClaim(wallet_address: string): Promise<void> {
  const res = await fetch(`${BASE}/identities/${wallet_address}/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: 1 }),
  })
  if (!res.ok) throw new Error(await res.text())
}
