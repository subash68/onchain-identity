import type { DeploymentStatus } from '../api'

interface Props { status: DeploymentStatus }

type AddrKey = 'token' | 'identity_registry' | 'trusted_issuers_registry' |
               'claim_topics_registry' | 'compliance' | 'claim_issuer' |
               'deployer' | 'claim_signer'

const LABELS: [AddrKey, string][] = [
  ['token',                    'Token (WST)'],
  ['identity_registry',        'Identity Registry'],
  ['trusted_issuers_registry', 'Trusted Issuers Registry'],
  ['claim_topics_registry',    'Claim Topics Registry'],
  ['compliance',               'Basic Compliance'],
  ['claim_issuer',             'Claim Issuer'],
  ['deployer',                 'Deployer'],
  ['claim_signer',             'Claim Signer'],
]

function trunc(addr: string) {
  return `${addr.slice(0, 10)}…${addr.slice(-6)}`
}

export default function StatusPanel({ status }: Props) {
  const copy = (text: string) => navigator.clipboard.writeText(text)

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Deployment</span>
        <span className="badge badge-verified">
          <span className="dot dot-g" /> {status.network}
        </span>
      </div>
      <div className="status-grid">
        {LABELS.map(([key, label]) => (
          <div
            key={key}
            className="status-item"
            title={`${status[key]} — click to copy`}
            onClick={() => copy(status[key])}
          >
            <div className="status-label">{label}</div>
            <div className="status-value">{trunc(status[key])}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
