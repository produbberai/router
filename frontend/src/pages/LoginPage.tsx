import { useState } from 'react'
import { Cpu, Lock, Mail, ShieldCheck } from 'lucide-react'
import { apiFetch } from '../services/api'
import { useAppStore } from '../stores/appStore'

export default function LoginPage() {
  const setAuth = useAppStore((s) => s.setAuth)
  const [email, setEmail] = useState('admin@khsmuse.local')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await apiFetch<{
        access_token: string
        user: { id: number; email: string; username: string; role: string }
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      setAuth(res.access_token, res.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#080b14] p-4 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0e1422] p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="brand-mark">
            <Cpu size={20} />
          </div>
          <div>
            <h1 className="font-['Space_Grotesk'] text-lg font-bold tracking-wide">
              KHS <span className="text-violet-400">MUSE</span> AI ROUTER PRO
            </h1>
            <p className="text-xs text-slate-400">GodMode Account Pool + AI Gateway</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-xs text-slate-300">
            Email Address
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-800 bg-[#080d18] px-3 py-2">
              <Mail size={14} className="text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
          </label>

          <label className="block text-xs text-slate-300">
            Password
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-800 bg-[#080d18] px-3 py-2">
              <Lock size={14} className="text-slate-500" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
          </label>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="primary-btn w-full justify-center py-2.5 text-xs">
            {loading ? 'Authenticating...' : 'Sign In to Control Plane'}
          </button>
        </form>

        <div className="mt-6 flex items-center gap-2 border-t border-slate-800/80 pt-4 text-[11px] text-slate-500">
          <ShieldCheck size={14} className="text-emerald-400" />
          <span>JWT + Fernet Encrypted Vault · Configure credentials in .env</span>
        </div>
      </div>
    </div>
  )
}
