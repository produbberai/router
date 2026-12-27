import { useQuery } from '@tanstack/react-query'
import { Activity, CheckCircle2, Coins, Cpu, Gauge, Server, XCircle, Zap } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import StatCard from '../components/StatCard'
import { apiFetch } from '../services/api'
import type { AnalyticsResponse } from '../types'

export default function AnalyticsPage() {
  const { data } = useQuery<AnalyticsResponse>({
    queryKey: ['analytics'],
    queryFn: () => apiFetch<AnalyticsResponse>('/api/analytics'),
    refetchInterval: 10000,
  })

  const s = data?.summary

  return (
    <div className="space-y-5">
      <div className="stats-grid">
        <StatCard title="TOTAL ACCOUNTS" value={String(s?.total_accounts ?? 0)} sub={`${s?.ready_accounts ?? 0} ready`} icon={Cpu} color="cyan" />
        <StatCard title="WORKING / FAILED" value={`${s?.working_accounts ?? 0} / ${s?.failed_accounts ?? 0}`} sub="Pool health split" icon={Activity} color="violet" />
        <StatCard title="SUCCESS / FAILED REQS" value={`${s?.successful_requests ?? 0} / ${s?.failed_requests ?? 0}`} sub={`${s?.total_requests ?? 0} total`} icon={CheckCircle2} color="green" />
        <StatCard title="ESTIMATED COST" value={`\$${(s?.estimated_cost_usd ?? 0).toFixed(4)}`} sub={`Avg latency ${s?.avg_latency_ms ?? 0} ms`} icon={Coins} color="amber" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-4">
          <div className="panel-title">Latency & Token Consumption Timeline</div>
          <div className="panel-caption">Measured from stored gateway requests</div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.timeline ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }} />
                <Area type="monotone" dataKey="latency_ms" stroke="#55e6ff" fill="#55e6ff22" name="Latency (ms)" />
                <Area type="monotone" dataKey="tokens" stroke="#9b7bff" fill="#9b7bff22" name="Tokens" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel p-4">
          <div className="panel-title">Provider Usage Breakdown</div>
          <div className="panel-caption">Requests & failures per provider</div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.provider_breakdown ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="provider" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }} />
                <Bar dataKey="requests" fill="#55e6ff" name="Requests" radius={[4, 4, 0, 0]} />
                <Bar dataKey="failures" fill="#ff858b" name="Failures" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  )
}
