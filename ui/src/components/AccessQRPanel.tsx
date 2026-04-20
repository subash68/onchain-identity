import { useState, useEffect, useRef, useCallback } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { getIdentity } from '../api'
import type { Identity, IdentityDetail } from '../api'

const TTL = 60 // seconds

const COUNTRY_NAMES: Record<number, string> = {
  840: '🇺🇸 United States', 826: '🇬🇧 United Kingdom',
  276: '🇩🇪 Germany',       250: '🇫🇷 France',
  392: '🇯🇵 Japan',         36:  '🇦🇺 Australia',
  124: '🇨🇦 Canada',        702: '🇸🇬 Singapore',
}

function makePayload(detail: IdentityDetail): string {
  const iat = Math.floor(Date.now() / 1000)
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map(b => b.toString(16).padStart(2, '0')).join('')
  return JSON.stringify({
    v: 1,
    wallet: detail.wallet_address,
    identity: detail.identity_contract,
    iat,
    exp: iat + TTL,
    nonce,
  })
}

interface Props {
  identities: Identity[]
}

export default function AccessQRPanel({ identities }: Props) {
  const [selectedWallet, setSelectedWallet] = useState('')
  const [detail, setDetail]                 = useState<IdentityDetail | null>(null)
  const [loadingDetail, setLoadingDetail]   = useState(false)
  const [error, setError]                   = useState<string | null>(null)
  const [qrPayload, setQrPayload]           = useState('')
  const [timeLeft, setTimeLeft]             = useState(TTL)
  const timerRef                            = useRef<ReturnType<typeof setInterval> | null>(null)

  // Fetch identity detail when selection changes
  useEffect(() => {
    if (!selectedWallet) { setDetail(null); setQrPayload(''); return }
    setLoadingDetail(true)
    setError(null)
    getIdentity(selectedWallet)
      .then(d => {
        setDetail(d)
        setQrPayload(makePayload(d))
        setTimeLeft(TTL)
      })
      .catch(e => setError((e as Error).message))
      .finally(() => setLoadingDetail(false))
  }, [selectedWallet])

  // Countdown + auto-regenerate
  const regenerate = useCallback(() => {
    if (!detail) return
    setQrPayload(makePayload(detail))
    setTimeLeft(TTL)
  }, [detail])

  useEffect(() => {
    if (!qrPayload) { if (timerRef.current) clearInterval(timerRef.current); return }
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) { regenerate(); return TTL }
        return t - 1
      })
    }, 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [qrPayload, regenerate])

  const selectedMeta = identities.find(i => i.wallet_address === selectedWallet)
  const isUnverified = selectedMeta && !selectedMeta.is_verified

  // Countdown color
  const barColor    = timeLeft <= 10 ? '#ef4444' : timeLeft <= 20 ? '#f59e0b' : '#22c55e'
  const barPct      = (timeLeft / TTL) * 100

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">🔑 Building Access QR</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Select a verified identity — a short-lived QR is generated for building entry
        </span>
      </div>

      {/* Identity selector */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>
          Identity
        </label>
        <select
          value={selectedWallet}
          onChange={e => setSelectedWallet(e.target.value)}
          style={{ width: '100%', maxWidth: 540, background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 6, padding: '10px 12px', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', outline: 'none' }}
        >
          <option value="">— Select identity —</option>
          {identities.map(i => (
            <option key={i.wallet_address} value={i.wallet_address}>
              {i.wallet_address.slice(0, 10)}…{i.wallet_address.slice(-6)}
              {'  '}
              {i.is_verified ? '✓ Verified' : '⚠ Not verified'}
            </option>
          ))}
        </select>
      </div>

      {/* Unverified warning */}
      {isUnverified && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(245,158,11,.1)', border: '1px solid rgba(245,158,11,.3)', borderRadius: 8, padding: '12px 16px', marginBottom: 20, color: '#f59e0b', fontSize: 13 }}>
          <span style={{ fontSize: 18 }}>⚠</span>
          <span>This identity has not been verified. The building system will deny access even with a valid QR code. Issue a KYC claim first.</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ color: '#ef4444', fontSize: 13, marginBottom: 16 }}>
          Failed to load identity: {error}
        </div>
      )}

      {/* Loading */}
      {loadingDetail && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', padding: '40px 0' }}>
          <span className="spinner" style={{ width: 18, height: 18 }} />
          Loading identity…
        </div>
      )}

      {/* QR + detail */}
      {qrPayload && detail && !loadingDetail && (
        <div style={{ display: 'flex', gap: 40, alignItems: 'flex-start', flexWrap: 'wrap' }}>

          {/* Left — QR code + countdown */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, minWidth: 232 }}>
            {/* QR frame */}
            <div style={{ background: '#ffffff', padding: 16, borderRadius: 12, boxShadow: '0 0 0 1px rgba(255,255,255,.1)', position: 'relative' }}>
              <QRCodeSVG
                value={qrPayload}
                size={200}
                level="M"
                marginSize={0}
              />
              {/* Expiry overlay when < 6s */}
              {timeLeft <= 5 && (
                <div style={{ position: 'absolute', inset: 0, borderRadius: 12, background: 'rgba(239,68,68,.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: 16 }}>
                  Refreshing…
                </div>
              )}
            </div>

            {/* Countdown bar */}
            <div style={{ width: '100%' }}>
              <div style={{ height: 6, background: 'var(--surface-2)', borderRadius: 3, overflow: 'hidden', marginBottom: 8 }}>
                <div style={{ height: '100%', width: `${barPct}%`, background: barColor, borderRadius: 3, transition: 'width 1s linear, background .5s' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 13, color: barColor, fontWeight: 600 }}>
                  ⏱ {timeLeft}s
                </span>
                <button className="btn btn-ghost btn-sm" onClick={regenerate}>
                  ↺ Regenerate
                </button>
              </div>
            </div>

            <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>
              Present this QR at the building scanner.<br/>
              Automatically refreshes every {TTL}s.
            </div>
          </div>

          {/* Right — Identity summary */}
          <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Status badge */}
            <div style={{ marginBottom: 4 }}>
              {detail.is_verified
                ? <span className="badge badge-verified">✓ Verified — Access Eligible</span>
                : <span className="badge badge-pending">⚠ Not Verified — Access Denied</span>
              }
            </div>

            {/* Fields */}
            {[
              { label: 'Wallet Address', value: detail.wallet_address, mono: true },
              { label: 'Identity Contract', value: detail.identity_contract, mono: true },
              { label: 'Country', value: COUNTRY_NAMES[detail.country_code] ?? String(detail.country_code) },
              { label: 'Registered', value: new Date(detail.created_at).toUTCString() },
              { label: 'Claims Issued', value: `${detail.claims.length} claim${detail.claims.length !== 1 ? 's' : ''}` },
            ].map(({ label, value, mono }) => (
              <div key={label} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 6, padding: '10px 14px' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 3 }}>{label}</div>
                <div style={{ fontFamily: mono ? 'var(--mono)' : 'inherit', fontSize: mono ? 12 : 13, color: 'var(--text-dim)', wordBreak: 'break-all' }}>{value}</div>
              </div>
            ))}

            {/* QR Payload preview (collapsed/dim) */}
            <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 6, padding: '10px 14px' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>QR Payload</div>
              <pre style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'pre-wrap', wordBreak: 'break-all', lineHeight: 1.6 }}>
                {JSON.stringify(JSON.parse(qrPayload), null, 2)}
              </pre>
            </div>
          </div>

        </div>
      )}

      {/* Empty state */}
      {!selectedWallet && !loadingDetail && (
        <div className="empty">
          <h3>No identity selected</h3>
          <p>Choose an identity from the dropdown above to generate an access QR code.</p>
        </div>
      )}
    </div>
  )
}
