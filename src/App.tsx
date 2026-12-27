import { useMemo, useState } from 'react'
import { Activity, Bell, ChevronDown, Cpu, Menu, MoreHorizontal, Server, ShieldCheck, Zap } from 'lucide-react'
import Sidebar from './components/Sidebar'
import StatCard from './components/StatCard'
import NetworkMap from './components/NetworkMap'
import AccountPool from './components/AccountPool'
import GeminiProvider from './components/GeminiProvider'
import { initialAccounts, initialActivity } from './data'
import type { Account, Activity as ActivityItem } from './types'

export default function App() {
  const [active, setActive] = useState('Dashboard')
  const [accounts, setAccounts] = useState<Account[]>(initialAccounts)
  const [activity, setActivity] = useState<ActivityItem[]>(initialActivity)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const ready = accounts.filter(a => a.enabled && (a.status === 'Ready' || a.status === 'Working')).length
  const totalUsage = accounts.reduce((sum, a) => sum + a.usage, 0)
  const addLog = (title: string, detail: string, tone: ActivityItem['tone'] = 'cyan') => setActivity(prev => [{ id: Date.now(), title, detail, time: new Date().toLocaleTimeString('en-GB'), tone }, ...prev].slice(0, 7))
  const pageTitle = active === 'Dashboard' ? 'Overview' : active
  const stats = useMemo(() => [
    { title: 'TOTAL ACCOUNTS', value: String(accounts.length).padStart(2,'0'), sub: `${ready} accounts available`, icon: Cpu, color: 'cyan', trend: '+2 this week' },
    { title: 'ACTIVE REQUESTS', value: '12', sub: 'Across all providers', icon: Activity, color: 'violet', trend: 'Live' },
    { title: 'TOTAL REQUESTS', value: '8,492', sub: 'Requests processed · demo', icon: Zap, color: 'amber', trend: '+12.8%' },
    { title: 'TOKENS CONSUMED', value: `${(totalUsage/1000).toFixed(1)}K`, sub: 'Across connected accounts', icon: Server, color: 'green', trend: '+8.2%' }
  ], [accounts.length, ready, totalUsage])
  return <div className="app-shell">
    <div className={`mobile-overlay ${sidebarOpen ? 'show' : ''}`} onClick={() => setSidebarOpen(false)}/>
    <div className={sidebarOpen ? 'mobile-sidebar open' : 'mobile-sidebar'}><Sidebar active={active} onNavigate={name => {setActive(name); setSidebarOpen(false)}}/></div>
    <Sidebar active={active} onNavigate={setActive}/>
    <main className="main-content">
      <header className="topbar"><div className="flex items-center gap-3"><button className="mobile-menu icon-btn" onClick={() => setSidebarOpen(true)}><Menu size={19}/></button><div><div className="breadcrumb">WORKSPACE <span>/</span> <b>{pageTitle.toUpperCase()}</b></div><div className="page-heading">{pageTitle}</div></div></div><div className="top-actions"><div className="server-pill"><span className="pulse-dot"/> Local Gateway <b>ONLINE</b></div><button className="icon-btn notification"><Bell size={17}/><i/></button><div className="top-avatar">KA</div><button className="top-user">Admin <ChevronDown size={14}/></button></div></header>
      <div className="content-area">
        {active === 'AI Providers' ? <GeminiProvider/> : <>
        <div className="welcome-row"><div><h1>Good morning, Admin <span>✦</span></h1><p>Here's what's happening with your AI infrastructure today.</p></div><div className="date-chip">DEC 27, 2026 <span>·</span> SYSTEM OVERVIEW</div></div>
        <div className="stats-grid">{stats.map(s => <StatCard key={s.title} {...s}/>)}</div>
        <div className="section-grid"><NetworkMap/><section className="panel quick-panel"><div className="panel-head"><div><div className="panel-title">System Health</div><div className="panel-caption">Gateway performance overview</div></div><button className="icon-btn"><MoreHorizontal size={17}/></button></div><div className="health-score"><div className="health-ring"><div><strong>98</strong><small>/100</small></div></div><div><div className="health-good">Excellent health</div><div className="panel-caption">All core services operational</div></div></div><div className="health-list"><div><span><i className="health-dot cyan-bg"/> API Gateway</span><b>Operational</b></div><div><span><i className="health-dot violet-bg"/> Provider Pool</span><b>{ready}/{accounts.length} ready</b></div><div><span><i className="health-dot green-bg"/> Task Queue</span><b>Operational</b></div><div><span><i className="health-dot amber-bg"/> Network</span><b>Stable</b></div></div><button className="health-link" onClick={() => setActive('Live Network')}>View system diagnostics <span>→</span></button></section></div>
        <div className="lower-grid"><AccountPool accounts={accounts} setAccounts={setAccounts} onLog={addLog}/><section className="panel activity-panel"><div className="panel-head"><div><div className="panel-title">Live Activity</div><div className="panel-caption">Latest system events</div></div><span className="live-pill"><i/> STREAM</span></div><div className="activity-list">{activity.map(item => <div className="activity-item" key={item.id}><div className={`activity-icon ${item.tone}`}><Activity size={14}/></div><div className="min-w-0 flex-1"><div className="activity-title">{item.title}</div><div className="activity-detail">{item.detail}</div></div><time>{item.time}</time></div>)}</div><button className="view-logs" onClick={() => setActive('Logs & History')}>View all activity <span>→</span></button></section></div>
        <footer className="footer"><span>© 2026 KHS MUSE AI ROUTER PRO <i>·</i> Phase 01 UI Preview</span><span><ShieldCheck size={13}/> Secure workspace interface <i>·</i> v0.2.0</span></footer>
        </>}
      </div>
    </main>
  </div>
}
