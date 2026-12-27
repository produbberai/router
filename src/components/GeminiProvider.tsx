import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Cpu, ExternalLink, LoaderCircle, Play, RefreshCw, Send, ShieldCheck, Sparkles, Wifi } from 'lucide-react'

type Model = { name: string; display_name: string; description?: string }
type Result = { text: string; model: string; usage: { prompt_tokens: number; candidates_tokens: number; total_tokens: number } }

const API = '/api'

export default function GeminiProvider() {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [connected, setConnected] = useState(false)
  const [loading, setLoading] = useState(false)
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('Say hello and introduce yourself briefly.')
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  async function checkConnection() {
    setChecking(true); setError(''); setConnected(false)
    try {
      const health = await fetch(`${API}/health`)
      if (!health.ok) throw new Error('Backend is not reachable. Start the FastAPI server on port 8000.')
      const healthData = await health.json()
      setConfigured(Boolean(healthData.key_configured))
      if (!healthData.key_configured) throw new Error('GEMINI_API_KEY is not configured in backend/.env.')
      const response = await fetch(`${API}/gemini/models`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Gemini connection failed.')
      setModels(data.models || [])
      setModel(current => current || data.models?.[0]?.name || '')
      setConnected(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to connect to Gemini.')
    } finally { setChecking(false) }
  }

  useEffect(() => { void checkConnection() }, [])

  async function sendPrompt() {
    if (!prompt.trim() || !model) return
    setLoading(true); setError(''); setResult(null)
    try {
      const response = await fetch(`${API}/gemini/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt, temperature: 0.7, max_output_tokens: 1024 })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Gemini request failed.')
      setResult(data)
    } catch (e) { setError(e instanceof Error ? e.message : 'Gemini request failed.') }
    finally { setLoading(false) }
  }

  return <div className="provider-page">
    <div className="provider-page-heading"><div><div className="panel-title">AI Providers</div><div className="panel-caption">Configure and test real provider connections through the local backend.</div></div><button className="secondary-btn" onClick={() => void checkConnection()} disabled={checking}><RefreshCw size={13} className={checking ? 'animate-spin' : ''}/> Refresh status</button></div>
    <section className="panel gemini-card">
      <div className="gemini-hero"><div className="gemini-logo">✦</div><div className="min-w-0 flex-1"><div className="flex items-center gap-2 flex-wrap"><h2>Google Gemini</h2><span className="provider-tag">GENERATIVE AI</span></div><p>Gemini Developer API · Google AI Studio</p></div><span className={`connection-badge ${connected ? 'connected' : 'disconnected'}`}><i/>{connected ? 'CONNECTED' : checking ? 'CHECKING' : 'NOT CONNECTED'}</span></div>
      <div className="gemini-config">
        <div className="config-info"><ShieldCheck size={17}/><div><b>Secure server-side credentials</b><p>Your API key is read only from <code>backend/.env</code>. It is never sent to the browser.</p></div></div>
        <div className="config-actions"><span className={`key-state ${configured ? 'ok' : 'missing'}`}>{configured ? 'API key detected' : 'API key not configured'}</span><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get API key <ExternalLink size={11}/></a></div>
      </div>
      {error && <div className="provider-error"><CircleAlert size={15}/><span>{error}</span></div>}
      <div className="provider-controls"><label>MODEL<select value={model} onChange={e => setModel(e.target.value)} disabled={!models.length}><option value="">{models.length ? 'Select model' : 'Connect to load models'}</option>{models.map(m => <option key={m.name} value={m.name}>{m.display_name || m.name}</option>)}</select></label><div className="model-count"><Cpu size={14}/>{models.length} compatible models found</div></div>
      <div className="gemini-test"><div className="test-title"><Sparkles size={15}/> Test Gemini chat</div><textarea value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Enter a prompt to test Gemini..." rows={3}/><div className="flex justify-between items-center gap-3 flex-wrap"><span className="text-xs text-slate-500">Sends a real request using the configured API key.</span><button className="primary-btn" onClick={() => void sendPrompt()} disabled={!connected || loading || !prompt.trim() || !model}>{loading ? <LoaderCircle size={14} className="animate-spin"/> : <Send size={14}/>} Send test prompt</button></div></div>
      {result && <div className="gemini-result"><div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold"><CheckCircle2 size={14}/> Gemini response received</div><p>{result.text || '(No text returned)'}</p><div className="result-meta">Model: {result.model} · Prompt tokens: {result.usage.prompt_tokens} · Output tokens: {result.usage.candidates_tokens} · Total: {result.usage.total_tokens}</div></div>}
      <div className="gemini-footer"><span><Wifi size={13}/> API endpoint: /api/gemini</span><span>Server-side integration · Phase 01 update</span></div>
    </section>
    <div className="provider-note"><CircleAlert size={15}/><span>Gemini integration is real when the FastAPI backend is running and a valid API key is configured. Model availability, quotas and billing depend on your Google AI Studio project.</span></div>
  </div>
}
