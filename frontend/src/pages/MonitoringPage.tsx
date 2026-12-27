import { useQuery } from '@tanstack/react-query'
import NetworkMap from '../components/NetworkMap'
import { apiFetch } from '../services/api'
import { useAppStore } from '../stores/appStore'
import type { NetworkTopology } from '../types'

export default function MonitoringPage() {
  const { wsConnected, liveEvents } = useAppStore()
  const { data: topology } = useQuery<NetworkTopology>({
    queryKey: ['topology'],
    queryFn: () => apiFetch<NetworkTopology>('/api/network/topology'),
    refetchInterval: 5000,
  })

  return (
    <div className="space-y-4">
      <NetworkMap topology={topology} wsConnected={wsConnected} />

      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="panel-title">WebSocket Telemetry Stream</div>
            <div className="panel-caption">Live backend events pushed over /ws/telemetry</div>
          </div>
          <span className="live-pill">
            <i /> {wsConnected ? 'CONNECTED' : 'DISCONNECTED'}
          </span>
        </div>

        <div className="mt-3 max-h-80 overflow-auto divide-y divide-slate-800/80 font-mono text-xs">
          {liveEvents.length === 0 ? (
            <div className="py-8 text-center text-slate-500">
              Waiting for live routing, account, or task events...
            </div>
          ) : (
            liveEvents.map((evt, idx) => (
              <div key={idx} className="py-2 flex items-start justify-between gap-4">
                <div>
                  <span className="text-cyan-400 font-semibold">{evt.type}</span>{' '}
                  <span className="text-slate-300">{JSON.stringify(evt.data)}</span>
                </div>
                <span className="text-[10px] text-slate-500 shrink-0">
                  {new Date(evt.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  )
}
