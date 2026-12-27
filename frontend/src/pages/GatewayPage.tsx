import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Key, Play, RefreshCw, Send, Trash2 } from 'lucide-react'
import { apiFetch } from '../services/api'
import { useAppStore } from '../stores/appStore'

interface RoutingPolicy {
  id: string
  strategy: string
  max_retries: number
  timeout_seconds: number
  circuit_breaker_threshold: number
  circuit_breaker_cooldown_sec: number
  failover_enabled: boolean
}

interface GatewayKeyItem {
  id: string
  name: string
  key_prefix: string
  rate_limit_rpm: number
  enabled: boolean
}

export default function GatewayPage() {
  const queryClient = useQueryClient()
  const token = useAppStore((s) => s.token)
  const [newKeyName, setNewKeyName] = useState('')
  const [createdSecret, setCreatedSecret] = useState<string | null>(null)
  const [model, setModel] = useState('gpt-4o-mini')
  const [prompt, setPrompt] = useState('Hello! Confirm which model and provider responded.')
  const [stream, setStream] = useState(true)
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)

  const { data: policy } = useQuery<RoutingPolicy>({
    queryKey: ['routing-policy'],
    queryFn: () => apiFetch<RoutingPolicy>('/api/gateway/routing-policy'),
  })

  const { data: keys = [] } = useQuery<GatewayKeyItem[]>({
    queryKey: ['api-keys'],
    queryFn: () => apiFetch<GatewayKeyItem[]>('/api/auth/api-keys'),
  })

  const updatePolicy = useMutation({
    mutationFn: (next: Partial<RoutingPolicy>) =>
      apiFetch('/api/gateway/routing-policy', {
        method: 'PUT',
        body: JSON.stringify({ ...policy, ...next }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['routing-policy'] }),
  })

  const createKey = useMutation({
    mutationFn: () =>
      apiFetch<{ raw_key: string }>('/api/auth/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName || 'App Client Key', rate_limit_rpm: 120 }),
      }),
    onSuccess: (res) => {
      setCreatedSecret(res.raw_key)
      setNewKeyName('')
      queryClient.invalidateQueries({ queryKey: ['api-keys'] })
    },
  })

  const deleteKey = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/auth/api-keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['api-keys'] }),
  })

  const runPlayground = async () => {
    setRunning(true)
    setOutput('')
    try {
      const res = await fetch('/api/gateway/playground', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          stream,
        }),
      })

      if (!res.ok) {
        const err = await res.text()
        setOutput(`Gateway Error (${res.status}): ${err}`)
        return
      }

      if (stream && res.body) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk = decoder.decode(value)
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data:')) continue
            const raw = line.slice(5).trim()
            if (!raw || raw === '[DONE]') continue
            try {
              const parsed = JSON.parse(raw)
              const delta = parsed.choices?.[0]?.delta?.content
              if (delta) setOutput((prev) => prev + delta)
              if (parsed.error) setOutput((prev) => prev + `\n[Error] ${parsed.error.message}`)
            } catch {
              // ignore non-json chunk
            }
          }
        }
      } else {
        const data = await res.json()
        setOutput(data.choices?.[0]?.message?.content || JSON.stringify(data, null, 2))
      }
    } catch (err) {
      setOutput(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setRunning(false)
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <div className="panel-title">Smart Routing Engine Policy</div>
          <div className="panel-caption">Select active load-balancing & failover algorithm</div>
          {policy && (
            <div className="mt-4 space-y-3 text-xs">
              <label className="block">
                Routing Strategy
                <select
                  value={policy.strategy}
                  onChange={(e) => updatePolicy.mutate({ strategy: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-800 bg-slate-950 p-2"
                >
                  <option value="health_based">Health-Based Routing</option>
                  <option value="round_robin">Round Robin</option>
                  <option value="least_used">Least Used</option>
                  <option value="least_latency">Least Latency</option>
                  <option value="priority">Priority Routing</option>
                  <option value="random">Random</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  Max Retries
                  <input
                    type="number"
                    value={policy.max_retries}
                    onChange={(e) => updatePolicy.mutate({ max_retries: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md border border-slate-800 bg-slate-950 p-2"
                  />
                </label>
                <label className="block">
                  Timeout (sec)
                  <input
                    type="number"
                    value={policy.timeout_seconds}
                    onChange={(e) => updatePolicy.mutate({ timeout_seconds: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md border border-slate-800 bg-slate-950 p-2"
                  />
                </label>
              </div>
            </div>
          )}
        </section>

        <section className="panel p-5">
          <div className="panel-title">Gateway API Keys (/v1/chat/completions)</div>
          <div className="panel-caption">Issue keys for OpenAI-compatible client apps</div>

          <div className="mt-3 flex gap-2">
            <input
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Client app name..."
              className="flex-1 rounded-md border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs outline-none"
            />
            <button type="button" className="primary-btn" onClick={() => createKey.mutate()}>
              <Key size={12} /> Issue Key
            </button>
          </div>

          {createdSecret && (
            <div className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-950/30 p-2.5 text-xs text-emerald-200">
              Copy now (shown once): <code className="select-all font-mono">{createdSecret}</code>
            </div>
          )}

          <div className="mt-3 space-y-2">
            {keys.map((k) => (
              <div
                key={k.id}
                className="flex items-center justify-between rounded border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-medium">{k.name}</div>
                  <div className="font-mono text-[10px] text-slate-400">{k.key_prefix}...</div>
                </div>
                <button type="button" className="icon-btn" onClick={() => deleteKey.mutate(k.id)}>
                  <Trash2 size={13} className="text-rose-400" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="panel-title">Live Gateway Playground (SSE Streaming)</div>
            <div className="panel-caption">Routes through SmartRouter to real configured provider accounts</div>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="rounded-md border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs"
              placeholder="Model ID (e.g. gpt-4o-mini)"
            />
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <input type="checkbox" checked={stream} onChange={(e) => setStream(e.target.checked)} />
              Stream SSE
            </label>
            <button type="button" className="primary-btn" disabled={running} onClick={runPlayground}>
              {running ? <RefreshCw size={12} className="animate-spin" /> : <Send size={12} />}
              {running ? 'Routing...' : 'Send Request'}
            </button>
          </div>
        </div>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          className="mt-3 w-full rounded-md border border-slate-800 bg-[#080d18] p-3 text-xs outline-none"
        />

        <div className="mt-3 min-h-[110px] rounded-md border border-slate-800 bg-[#060a12] p-3 font-mono text-xs text-cyan-100 whitespace-pre-wrap">
          {output || 'Response output will appear here...'}
        </div>
      </section>
    </div>
  )
}
