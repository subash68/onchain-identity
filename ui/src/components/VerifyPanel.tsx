import { useState } from 'react'
import { verifyIdentity } from '../api'
import type { VerifyResponse, TopicCheck, ClaimCheck } from '../api'

function trunc(addr: string) {
  return `${addr.slice(0, 10)}…${addr.slice(-6)}`
}

function copy(text: string) {
  navigator.clipboard.writeText(text)
}

function CheckIcon({ ok }: { ok: boolean }) {
  return ok
    ? <span style={{ color: 'var(--success)', fontWeight: 700 }}>✓</span>
    : <span style={{ color: '#ef4444', fontWeight: 700 }}>✗</span>
}

function ClaimRow({ claim }: { claim: ClaimCheck }) {
  const [open, setOpen] = useState(false)
  const allGood = claim.issuer_trusted && claim.signature_valid

  return (
    <div style={{
      background: 'var(--surface)',
      border: `1px solid ${allGood ? 'rgba(34,197,94,.25)' : 'rgba(239,68,68,.2)'}`,
      borderRadius: 6,
      overflow: 'hidden',
    }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '9px 12px', cursor: 'pointer',
          fontSize: 12,
        }}
      >
        <CheckIcon ok={allGood} />
        <span style={{ fontFamily: 'var(--mono)', color: 'var(--text-dim)', flex: 1 }}>
          {trunc(claim.claim_id)}
        </span>
        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{open ? '▲' : '▼'}</span>
      </div>

      {open && (
        <div style={{ padding: '0 12px 12px', borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          {/* Issuer */}
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3 }}>
              Issuer
            </div>
            <span
              className="addr"
              onClick={() => copy(claim.issuer)}
              title={claim.issuer}
            >
              {trunc(claim.issuer)}
            </span>
          </div>

          {/* Check rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <CheckIcon ok={claim.issuer_trusted} />
              <span style={{ color: claim.issuer_trusted ? 'var(--text)' : '#ef4444' }}>
                Issuer is in TrustedIssuersRegistry
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <CheckIcon ok={claim.signature_valid} />
              <span style={{ color: claim.signature_valid ? 'var(--text)' : '#ef4444' }}>
                Signature valid (CLAIM_SIGNER_KEY on issuer)
              </span>
            </div>
          </div>

          {/* Claim ID */}
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3 }}>
              Claim ID
            </div>
            <span
              className="addr"
              onClick={() => copy(claim.claim_id)}
              title={claim.claim_id}
              style={{ fontSize: 11 }}
            >
              {claim.claim_id.slice(0, 18)}…
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

function AdditionalClaimBlock({ t }: { t: TopicCheck }) {
  return (
    <div style={{
      background: 'var(--surface-2)',
      border: '1px solid var(--border)',
      borderRadius: 8,
      padding: '14px 16px',
      marginBottom: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.claims.length > 0 ? 10 : 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 14 }}>📋</span>
          <span style={{ fontWeight: 600, fontSize: 13 }}>{t.topic_label}</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, padding: '1px 6px' }}>
            supplementary
          </span>
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {t.claims_found} claim{t.claims_found !== 1 ? 's' : ''} on-chain
        </span>
      </div>
      {t.claims_found === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 10px', background: 'var(--surface)', borderRadius: 5 }}>
          Claim recorded but not yet confirmed on-chain
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {t.claims.map(c => (
            <div key={c.claim_id} style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: '9px 12px',
              fontSize: 12,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <CheckIcon ok={c.signature_valid} />
                <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>Signature valid</span>
                <span style={{ fontFamily: 'var(--mono)', color: 'var(--text-dim)', marginLeft: 'auto' }}>
                  {c.claim_id.slice(0, 14)}…
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Issuer: <span style={{ fontFamily: 'var(--mono)', color: 'var(--text-dim)' }}>{c.issuer.slice(0, 14)}…{c.issuer.slice(-6)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function TopicBlock({ t }: { t: TopicCheck }) {
  return (
    <div style={{
      background: 'var(--surface-2)',
      border: `1px solid ${t.satisfied ? 'rgba(34,197,94,.3)' : 'var(--border)'}`,
      borderRadius: 8,
      padding: '14px 16px',
      marginBottom: 10,
    }}>
      {/* Topic header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckIcon ok={t.satisfied} />
          <span style={{ fontWeight: 600, fontSize: 13 }}>{t.topic_label}</span>
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {t.claims_found} claim{t.claims_found !== 1 ? 's' : ''} found
        </span>
      </div>

      {t.claims_found === 0 ? (
        <div style={{ fontSize: 12, color: '#ef4444', padding: '8px 10px', background: 'rgba(239,68,68,.07)', borderRadius: 5 }}>
          No claim for this topic on the identity contract
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {t.claims.map(c => <ClaimRow key={c.claim_id} claim={c} />)}
        </div>
      )}
    </div>
  )
}

export default function VerifyPanel() {
  const [address, setAddress]     = useState('')
  const [loading, setLoading]     = useState(false)
  const [result, setResult]       = useState<VerifyResponse | null>(null)
  const [error, setError]         = useState<string | null>(null)

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    const addr = address.trim()
    if (!addr) return
    setLoading(true)
    setResult(null)
    setError(null)
    try {
      setResult(await verifyIdentity(addr))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Verify Any Identity</span>
      </div>

      {/* Input */}
      <form onSubmit={handleVerify} style={{ display: 'flex', gap: 10, marginBottom: result || error ? 20 : 0 }}>
        <input
          type="text"
          placeholder="Enter any wallet address (0x…)"
          value={address}
          onChange={e => setAddress(e.target.value)}
          disabled={loading}
          style={{
            flex: 1,
            background: 'var(--surface-2)', border: '1px solid var(--border)',
            borderRadius: 6, padding: '9px 12px',
            color: 'var(--text)', fontSize: 13, fontFamily: 'var(--mono)',
            outline: 'none',
          }}
          onFocus={e => e.currentTarget.style.borderColor = 'var(--primary)'}
          onBlur={e => e.currentTarget.style.borderColor = 'var(--border)'}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!address.trim() || loading}
        >
          {loading ? <><span className="spinner" /> Verifying…</> : 'Verify'}
        </button>
      </form>

      {/* Error */}
      {error && (
        <div style={{ color: '#fecaca', background: '#450a0a', border: '1px solid #7f1d1d', borderRadius: 6, padding: '10px 14px', fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Results */}
      {result && (
        <div>
          {/* Summary */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 16px', borderRadius: 8, marginBottom: 16,
            background: result.is_verified ? 'rgba(34,197,94,.08)' : 'rgba(245,158,11,.08)',
            border: `1px solid ${result.is_verified ? 'rgba(34,197,94,.25)' : 'rgba(245,158,11,.25)'}`,
          }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.06em' }}>
                Wallet
              </div>
              <span
                className="addr"
                onClick={() => copy(result.wallet)}
                title={result.wallet}
              >
                {result.wallet}
              </span>
            </div>
            {result.is_verified
              ? <span className="badge badge-verified" style={{ fontSize: 13 }}><span className="dot dot-g" /> Verified</span>
              : <span className="badge badge-pending" style={{ fontSize: 13 }}><span className="dot dot-y" /> Not Verified</span>}
          </div>

          {/* Identity contract */}
          {result.identity_contract ? (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>
                Identity Contract
              </div>
              <span
                className="addr"
                onClick={() => copy(result.identity_contract!)}
                title={result.identity_contract}
              >
                {result.identity_contract}
              </span>
            </div>
          ) : (
            <div style={{ marginBottom: 16, color: '#ef4444', fontSize: 13 }}>
              This wallet has no registered identity contract
            </div>
          )}

          {/* Required topics */}
          {(() => {
            const required = result.topics.filter(t => t.required)
            const additional = result.topics.filter(t => !t.required)
            return (
              <>
                {required.length > 0 && (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>
                      Required Topics ({required.filter(t => t.satisfied).length}/{required.length} satisfied)
                    </div>
                    {required.map(t => <TopicBlock key={t.topic} t={t} />)}
                  </>
                )}
                {additional.length > 0 && (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10, marginTop: required.length > 0 ? 20 : 0 }}>
                      Additional Claims ({additional.length})
                    </div>
                    {additional.map(t => <AdditionalClaimBlock key={t.topic} t={t} />)}
                  </>
                )}
              </>
            )
          })()}
        </div>
      )}
    </div>
  )
}
