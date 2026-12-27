import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { apiFetch } from '../services/api'
import { useAppStore } from '../stores/appStore'
import type { Account, Provider } from '../types'
import { t } from '../utils/i18n'

const STATUS_CLASS: Record<string, string> = {
  Ready: 'status-ready',
  Working: 'status-working',
  'Rate Limited': 'status-warning',
  Expired: 'status-error',
  Unauthorized: 'status-error',
  Error: 'status-error',
  Disabled: 'status-disabled',
}

export default function AccountPoolPanel({ compact = false }: { compact?: boolean }) {
  const language = useAppStore((s) => s.language)
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [form, setForm] = useState({
    provider_id: 'openai',
    label: '',
    identity: '',
    auth_method: 'api_key',
    secret: '',
    concurrency_limit: 5,
    rate_limit_rpm: 60,
    priority: 100,
  })
  const [feedback, setFeedback] = useState<string | null>(null)

  const { data: accounts = [], isLoading } = useQuery<Account[]>({
    queryKey: ['accounts', search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (statusFilter !== 'All') params.set('status', statusFilter)
      return apiFetch<Account[]>(`/api/accounts?${params.toString()}`)
    },
  })

  const { data: providers = [] } = useQuery<Provider[]>({
    queryKey: ['providers'],
    queryFn: () => apiFetch<Provider[]>('/api/providers'),
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['accounts'] })
    queryClient.invalidateQueries({ queryKey: ['analytics'] })
    queryClient.invalidateQueries({ queryKey: ['topology'] })
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        return apiFetch(`/api/accounts/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            label: form.label,
            identity: form.identity || undefined,
            secret: form.secret || undefined,
            concurrency_limit: Number(form.concurrency_limit),
            rate_limit_rpm: Number(form.rate_limit_rpm),
            priority: Number(form.priority),
          }),
        })
      }
      return apiFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          provider_id: form.provider_id,
          label: form.label,
          identity: form.identity,
          auth_method: form.auth_method,
          secret: form.secret || undefined,
          concurrency_limit: Number(form.concurrency_limit),
          rate_limit_rpm: Number(form.rate_limit_rpm),
          priority: Number(form.priority),
        }),
      })
    },
    onSuccess: () => {
      setModalOpen(false)
      setEditing(null)
      setFeedback('Account saved securely.')
      invalidate()
    },
    onError: (err: Error) => setFeedback(err.message),
  })

  const verifyOneMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/accounts/${id}/verify`, { method: 'POST' }),
    onSuccess: () => invalidate(),
  })

  const verifyBatchMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<{ verified?: number }>('/api/accounts/verify-batch', {
        method: 'POST',
        body: JSON.stringify({ account_ids: ids }),
      }),
    onSuccess: (res: { verified?: number }) => {
      setFeedback(`Verified ${res.verified ?? 0} account(s).`)
      invalidate()
    },
  })

  const toggleMutation = useMutation({
    mutationFn: (acc: Account) =>
      apiFetch(`/api/accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !acc.enabled }),
      }),
    onSuccess: () => invalidate(),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/accounts/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidate(),
  })

  const handleExport = async () => {
    const data = await apiFetch<Account[]>('/api/accounts/export')
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'khs-muse-accounts-metadata.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const openAdd = () => {
    setEditing(null)
    setForm({
      provider_id: providers[0]?.id || 'openai',
      label: '',
      identity: '',
      auth_method: 'api_key',
      secret: '',
      concurrency_limit: 5,
      rate_limit_rpm: 60,
      priority: 100,
    })
    setModalOpen(true)
  }

  const openEdit = (acc: Account) => {
    setEditing(acc)
    setForm({
      provider_id: acc.provider_id,
      label: acc.label,
      identity: '',
      auth_method: acc.auth_method,
      secret: '',
      concurrency_limit: acc.concurrency_limit,
      rate_limit_rpm: acc.rate_limit_rpm,
      priority: acc.priority,
    })
    setModalOpen(true)
  }

  const visibleAccounts = compact ? accounts.slice(0, 6) : accounts

  return (
    <section className="panel">
      <div className="panel-head flex-wrap gap-3">
        <div>
          <div className="panel-title">{t(language, 'pool.title')}</div>
          <div className="panel-caption">
            Encrypted credential vault · Secrets are masked and never logged
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              className="secondary-btn"
              onClick={() => verifyBatchMutation.mutate(selectedIds)}
              disabled={verifyBatchMutation.isPending}
            >
              Verify Selected ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            className="secondary-btn flex items-center gap-1.5"
            onClick={() => verifyBatchMutation.mutate([])}
            disabled={verifyBatchMutation.isPending}
          >
            <RefreshCw size={12} className={verifyBatchMutation.isPending ? 'animate-spin' : ''} />
            {t(language, 'pool.verifyAll')}
          </button>
          <button type="button" className="secondary-btn flex items-center gap-1.5" onClick={handleExport}>
            <Download size={12} /> Export
          </button>
          <button type="button" className="primary-btn" onClick={openAdd}>
            <Plus size={13} /> {t(language, 'pool.addAccount')}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="mx-4 mb-3 flex items-center justify-between rounded-md border border-cyan-500/30 bg-cyan-950/30 px-3 py-2 text-xs text-cyan-200">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-cyan-400">
            ×
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 px-4 pb-3">
        <div className="flex flex-1 items-center gap-2 rounded-md border border-slate-800 bg-slate-950/70 px-3 py-1.5 min-w-[200px]">
          <Search size={13} className="text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(language, 'pool.searchPlaceholder')}
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs outline-none"
        >
          <option value="All">All Statuses</option>
          <option value="Ready">Ready</option>
          <option value="Working">Working</option>
          <option value="Rate Limited">Rate Limited</option>
          <option value="Unauthorized">Unauthorized</option>
          <option value="Error">Error</option>
          <option value="Disabled">Disabled</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="account-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  checked={accounts.length > 0 && selectedIds.length === accounts.length}
                  onChange={(e) =>
                    setSelectedIds(e.target.checked ? accounts.map((a) => a.id) : [])
                  }
                />
              </th>
              <th>Account</th>
              <th>Provider</th>
              <th>Status</th>
              <th>Usage / Limit</th>
              <th>Latency</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-xs text-slate-400">
                  Loading accounts...
                </td>
              </tr>
            ) : visibleAccounts.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                  No accounts configured yet. Click "{t(language, 'pool.addAccount')}" to add one.
                </td>
              </tr>
            ) : (
              visibleAccounts.map((acc) => {
                const pct = Math.min(100, Math.round((acc.usage_count / Math.max(1, acc.usage_limit)) * 100))
                return (
                  <tr key={acc.id} className="hover:bg-slate-800/30">
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(acc.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, acc.id] : prev.filter((x) => x !== acc.id)
                          )
                        }
                      />
                    </td>
                    <td>
                      <div className="font-semibold">{acc.label}</div>
                      <div className="text-[10px] text-slate-400">
                        {acc.masked_identity} · {acc.auth_method} {acc.credential_preview ? `(${acc.credential_preview})` : ''}
                      </div>
                      {acc.last_error && (
                        <div className="mt-0.5 flex items-center gap-1 text-[10px] text-rose-400">
                          <ShieldAlert size={11} /> {acc.last_error.slice(0, 70)}
                        </div>
                      )}
                    </td>
                    <td className="uppercase text-xs font-medium text-cyan-300">{acc.provider_id}</td>
                    <td>
                      <span className={`status-badge ${STATUS_CLASS[acc.status] || 'status-disabled'}`}>
                        <i />
                        {acc.status}
                      </span>
                    </td>
                    <td>
                      <div className="text-[11px]">
                        {acc.usage_count.toLocaleString()} / {acc.usage_limit.toLocaleString()}
                      </div>
                      <div className="mt-1 h-1 w-24 overflow-hidden rounded bg-slate-800">
                        <div
                          className="h-full bg-gradient-to-r from-cyan-400 to-violet-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="text-xs text-slate-300">
                      {acc.avg_latency_ms > 0 ? `${acc.avg_latency_ms} ms` : '—'}
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          title="Verify Connection"
                          onClick={() => verifyOneMutation.mutate(acc.id)}
                        >
                          <CheckCircle2 size={14} className="text-cyan-400" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit Account"
                          onClick={() => openEdit(acc)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title={acc.enabled ? 'Disable' : 'Enable'}
                          onClick={() => toggleMutation.mutate(acc)}
                        >
                          <Power size={14} className={acc.enabled ? 'text-emerald-400' : 'text-slate-500'} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Delete Account"
                          onClick={() => deleteMutation.mutate(acc.id)}
                        >
                          <Trash2 size={14} className="text-rose-400" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="account-modal">
            <h3 className="text-base font-semibold">
              {editing ? `Edit Account: ${editing.label}` : 'Add Provider Account'}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Secrets are encrypted with Fernet at rest and masked in all API responses.
            </p>
            <div className="mt-4 space-y-3">
              {!editing && (
                <label className="block text-xs text-slate-300">
                  Provider
                  <select
                    value={form.provider_id}
                    onChange={(e) => setForm({ ...form, provider_id: e.target.value })}
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.id})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-xs text-slate-300">
                Label
                <input
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="e.g. OpenAI Prod #1"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Identity (Email / Org / Username — will be masked)
                <input
                  value={form.identity}
                  onChange={(e) => setForm({ ...form, identity: e.target.value })}
                  placeholder={editing ? 'Leave blank to keep existing' : 'ops@company.com'}
                />
              </label>
              {!editing && (
                <label className="block text-xs text-slate-300">
                  Auth Method
                  <select
                    value={form.auth_method}
                    onChange={(e) => setForm({ ...form, auth_method: e.target.value })}
                  >
                    <option value="api_key">API Key</option>
                    <option value="session_token">Authorized Session Token</option>
                    <option value="oauth_token">OAuth Token</option>
                    <option value="none">None (Local / Ollama)</option>
                  </select>
                </label>
              )}
              <label className="block text-xs text-slate-300">
                Secret / API Key {editing && '(leave blank to keep current)'}
                <input
                  type="password"
                  value={form.secret}
                  onChange={(e) => setForm({ ...form, secret: e.target.value })}
                  placeholder="sk-..."
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="block text-xs text-slate-300">
                  Concurrency
                  <input
                    type="number"
                    value={form.concurrency_limit}
                    onChange={(e) => setForm({ ...form, concurrency_limit: Number(e.target.value) })}
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  RPM Limit
                  <input
                    type="number"
                    value={form.rate_limit_rpm}
                    onChange={(e) => setForm({ ...form, rate_limit_rpm: Number(e.target.value) })}
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Priority
                  <input
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setModalOpen(false)
                  setEditing(null)
                }}
              >
                {t(language, 'common.cancel')}
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={saveMutation.isPending || !form.label}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending ? 'Saving...' : t(language, 'common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
