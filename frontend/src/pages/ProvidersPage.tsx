import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Power, Server, Zap } from 'lucide-react'
import { apiFetch } from '../services/api'
import type { Provider } from '../types'

export default function ProvidersPage() {
  const queryClient = useQueryClient()
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testKey, setTestKey] = useState('')
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; msg: string } | null>(null)

  const { data: providers = [] } = useQuery<Provider[]>({
    queryKey: ['providers'],
    queryFn: () => apiFetch<Provider[]>('/api/providers'),
  })

  const toggleMutation = useMutation({
    mutationFn: (p: Provider) =>
      apiFetch(`/api/providers/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !p.enabled }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['providers'] }),
  })

  const testMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean; status: string; latency_ms: number; models_discovered: string[]; error?: string }>(
        `/api/providers/${id}/test`,
        {
          method: 'POST',
          body: JSON.stringify({ api_key: testKey || undefined }),
        }
      ),
    onSuccess: (res, id) => {
      setTestResult({
        id,
        ok: res.ok,
        msg: res.ok
          ? `Connected (${res.latency_ms}ms) · ${res.models_discovered.length} models`
          : res.error || res.status,
      })
      setTestingId(null)
      setTestKey('')
      queryClient.invalidateQueries({ queryKey: ['providers'] })
    },
  })

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => (
          <div key={p.id} className="panel p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="stat-icon cyan">
                    <Server size={16} />
                  </div>
                  <div>
                    <div className="font-semibold text-sm">{p.name}</div>
                    <div className="text-[10px] text-slate-400 uppercase">
                      {p.adapter_type} · Prio {p.priority}
                    </div>
                  </div>
                </div>
                <span
                  className={`status-badge ${
                    p.health_status === 'ready'
                      ? 'status-ready'
                      : p.health_status === 'error'
                      ? 'status-error'
                      : 'status-warning'
                  }`}
                >
                  <i /> {p.health_status}
                </span>
              </div>

              <div className="mt-3 rounded bg-slate-950/70 px-2.5 py-1.5 font-mono text-[10px] text-slate-400 truncate">
                {p.base_url}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.models.slice(0, 4).map((m) => (
                  <span
                    key={m.id}
                    className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300"
                  >
                    {m.id}
                  </span>
                ))}
              </div>

              {testResult?.id === p.id && (
                <div
                  className={`mt-3 rounded px-2.5 py-1.5 text-[11px] ${
                    testResult.ok ? 'bg-emerald-950/50 text-emerald-300' : 'bg-rose-950/50 text-rose-300'
                  }`}
                >
                  {testResult.msg}
                </div>
              )}

              {testingId === p.id && (
                <div className="mt-3 space-y-2 rounded-md border border-slate-800 bg-slate-950/80 p-2.5">
                  <input
                    type="password"
                    value={testKey}
                    onChange={(e) => setTestKey(e.target.value)}
                    placeholder={p.id === 'ollama' ? 'No key needed for local Ollama' : 'Enter API Key to test'}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" className="secondary-btn" onClick={() => setTestingId(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      disabled={testMutation.isPending}
                      onClick={() => testMutation.mutate(p.id)}
                    >
                      <Zap size={12} /> {testMutation.isPending ? 'Testing...' : 'Run Test'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
              <button
                type="button"
                className="flex items-center gap-1.5 text-cyan-300 hover:underline"
                onClick={() => setTestingId(testingId === p.id ? null : p.id)}
              >
                <CheckCircle2 size={13} /> Test Connection
              </button>
              <button
                type="button"
                className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                onClick={() => toggleMutation.mutate(p)}
              >
                <Power size={13} className={p.enabled ? 'text-emerald-400' : 'text-slate-500'} />
                {p.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
