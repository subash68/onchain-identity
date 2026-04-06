import { useState } from 'react'

interface Props {
  onSubmit: (wallet: string, country: number) => void
  onClose: () => void
  loading: boolean
}

// Anvil default accounts (skip #0=deployer, #2=claim_signer)
const ANVIL_ACCOUNTS = [
  { label: 'Account #1', address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' },
  { label: 'Account #3', address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906' },
  { label: 'Account #4', address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65' },
  { label: 'Account #5', address: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc' },
  { label: 'Account #6', address: '0x976EA74026E726554dB657fA54763abd0C3a0aa9' },
]

const COUNTRIES = [
  { code: 840, label: '🇺🇸 United States' },
  { code: 826, label: '🇬🇧 United Kingdom' },
  { code: 276, label: '🇩🇪 Germany' },
  { code: 250, label: '🇫🇷 France' },
  { code: 392, label: '🇯🇵 Japan' },
  { code: 36,  label: '🇦🇺 Australia' },
  { code: 124, label: '🇨🇦 Canada' },
  { code: 702, label: '🇸🇬 Singapore' },
]

export default function NewIdentityModal({ onSubmit, onClose, loading }: Props) {
  const [wallet, setWallet] = useState('')
  const [country, setCountry] = useState(840)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!wallet.trim()) return
    onSubmit(wallet.trim(), country)
  }

  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal">
        <div className="modal-title">Register Identity</div>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>Wallet Address</label>
            <input
              type="text"
              placeholder="0x..."
              value={wallet}
              onChange={e => setWallet(e.target.value)}
              disabled={loading}
              autoFocus
            />
            <div className="chips-label">Quick-fill — Anvil accounts</div>
            <div className="chips">
              {ANVIL_ACCOUNTS.map(a => (
                <button
                  key={a.address}
                  type="button"
                  className="chip"
                  onClick={() => setWallet(a.address)}
                  disabled={loading}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Country (ISO-3166)</label>
            <select
              value={country}
              onChange={e => setCountry(Number(e.target.value))}
              disabled={loading}
            >
              {COUNTRIES.map(c => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!wallet.trim() || loading}>
              {loading ? <><span className="spinner" /> Deploying…</> : 'Register on Chain'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
