import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save } from 'lucide-react'
import { apiFetch } from '../services/api'
import { useAppStore } from '../stores/appStore'

export default function SettingsPage() {
  const queryClient = useQueryClient()
  const { language, setLanguage, theme, toggleTheme } = useAppStore()
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  const { data: settings = {} } = useQuery<Record<string, { category: string; value: Record<string, unknown> }>>({
    queryKey: ['settings'],
    queryFn: () => apiFetch('/api/settings'),
  })

  const [gatewayRpm, setGatewayRpm] = useState(120)
  const [gatewayTimeout, setGatewayTimeout] = useState(60)

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/settings/gateway', {
        method: 'PUT',
        body: JSON.stringify({
          category: 'gateway',
          value: { rate_limit_rpm: gatewayRpm, timeout_seconds: gatewayTimeout, stream_enabled: true },
        }),
      }),
    onSuccess: () => {
      setSavedMsg('Settings saved to database.')
      queryClient.invalidateQueries({ queryKey: ['settings'] })
    },
  })

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel p-5 space-y-4">
        <div>
          <div className="panel-title">Appearance & Localization</div>
          <div className="panel-caption">Switch language (Khmer / English) and Light / Dark theme</div>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span>Interface Language</span>
          <div className="flex gap-2">
            <button
              type="button"
              className={language === 'en' ? 'primary-btn' : 'secondary-btn'}
              onClick={() => setLanguage('en')}
            >
              English
            </button>
            <button
              type="button"
              className={language === 'km' ? 'primary-btn' : 'secondary-btn'}
              onClick={() => setLanguage('km')}
            >
              ភាសាខ្មែរ (Khmer)
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span>Color Theme</span>
          <button type="button" className="secondary-btn" onClick={toggleTheme}>
            Current: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'} (Toggle)
          </button>
        </div>
      </section>

      <section className="panel p-5 space-y-4">
        <div>
          <div className="panel-title">Gateway & Security Limits</div>
          <div className="panel-caption">Persisted in system_settings table</div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <label className="block">
            Default Rate Limit (RPM)
            <input
              type="number"
              value={gatewayRpm}
              onChange={(e) => setGatewayRpm(Number(e.target.value))}
              className="mt-1 w-full rounded border border-slate-800 bg-slate-950 p-2"
            />
          </label>
          <label className="block">
            Default Timeout (sec)
            <input
              type="number"
              value={gatewayTimeout}
              onChange={(e) => setGatewayTimeout(Number(e.target.value))}
              className="mt-1 w-full rounded border border-slate-800 bg-slate-950 p-2"
            />
          </label>
        </div>

        {savedMsg && <div className="text-xs text-emerald-300">{savedMsg}</div>}

        <div className="flex items-center justify-between pt-2">
          <span className="text-[11px] text-slate-500">
            Stored keys: {Object.keys(settings).join(', ') || 'default'}
          </span>
          <button type="button" className="primary-btn" onClick={() => saveMutation.mutate()}>
            <Save size={12} /> Save Settings
          </button>
        </div>
      </section>
    </div>
  )
}
