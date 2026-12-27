import { useState, type CSSProperties } from 'react'
import { Maximize2, Minus, Plus, Radio } from 'lucide-react'

const nodes = [
  { id: 'openai', x: 18, y: 25, name: 'OpenAI', detail: '2 accounts · Connected', color: '#55e6ff', r: 18 },
  { id: 'gemini', x: 78, y: 20, name: 'Gemini', detail: '1 account · Connected', color: '#9b7bff', r: 18 },
  { id: 'claude', x: 83, y: 72, name: 'Anthropic', detail: '1 account · Connected', color: '#ffad70', r: 18 },
  { id: 'deepseek', x: 17, y: 76, name: 'DeepSeek', detail: '1 account · Limited', color: '#4de0b3', r: 18 },
]
export default function NetworkMap() {
  const [selected, setSelected] = useState('core')
  const [zoom, setZoom] = useState(1)
  const [expanded, setExpanded] = useState(false)
  return <section className={`panel network-panel ${expanded ? 'network-expanded' : ''}`}>
    <div className="panel-head"><div><div className="panel-title">Live Network Visualization</div><div className="panel-caption">Real-time topology · UI preview mode</div></div><div className="flex items-center gap-2"><span className="live-pill"><i/> LIVE PREVIEW</span><button className="icon-btn" onClick={() => setExpanded(!expanded)} title="Toggle expanded"><Maximize2 size={15}/></button></div></div>
    <div className="network-stage">
      <div className="network-grid"/>
      <div className="network-orbit orbit-one"/><div className="network-orbit orbit-two"/>
      <svg className="network-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
        {nodes.map(n => <g key={n.id}><line x1="50" y1="49" x2={n.x} y2={n.y} stroke={n.color} strokeWidth=".35" strokeDasharray="1.3 1.8" opacity=".7"/><circle r="1.1" fill={n.color}><animateMotion dur={`${3 + n.x / 40}s`} repeatCount="indefinite" path={`M 50 49 L ${n.x} ${n.y}`}/></circle></g>)}
      </svg>
      <button className={`core-node ${selected === 'core' ? 'chosen' : ''}`} onClick={() => setSelected('core')}><span className="core-ring"><Radio size={23}/></span><b>MUSE CORE</b><small>API GATEWAY</small><em>ONLINE</em></button>
      {nodes.map(n => <button key={n.id} className={`provider-node ${selected === n.id ? 'chosen' : ''}`} style={{ left: `${n.x}%`, top: `${n.y}%`, '--node-color': n.color } as CSSProperties} onClick={() => setSelected(n.id)}><span className="node-dot"/><b>{n.name}</b><small>{n.detail}</small></button>)}
      <div className="map-controls"><button onClick={() => setZoom(z => Math.min(1.4, z + .1))}><Plus size={14}/></button><span>{Math.round(zoom * 100)}%</span><button onClick={() => setZoom(z => Math.max(.7, z - .1))}><Minus size={14}/></button></div>
      <div className="map-legend"><span><i className="legend-cyan"/> Active connection</span><span><i className="legend-violet"/> Provider node</span></div>
    </div>
    <div className="network-foot"><div><span className="foot-dot green"/> Gateway status <b>Operational</b></div><div>Selected: <b>{selected === 'core' ? 'MUSE Core' : nodes.find(n => n.id === selected)?.name}</b></div><div>4 provider nodes <b>·</b> 1 core</div></div>
  </section>
}
