import { Activity, Boxes, ChartColumnIncreasing, CircleHelp, Cpu, Gauge, KeyRound, Network, Settings2, ShieldCheck, SlidersHorizontal, Workflow } from 'lucide-react'

const groups = [
  { label: 'WORKSPACE', items: [
    { name: 'Dashboard', icon: Gauge }, { name: 'Account Pool', icon: Boxes },
    { name: 'AI Providers', icon: Cpu }, { name: 'API Gateway', icon: Workflow },
    { name: 'Tasks & Queue', icon: Activity }
  ]},
  { label: 'MONITORING', items: [
    { name: 'Live Network', icon: Network }, { name: 'Analytics & Usage', icon: ChartColumnIncreasing },
    { name: 'Logs & History', icon: SlidersHorizontal }
  ]},
  { label: 'SYSTEM', items: [
    { name: 'API Keys', icon: KeyRound }, { name: 'Security', icon: ShieldCheck },
    { name: 'Settings', icon: Settings2 }
  ]}
]

export default function Sidebar({ active, onNavigate }: { active: string; onNavigate: (name: string) => void }) {
  return <aside className="sidebar">
    <div className="brand">
      <div className="brand-mark"><Network size={22}/></div>
      <div><div className="brand-name">KHS <span>MUSE</span></div><div className="brand-sub">AI ROUTER PRO</div></div>
    </div>
    <div className="workspace-switch"><div className="workspace-dot"/> <span>Personal Workspace</span><span className="ml-auto text-slate-500">⌄</span></div>
    <nav className="side-nav">
      {groups.map(group => <div key={group.label} className="nav-group">
        <div className="nav-heading">{group.label}</div>
        {group.items.map(({ name, icon: Icon }) => <button key={name} onClick={() => onNavigate(name)} className={`nav-item ${active === name ? 'active' : ''}`}>
          <Icon size={17}/><span>{name}</span>{name === 'Account Pool' && <span className="nav-count">05</span>}
        </button>)}
      </div>)}
    </nav>
    <div className="sidebar-bottom">
      <div className="plan-card"><div className="flex items-center gap-2 text-xs font-semibold text-white"><span className="plan-spark">✦</span> PRO WORKSPACE</div><p>Manage your AI infrastructure from one place.</p><button onClick={() => onNavigate('Settings')}>Workspace settings <span>→</span></button></div>
      <div className="profile-row"><div className="avatar">K</div><div className="min-w-0"><div className="text-sm font-semibold text-slate-200">Workspace Admin</div><div className="text-xs text-slate-500">Administrator</div></div><CircleHelp className="ml-auto text-slate-500" size={17}/></div>
    </div>
  </aside>
}
