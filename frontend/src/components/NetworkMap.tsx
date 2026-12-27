import { useState } from 'react'
import { Cpu, Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import type { NetworkTopology } from '../types'

interface NetworkMapProps {
  topology?: NetworkTopology
  wsConnected: boolean
}

const NODE_POSITIONS: Record<string, { x: number; y: number; color: string }> = {
  gateway: { x: 20, y: 24, color: '#55e6ff' },
  providers: { x: 80, y: 24, color: '#9b7bff' },
  accounts: { x: 18, y: 76, color: '#4de0b3' },
  workers: { x: 82, y: 76, color: '#ffb86c' },
  sessions: { x: 50, y: 14, color: '#61a8ff' },
}

export default function NetworkMap({ topology, wsConnected }: NetworkMapProps) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const [fullscreen, setFullscreen] = useState(false)
  const [selectedId, setSelectedId] = useState<string>('muse-core')
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const nodes = topology?.nodes ?? []
  const core = topology?.core

  const handleMouseDown = (e: React.MouseEvent) => {
    setDragging(true)
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging) return
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y })
  }

  const handleMouseUp = () => setDragging(false)

  const selectedNode = nodes.find((n) => n.id === selectedId)

  return (
    <section className="panel network-panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">MUSE CORE — Live Network Topology</div>
          <div className="panel-caption">
            Real-time WebSocket telemetry · {wsConnected ? 'Connected' : 'Reconnecting...'}
          </div>
        </div>
        <span className="live-pill">
          <i style={{ background: wsConnected ? '#4de0b3' : '#ffbd75' }} />
          {wsConnected ? 'LIVE WS' : 'SYNCING'}
        </span>
      </div>

      <div
        className={`network-stage ${fullscreen ? 'fullscreen' : ''}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        style={{ cursor: dragging ? 'grabbing' : 'grab' }}
      >
        <div className="network-grid" />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: dragging ? 'none' : 'transform 0.15s ease-out',
          }}
        >
          <svg className="network-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
            {nodes.map((n, idx) => {
              const pos = NODE_POSITIONS[n.category] ?? { x: 50, y: 50, color: '#55e6ff' }
              const activeFlow = n.active > 0 || (core?.total_requests ?? 0) > 0
              return (
                <g key={n.id}>
                  <line
                    x1="50"
                    y1="50"
                    x2={pos.x}
                    y2={pos.y}
                    stroke={pos.color}
                    strokeOpacity={0.45}
                    strokeWidth="0.45"
                    strokeDasharray="1.5 1.2"
                  />
                  {activeFlow && (
                    <circle r="0.9" fill={pos.color}>
                      <animateMotion
                        dur={`${2.2 + idx * 0.4}s`}
                        repeatCount="indefinite"
                        path={`M 50 50 L ${pos.x} ${pos.y}`}
                      />
                    </circle>
                  )}
                </g>
              )
            })}
          </svg>

          <button
            type="button"
            className={`core-node ${selectedId === 'muse-core' ? 'chosen' : ''}`}
            onClick={() => setSelectedId('muse-core')}
            onMouseEnter={() => setHoveredId('muse-core')}
            onMouseLeave={() => setHoveredId(null)}
          >
            <Cpu size={18} className="core-ring" />
            <b>{core?.label ?? 'MUSE CORE'}</b>
            <small>{core?.total_requests ?? 0} REQS</small>
            <em>{core?.failed_requests ?? 0} ERR</em>
          </button>

          {nodes.map((n) => {
            const pos = NODE_POSITIONS[n.category] ?? { x: 50, y: 50, color: '#55e6ff' }
            const statusColor =
              n.status === 'online' ? pos.color : n.status === 'warning' ? '#ffbd75' : '#ff858b'
            return (
              <button
                key={n.id}
                type="button"
                className={`provider-node ${selectedId === n.id ? 'chosen' : ''}`}
                style={
                  {
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    '--node-color': statusColor,
                  } as React.CSSProperties
                }
                onClick={() => setSelectedId(n.id)}
                onMouseEnter={() => setHoveredId(n.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                <span className="node-dot" />
                <b style={{ fontSize: 11 }}>{n.label}</b>
                <small style={{ fontSize: 9, color: '#9aa8bc' }}>{n.metric}</small>
              </button>
            )
          })}
        </div>

        {(hoveredId || selectedId) && (
          <div
            style={{
              position: 'absolute',
              left: 12,
              top: 10,
              background: '#0e1626e6',
              border: '1px solid #2b3952',
              borderRadius: 6,
              padding: '6px 10px',
              fontSize: 10,
              color: '#cbd5e1',
              zIndex: 10,
            }}
          >
            {selectedNode
              ? `${selectedNode.label}: ${selectedNode.metric} (${selectedNode.status})`
              : `MUSE CORE: ${core?.total_requests ?? 0} total · ${core?.active_sessions ?? 0} WS sessions`}
          </div>
        )}

        <div className="map-controls">
          <button type="button" title="Zoom In" onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}>
            <ZoomIn size={13} />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" title="Zoom Out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}>
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            title="Reset View"
            onClick={() => {
              setZoom(1)
              setPan({ x: 0, y: 0 })
            }}
          >
            <RotateCcw size={13} />
          </button>
          <button type="button" title="Fullscreen" onClick={() => setFullscreen((f) => !f)}>
            {fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>
    </section>
  )
}
