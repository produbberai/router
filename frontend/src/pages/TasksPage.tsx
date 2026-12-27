import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RefreshCw, XCircle } from 'lucide-react'
import { apiFetch } from '../services/api'
import type { Account, TaskItem, WorkerNode } from '../types'

export default function TasksPage() {
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedAccountId, setSelectedAccountId] = useState('')

  const { data: tasks = [] } = useQuery<TaskItem[]>({
    queryKey: ['tasks', statusFilter],
    queryFn: () =>
      apiFetch<TaskItem[]>(`/api/tasks${statusFilter !== 'All' ? `?status=${statusFilter}` : ''}`),
    refetchInterval: 5000,
  })

  const { data: workers = [] } = useQuery<WorkerNode[]>({
    queryKey: ['workers'],
    queryFn: () => apiFetch<WorkerNode[]>('/api/workers'),
    refetchInterval: 5000,
  })

  const { data: accounts = [] } = useQuery<Account[]>({
    queryKey: ['accounts'],
    queryFn: () => apiFetch<Account[]>('/api/accounts'),
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['tasks'] })
    queryClient.invalidateQueries({ queryKey: ['workers'] })
  }

  const createVerifyTask = useMutation({
    mutationFn: () =>
      apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          task_type: 'verify_account',
          account_id: selectedAccountId || accounts[0]?.id,
          priority: 3,
        }),
      }),
    onSuccess: refresh,
  })

  const retryMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/tasks/${id}/retry`, { method: 'POST' }),
    onSuccess: refresh,
  })

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/tasks/${id}/cancel`, { method: 'POST' }),
    onSuccess: refresh,
  })

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        {workers.map((w) => (
          <div key={w.id} className="panel p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">{w.name}</span>
              <span className={`status-badge ${w.status === 'busy' ? 'status-working' : 'status-ready'}`}>
                <i /> {w.status}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-slate-400">
              <div>
                Active: <b className="text-slate-200">{w.active_jobs}/{w.concurrency}</b>
              </div>
              <div>
                Done: <b className="text-emerald-300">{w.completed_jobs}</b>
              </div>
              <div>
                Failed: <b className="text-rose-300">{w.failed_jobs}</b>
              </div>
            </div>
          </div>
        ))}
      </div>

      <section className="panel">
        <div className="panel-head flex-wrap gap-3">
          <div>
            <div className="panel-title">Task Queue & Background Jobs</div>
            <div className="panel-caption">Priority async worker queue (Redis-backed when available)</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="">Select Account to Verify</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({a.provider_id})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="primary-btn"
              disabled={accounts.length === 0 || createVerifyTask.isPending}
              onClick={() => createVerifyTask.mutate()}
            >
              <Play size={12} /> Queue Verify Task
            </button>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="All">All</option>
              <option value="pending">Pending</option>
              <option value="running">Running</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="account-table">
            <thead>
              <tr>
                <th>Task ID</th>
                <th>Type</th>
                <th>Account / Model</th>
                <th>Status</th>
                <th>Duration</th>
                <th>Error</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    No tasks in queue.
                  </td>
                </tr>
              ) : (
                tasks.map((tItem) => (
                  <tr key={tItem.id}>
                    <td className="font-mono text-xs">{tItem.id}</td>
                    <td className="text-xs">{tItem.task_type}</td>
                    <td className="text-xs text-slate-400">
                      {tItem.account_id || tItem.model || tItem.provider_id || '—'}
                    </td>
                    <td>
                      <span
                        className={`status-badge ${
                          tItem.status === 'completed'
                            ? 'status-ready'
                            : tItem.status === 'running'
                            ? 'status-working'
                            : tItem.status === 'failed'
                            ? 'status-error'
                            : 'status-warning'
                        }`}
                      >
                        <i /> {tItem.status}
                      </span>
                    </td>
                    <td className="text-xs">{tItem.duration_ms ? `${tItem.duration_ms} ms` : '—'}</td>
                    <td className="text-xs text-rose-400 max-w-[200px] truncate">
                      {tItem.error_details || '—'}
                    </td>
                    <td>
                      <div className="flex gap-1">
                        {tItem.status === 'failed' && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Retry"
                            onClick={() => retryMutation.mutate(tItem.id)}
                          >
                            <RefreshCw size={13} className="text-cyan-400" />
                          </button>
                        )}
                        {(tItem.status === 'pending' || tItem.status === 'running') && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Cancel"
                            onClick={() => cancelMutation.mutate(tItem.id)}
                          >
                            <XCircle size={13} className="text-rose-400" />
                          </button>
                        )}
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
