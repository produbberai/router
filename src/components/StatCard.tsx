import type { LucideIcon } from 'lucide-react'
export default function StatCard({ title, value, sub, icon: Icon, color, trend }: { title: string; value: string; sub: string; icon: LucideIcon; color: string; trend?: string }) {
  return <div className="stat-card">
    <div className="flex items-start justify-between"><div className="stat-label">{title}</div><div className={`stat-icon ${color}`}><Icon size={18}/></div></div>
    <div className="mt-3 flex items-end gap-2"><div className="stat-value">{value}</div>{trend && <span className="trend">{trend}</span>}</div>
    <div className="stat-sub">{sub}</div>
  </div>
}
