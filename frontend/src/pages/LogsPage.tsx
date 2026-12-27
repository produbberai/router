import { useQuery } from '@tanstack/react-query'
import { ScrollText } from 'lucide-react'
import { apiFetch } from '../services/api'
import type { AuditLogItem } from '../types'

export default function LogsPage() {
  const { data: logs = [] } = useQuery<AuditLogItem[]>({
    queryKey: ['logs', 100],
    queryFn: () => apiFetch<AuditLogItem[]>('/api/logs?limit=100'),
    refetchInterval: 10000,
  })

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="panel-title flex items-center gap-2">
            <ScrollText size={15} className="text-cyan-400" /> Audit Logs & System History
          </div>
          <div className="panel-caption">Security-sanitized event trail (credentials are never logged)</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="account-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Resource</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                  No audit logs yet.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id}>
                  <td className="text-xs text-slate-400">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="text-xs">{l.actor}</td>
                  <td className="font-mono text-xs text-cyan-300">{l.action}</td>
                  <td className="text-xs text-slate-400">
                    {l.resource_type} {l.resource_id ? `(${l.resource_id})` : ''}
                  </td>
                  <td className="text-xs">{l.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
