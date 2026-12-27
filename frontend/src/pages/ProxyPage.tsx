import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe, Plus, Power, Trash2, Zap } from 'lucide-react'
import { apiFetch } from '../services/api'
import type { ProxyItem } from '../types'

export default function ProxyPage() {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({ name: '', protocol: 'http', host: '', port: 8080, username: '', password: '' })
  const [testMsg, setTestMsg] = useState<string | null>(null)

  const { data: proxies = [] } = useQuery<ProxyItem[]>({
    queryKey: ['proxies'],
    queryFn: () => apiFetch<ProxyItem[]>('/api/proxies'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['proxies'] })

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/proxies', {
        method: 'POST',
        body: JSON.stringify({ ...form, port: Number(form.port) }),
      }),
    onSuccess: () => {
      setForm({ name: '', protocol: 'http', host: '', port: 8080, username: '', password: '' })
      refresh()
    },
  })

  const testMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ health_status: string; latency_ms: number; error?: string }>(`/api/proxies/${id}/test`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      setTestMsg(
        res.health_status === 'healthy'
          ? `Proxy reachable (${res.latency_ms} ms)`
          : `Proxy failed: ${res.error || 'Unreachable'}`
      )
      refresh()
    },
  })

  const toggleMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/proxies/${id}/toggle`, { method: 'POST' }),
    onSuccess: refresh,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/proxies/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  })

  return (
    <div className="space-y-4">
      <section className="panel p-5">
        <div className="panel-title">Add Proxy Endpoint (HTTP / HTTPS / SOCKS5)</div>
        <div className="mt-3 grid gap-2 sm:grid-cols-6">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Label"
            className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <select
            value={form.protocol}
            onChange={(e) => setForm({ ...form, protocol: e.target.value })}
            className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="http">HTTP</option>
            <option value="https">HTTPS</option>
            <option value="socks5">SOCKS5</option>
          </select>
          <input
            value={form.host}
            onChange={(e) => setForm({ ...form, host: e.target.value })}
            placeholder="Host / IP"
            className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <input
            type="number"
            value={form.port}
            onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
            placeholder="Port"
            className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Password (opt)"
            className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            className="primary-btn justify-center"
            disabled={!form.name || !form.host}
            onClick={() => createMutation.mutate()}
          >
            <Plus size={12} /> Add Proxy
          </button>
        </div>
        {testMsg && <div className="mt-3 text-xs text-cyan-300">{testMsg}</div>}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title flex items-center gap-2">
            <Globe size={15} className="text-cyan-400" /> Configured Proxies
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="account-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Endpoint</th>
                <th>Health</th>
                <th>Latency</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {proxies.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    No proxies configured. Direct connection is used by default.
                  </td>
                </tr>
              ) : (
                proxies.map((px) => (
                  <tr key={px.id}>
                    <td className="font-medium">{px.name}</td>
                    <td className="font-mono text-xs text-slate-400">
                      {px.protocol}://{px.host}:{px.port}
                    </td>
                    <td>
                      <span
                        className={`status-badge ${
                          px.health_status === 'healthy'
                            ? 'status-ready'
                            : px.health_status === 'unhealthy'
                            ? 'status-error'
                            : 'status-warning'
                        }`}
                      >
                        <i /> {px.health_status}
                      </span>
                    </td>
                    <td className="text-xs">{px.latency_ms ? `${px.latency_ms} ms` : '—'}</td>
                    <td>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          title="Test Connection"
                          onClick={() => testMutation.mutate(px.id)}
                        >
                          <Zap size={13} className="text-cyan-400" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Toggle"
                          onClick={() => toggleMutation.mutate(px.id)}
                        >
                          <Power size={13} className={px.enabled ? 'text-emerald-400' : 'text-slate-500'} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Delete"
                          onClick={() => deleteMutation.mutate(px.id)}
                        >
                          <Trash2 size={13} className="text-rose-400" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
