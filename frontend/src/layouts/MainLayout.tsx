import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Cpu,
  Globe,
  HardDriveUpload,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react'
import { useAppStore } from '../stores/appStore'
import { t } from '../utils/i18n'

const NAV_GROUPS = [
  {
    heading: 'CORE',
    items: [
      { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      { to: '/accounts', labelKey: 'nav.accounts', icon: Users },
      { to: '/import', labelKey: 'nav.import', icon: HardDriveUpload },
      { to: '/tasks', labelKey: 'nav.tasks', icon: ListTodo },
    ],
  },
  {
    heading: 'GATEWAY & NETWORK',
    items: [
      { to: '/providers', labelKey: 'nav.providers', icon: Server },
      { to: '/gateway', labelKey: 'nav.gateway', icon: Cpu },
      { to: '/proxy', labelKey: 'nav.proxy', icon: Globe },
      { to: '/monitoring', labelKey: 'nav.monitoring', icon: Activity },
    ],
  },
  {
    heading: 'INSIGHTS & SYSTEM',
    items: [
      { to: '/analytics', labelKey: 'nav.analytics', icon: BarChart3 },
      { to: '/logs', labelKey: 'nav.logs', icon: ScrollText },
      { to: '/settings', labelKey: 'nav.settings', icon: Settings },
      { to: '/license', labelKey: 'nav.license', icon: KeyRound },
    ],
  },
]

export default function MainLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { language, setLanguage, theme, toggleTheme, user, logout, wsConnected } = useAppStore()
  const location = useLocation()

  const activeItem = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.to === location.pathname)
  const pageTitle = activeItem ? t(language, activeItem.labelKey) : t(language, 'nav.dashboard')

  const SidebarContent = () => (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <Cpu size={19} />
        </div>
        <div>
          <div className="brand-name">
            KHS <span>MUSE</span>
          </div>
          <div className="brand-sub">AI ROUTER PRO</div>
        </div>
      </div>

      <div className="workspace-switch">
        <span className="workspace-dot" />
        <span>GodMode + MUSE v1.1</span>
      </div>

      <nav className="side-nav">
        {NAV_GROUPS.map((group) => (
          <div className="nav-group" key={group.heading}>
            <div className="nav-heading">{group.heading}</div>
            {group.items.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={15} />
                  <span>{t(language, item.labelKey)}</span>
                </NavLink>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="profile-row">
          <div className="avatar">{user?.username?.slice(0, 2).toUpperCase() || 'AD'}</div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate">{user?.username || 'Admin'}</div>
            <div className="text-[10px] text-slate-400 truncate">{user?.role || 'admin'}</div>
          </div>
          <button type="button" className="icon-btn" title={t(language, 'common.logout')} onClick={logout}>
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  )

  return (
    <div className={`app-shell ${theme === 'light' ? 'theme-light' : ''}`}>
      <div className={`mobile-overlay ${sidebarOpen ? 'show' : ''}`} onClick={() => setSidebarOpen(false)} />
      <div className={`mobile-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="relative h-full">
          <SidebarContent />
          <button
            type="button"
            className="icon-btn absolute right-2 top-3 z-50"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="hidden md:block">
        <SidebarContent />
      </div>

      <main className="main-content">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <button type="button" className="mobile-menu icon-btn" onClick={() => setSidebarOpen(true)}>
              <Menu size={19} />
            </button>
            <div>
              <div className="breadcrumb">
                KHS MUSE <span>/</span> <b>{pageTitle.toUpperCase()}</b>
              </div>
              <div className="page-heading">{pageTitle}</div>
            </div>
          </div>

          <div className="top-actions">
            <div className="server-pill">
              <span className="pulse-dot" style={{ background: wsConnected ? '#4de0b3' : '#ffbd75' }} />
              <b>{wsConnected ? t(language, 'header.gatewayOnline') : t(language, 'header.gatewayOffline')}</b>
            </div>

            <button
              type="button"
              className="secondary-btn"
              style={{ padding: '5px 9px', fontSize: 10 }}
              onClick={() => setLanguage(language === 'en' ? 'km' : 'en')}
              title="Switch Language (English / Khmer)"
            >
              {language === 'en' ? 'EN / ខ្មែរ' : 'ខ្មែរ / EN'}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title="Toggle Light / Dark Theme"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div className="top-avatar">{user?.username?.slice(0, 2).toUpperCase() || 'AD'}</div>
          </div>
        </header>

        <div className="content-area">
          <Outlet />
          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-[11px] text-slate-500">
            <span>© 2026 KHS MUSE AI ROUTER PRO · Unified Gateway & Account Pool</span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-400" /> Encrypted Credentials · v1.1.0
            </span>
          </footer>
        </div>
      </main>
    </div>
  )
}
