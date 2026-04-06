import { useState, useEffect, useRef } from 'react'
import { getStatus, listIdentities, createIdentity, issueClaim } from './api'
import type { DeploymentStatus, Identity } from './api'
import StatusPanel from './components/StatusPanel'
import IdentityTable from './components/IdentityTable'
import NewIdentityModal from './components/NewIdentityModal'

interface Toast {
  id: number
  message: string
  type: 'success' | 'error'
}

export default function App() {
  const [status, setStatus]               = useState<DeploymentStatus | null>(null)
  const [identities, setIdentities]       = useState<Identity[]>([])
  const [loading, setLoading]             = useState(true)
  const [deploying, setDeploying]         = useState(false)
  const [showModal, setShowModal]         = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [toasts, setToasts]               = useState<Toast[]>([])
  const [tick, setTick]                   = useState(0)
  const pollRef                           = useRef<ReturnType<typeof setTimeout> | null>(null)

  const toast = (message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now()
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4500)
  }

  useEffect(() => {
    if (pollRef.current) clearTimeout(pollRef.current)

    const load = async () => {
      try {
        const s = await getStatus()   // throws on 503
        const ids = await listIdentities()
        setStatus(s)
        setIdentities(ids)
        setDeploying(false)
        setLoading(false)
      } catch (e: unknown) {
        const msg = (e as Error).message ?? ''
        // 503 means contracts are still deploying — keep polling
        if (msg.includes('503') || msg.includes('unavailable') || msg.toLowerCase().includes('deploying')) {
          setDeploying(true)
          setLoading(false)
          pollRef.current = setTimeout(() => setTick(t => t + 1), 2000)
        } else {
          toast(`Load failed: ${msg}`, 'error')
          setLoading(false)
        }
      }
    }

    load()
    return () => { if (pollRef.current) clearTimeout(pollRef.current) }
  }, [tick])

  const refresh = () => { setLoading(true); setTick(t => t + 1) }

  const handleCreate = async (wallet: string, country: number) => {
    setActionLoading('create')
    try {
      await createIdentity(wallet, country)
      toast('Identity registered on-chain')
      setShowModal(false)
      refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setActionLoading(null)
    }
  }

  const handleIssueClaim = async (wallet: string) => {
    setActionLoading(wallet)
    try {
      await issueClaim(wallet)
      toast('KYC claim issued — identity is now verified')
      refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setActionLoading(null)
    }
  }

  return (
    <div className="layout">
      <header className="header">
        <div className="header-logo">ID</div>
        <span className="header-title">OnChain ID Manager</span>
        <span className="header-sub">ERC-3643 T-REX · {status?.network ?? '…'}</span>
      </header>

      <main className="main">
        {deploying && (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, color: 'var(--text-muted)' }}>
            <span className="spinner" style={{ width: 18, height: 18, flexShrink: 0 }} />
            <span>Deploying T-REX contracts to Anvil — this takes ~15 seconds…</span>
          </div>
        )}

        {status && !deploying && <StatusPanel status={status} />}

        <div className="card">
          <div className="card-header">
            <span className="card-title">Registered Identities ({identities.length})</span>
            <button
              className="btn btn-primary"
              disabled={deploying}
              onClick={() => setShowModal(true)}
            >
              + Register Identity
            </button>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              <span className="spinner" style={{ width: 22, height: 22 }} />
            </div>
          ) : (
            <IdentityTable
              identities={identities}
              actionLoading={actionLoading}
              onIssueClaim={handleIssueClaim}
            />
          )}
        </div>
      </main>

      {showModal && (
        <NewIdentityModal
          onSubmit={handleCreate}
          onClose={() => setShowModal(false)}
          loading={actionLoading === 'create'}
        />
      )}

      <div className="toast-wrap">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <strong>{t.type === 'success' ? '✓' : '✗'}</strong>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  )
}
