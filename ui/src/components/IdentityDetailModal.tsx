import { useEffect, useState } from 'react'
import { getIdentity } from '../api'
import type { IdentityDetail } from '../api'

interface Props {
  walletAddress: string
  onClose: () => void
  onIssueClaim: (wallet: string, topic: number) => void
  actionLoading: string | null
}

const CLAIM_TOPICS: { topic: number; label: string }[] = [
  { topic: 1,              label: 'KYC (topic 1)' },
  { topic: 2,              label: 'AML (topic 2)' },
  { topic: 3,              label: 'Accredited Investor (topic 3)' },
  { topic: 10101000100000, label: 'Individual Investor' },
  { topic: 10101000100001, label: 'Basic Identity' },
  { topic: 10101000100002, label: 'Contact Address' },
  { topic: 10101000100003, label: 'Sovereign Identity' },
  { topic: 10101000100004, label: 'Politically Exposed Person' },
  { topic: 10101000200000, label: 'Institutional Investor' },
  { topic: 10101000200001, label: 'Institution Information' },
  { topic: 10101000200002, label: 'Institution Details' },
  { topic: 10101000200008, label: 'Legal Identification' },
  { topic: 10101000200009, label: 'Institutional Role' },
  { topic: 10101000300002, label: 'Country' },
  { topic: 10101000300003, label: 'AML Status' },
  { topic: 10101000300004, label: 'ETH Wallets' },
  { topic: 10101000300005, label: 'Bank Accounts' },
  { topic: 10101000300006, label: 'Crypto Accounts' },
]

const COUNTRIES: Record<number, string> = {
  840: '🇺🇸 United States', 826: '🇬🇧 United Kingdom', 276: '🇩🇪 Germany',
  250: '🇫🇷 France',        392: '🇯🇵 Japan',          36:  '🇦🇺 Australia',
  124: '🇨🇦 Canada',        702: '🇸🇬 Singapore',
}

function Field({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  const copy = () => navigator.clipboard.writeText(value)
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>
        {label}
      </div>
      <div
        onClick={copy}
        title="Click to copy"
        style={{
          fontFamily: mono ? 'var(--mono)' : 'inherit',
          fontSize: mono ? 12 : 13,
          color: 'var(--text)',
          background: 'var(--surface-2)',
          border: '1px solid var(--border)',
          borderRadius: 6,
          padding: '8px 12px',
          cursor: 'pointer',
          wordBreak: 'break-all',
          transition: 'border-color .15s',
        }}
        onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
        onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border)')}
      >
        {value}
      </div>
    </div>
  )
}

export default function IdentityDetailModal({ walletAddress, onClose, onIssueClaim, actionLoading }: Props) {
  const [detail, setDetail]         = useState<IdentityDetail | null>(null)
  const [error, setError]           = useState<string | null>(null)
  const [selectedTopic, setSelectedTopic] = useState(1)

  useEffect(() => {
    getIdentity(walletAddress)
      .then(setDetail)
      .catch(e => setError((e as Error).message))
  }, [walletAddress])

  const busy = actionLoading === walletAddress

  return (
    <div
      className="overlay"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="modal" style={{ maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <div className="modal-title" style={{ marginBottom: 4 }}>Identity Details</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
              {walletAddress.slice(0, 12)}…{walletAddress.slice(-8)}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none', border: 'none', color: 'var(--text-muted)',
              cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: '0 4px',
            }}
          >
            ×
          </button>
        </div>

        {/* Loading */}
        {!detail && !error && (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}>
            <span className="spinner" style={{ width: 20, height: 20 }} />
          </div>
        )}

        {/* Error */}
        {error && (
          <div style={{ color: '#fecaca', background: '#450a0a', border: '1px solid #7f1d1d', borderRadius: 6, padding: '12px 14px', fontSize: 13 }}>
            {error}
          </div>
        )}

        {/* Content */}
        {detail && (
          <>
            {/* Status badge */}
            <div style={{ marginBottom: 20 }}>
              {detail.is_verified
                ? <span className="badge badge-verified"><span className="dot dot-g" /> Verified</span>
                : <span className="badge badge-pending"><span className="dot dot-y" /> Pending — KYC claim required</span>}
            </div>

            {/* Identity fields */}
            <Field label="Wallet Address"      value={detail.wallet_address}    mono />
            <Field label="Identity Contract"   value={detail.identity_contract} mono />
            <Field
              label="Country"
              value={COUNTRIES[detail.country_code] ?? `ISO-3166 #${detail.country_code}`}
            />
            <Field label="Registered"          value={detail.created_at + ' UTC'} />

            {/* Claims section */}
            <div style={{ marginTop: 24 }}>
              <div style={{
                fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
                textTransform: 'uppercase', letterSpacing: '.08em',
                marginBottom: 12,
              }}>
                Claims ({detail.claims.length})
              </div>

              {/* Topic picker + issue button */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 14, alignItems: 'center' }}>
                <select
                  value={selectedTopic}
                  onChange={e => setSelectedTopic(Number(e.target.value))}
                  disabled={actionLoading !== null}
                  style={{
                    flex: 1, background: 'var(--surface-2)', border: '1px solid var(--border)',
                    borderRadius: 6, padding: '8px 10px', color: 'var(--text)',
                    fontSize: 12, fontFamily: 'inherit', outline: 'none',
                  }}
                >
                  {CLAIM_TOPICS.map(({ topic, label }) => (
                    <option key={topic} value={topic}>{label}</option>
                  ))}
                </select>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={actionLoading !== null}
                  onClick={() => onIssueClaim(walletAddress, selectedTopic)}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {busy && <span className="spinner" />}
                  + Issue Claim
                </button>
              </div>

              {detail.claims.length === 0 ? (
                <div style={{
                  textAlign: 'center', padding: '20px 16px',
                  background: 'var(--surface-2)', borderRadius: 6,
                  border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 13,
                }}>
                  No claims issued yet
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {detail.claims.map(claim => (
                    <div key={claim.id} style={{
                      background: 'var(--surface-2)',
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      padding: '12px 14px',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span className="badge badge-kyc">{claim.topic_label}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{claim.created_at} UTC</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '.05em' }}>
                        Issuer
                      </div>
                      <div
                        style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-dim)', cursor: 'pointer', wordBreak: 'break-all' }}
                        onClick={() => navigator.clipboard.writeText(claim.issuer)}
                        title="Click to copy"
                      >
                        {claim.issuer}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
