import type { Identity } from '../api'

interface Props {
  identities: Identity[]
  actionLoading: string | null
  onIssueClaim: (wallet: string, topic: number) => void
  onRowClick: (wallet: string) => void
}

const COUNTRIES: Record<number, string> = {
  840: '🇺🇸 US', 826: '🇬🇧 UK', 276: '🇩🇪 DE',
  250: '🇫🇷 FR', 392: '🇯🇵 JP', 36:  '🇦🇺 AU',
  124: '🇨🇦 CA', 702: '🇸🇬 SG',
}

function trunc(addr: string) {
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`
}

const CopyIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

export default function IdentityTable({ identities, actionLoading, onIssueClaim, onRowClick }: Props) {
  const copy = (e: React.MouseEvent, text: string) => {
    e.stopPropagation()
    navigator.clipboard.writeText(text)
  }

  if (identities.length === 0) {
    return (
      <div className="empty">
        <h3>No identities registered yet</h3>
        <p>Click "Register Identity" to deploy an ONCHAINID on-chain.</p>
      </div>
    )
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Wallet</th>
            <th>Identity Contract</th>
            <th>Country</th>
            <th>KYC Claim</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {identities.map(id => {
            const busy = actionLoading === id.wallet_address
            return (
              <tr
                key={id.wallet_address}
                onClick={() => onRowClick(id.wallet_address)}
                style={{ cursor: 'pointer' }}
              >
                <td>
                  <span className="addr" title={id.wallet_address} onClick={e => copy(e, id.wallet_address)}>
                    {trunc(id.wallet_address)} <CopyIcon />
                  </span>
                </td>
                <td>
                  <span className="addr" title={id.identity_contract} onClick={e => copy(e, id.identity_contract)}>
                    {trunc(id.identity_contract)} <CopyIcon />
                  </span>
                </td>
                <td style={{ color: 'var(--text-dim)' }}>
                  {COUNTRIES[id.country_code] ?? `#${id.country_code}`}
                </td>
                <td>
                  {id.has_kyc_claim
                    ? <span className="badge badge-kyc">KYC ✓</span>
                    : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>}
                </td>
                <td>
                  {id.is_verified
                    ? <span className="badge badge-verified"><span className="dot dot-g" /> Verified</span>
                    : <span className="badge badge-pending"><span className="dot dot-y" /> Pending</span>}
                </td>
                <td onClick={e => e.stopPropagation()}>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={id.has_kyc_claim || actionLoading !== null}
                    onClick={() => onIssueClaim(id.wallet_address, 1)}
                  >
                    {busy && <span className="spinner" />}
                    {id.has_kyc_claim ? 'Claimed' : 'Issue KYC'}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div style={{ padding: '8px 16px', fontSize: 11, color: 'var(--text-muted)', borderTop: '1px solid var(--border)' }}>
        Click a row to view identity details and claims
      </div>
    </div>
  )
}
