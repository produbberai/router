import { useQuery } from '@tanstack/react-query'
import { Activity, Cpu, Server, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import AccountPoolPanel from '../components/AccountPoolPanel'
import NetworkMap from '../components/NetworkMap'
import StatCard from '../components/StatCard'
import { apiFetch } from '../services/api'
import { useAppStore } from '../stores/appStore'
import type { AnalyticsResponse, AuditLogItem, NetworkTopology } from '../types'
import { t } from '../utils/i18n'

export default function DashboardPage() {
  const { language, wsConnected } = useAppStore()

  const { data: analytics } = useQuery<AnalyticsResponse>({
    queryKey: ['analytics'],
    queryFn: () => apiFetch<AnalyticsResponse>('/api/analytics'),
    refetchInterval: 10000,
  })

  const { data: topology } = useQuery<NetworkTopology>({
    queryKey: ['topology'],
    queryFn: () => apiFetch<NetworkTopology>('/api/network/topology'),
    refetchInterval: 8000,
  })

  const { data: logs = [] } = useQuery<AuditLogItem[]>({
    queryKey: ['logs', 7],
    queryFn: () => apiFetch<AuditLogItem[]>('/api/logs?limit=7'),
    refetchInterval: 10000,
  })

  const s = analytics?.summary
  const healthScore = s && s.total_requests > 0
    ? Math.max(0, Math.round((s.successful_requests / s.total_requests) * 100))
    : 100

  return (
    <div className="space-y-5">
      <div className="welcome-row">
        <div>
          <h1>
            {t(language, 'dash.welcome')} <span>✦</span>
          </h1>
          <p>{t(language, 'dash.subtitle')}</p>
        </div>
        <div className="hidden sm:block rounded-md border border-slate-800 px-3 py-1.5 text-[10px] tracking-wider text-slate-400">
          UNIFIED CONTROL PLANE · LIVE TELEMETRY
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          title={t(language, 'dash.totalAccounts')}
          value={String(s?.total_accounts ?? 0).padStart(2, '0')}
          sub={`${s?.ready_accounts ?? 0} ready · ${s?.failed_accounts ?? 0} attention`}
          icon={Cpu}
          color="cyan"
        />
        <StatCard
          title={t(language, 'dash.activeRequests')}
          value={String(s?.active_requests ?? 0)}
          sub="In-flight across providers"
          icon={Activity}
          color="violet"
          trend={wsConnected ? 'LIVE' : 'POLL'}
        />
        <StatCard
          title={t(language, 'dash.totalRequests')}
          value={(s?.total_requests ?? 0).toLocaleString()}
          sub={`${s?.successful_requests ?? 0} ok · ${s?.failed_requests ?? 0} failed`}
          icon={Zap}
          color="amber"
        />
        <StatCard
          title={t(language, 'dash.tokensConsumed')}
          value={(s?.total_tokens ?? 0).toLocaleString()}
          sub={`Est. cost \$${(s?.estimated_cost_usd ?? 0).toFixed(4)}`}
          icon={Server}
          color="green"
        />
      </div>

      <div className="section-grid">
        <NetworkMap topology={topology} wsConnected={wsConnected} />

        <section className="panel p-4 flex flex-col justify-between">
          <div>
            <div className="panel-title">{t(language, 'dash.systemHealth')}</div>
            <div className="panel-caption">Gateway & routing diagnostics</div>
            <div className="mt-4 flex items-center gap-4 border-b border-slate-800 pb-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-emerald-400/70 bg-slate-900 font-['Space_Grotesk'] text-lg font-bold text-emerald-300">
                {healthScore}%
              </div>
              <div>
                <div className="text-sm font-semibold text-emerald-300">
                  {healthScore >= 90 ? 'Healthy' : 'Degraded'}
                </div>
                <div className="text-xs text-slate-400">
                  Avg Latency: {s?.avg_latency_ms ?? 0} ms
                </div>
              </div>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">API Gateway</span>
                <span className="text-emerald-300">Operational</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Provider Pool</span>
                <span className="text-cyan-300">
                  {s?.ready_accounts ?? 0}/{s?.total_accounts ?? 0} Ready
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">WebSocket Telemetry</span>
                <span className={wsConnected ? 'text-emerald-300' : 'text-amber-300'}>
                  {wsConnected ? 'Connected' : 'Syncing'}
                </span>
              </div>
            </div>
          </div>
          <Link
            to="/monitoring"
            className="mt-4 block border-t border-slate-800 pt-3 text-xs text-cyan-300 hover:underline"
          >
            Open Live Monitoring →
          </Link>
        </section>
      </div>

      <div className="section-grid">
        <AccountPoolPanel compact />

        <section className="panel p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="panel-title">{t(language, 'dash.liveActivity')}</div>
                <div className="panel-caption">Audit & routing events</div>
              </div>
              <span className="live-pill">
                <i /> STREAM
              </span>
            </div>
            <div className="mt-3 divide-y divide-slate-800/80">
              {logs.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No recent events recorded.</p>
              ) : (
                logs.map((item) => (
                  <div key={item.id} className="py-2.5">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-200">{item.action}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(item.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{item.details}</div>
                  </div>
                ))
              )}
            </div>
          </div>
          <Link to="/logs" className="mt-3 block border-t border-slate-800 pt-3 text-xs text-cyan-300 hover:underline">
            View all logs →
          </Link>
        </section>
      </div>
    </div>
  )
}
