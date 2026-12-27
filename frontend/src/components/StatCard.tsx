import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'

interface StatCardProps {
  title: string
  value: string
  sub: string
  icon: LucideIcon
  color: 'cyan' | 'violet' | 'amber' | 'green'
  trend?: string
}

export default function StatCard({ title, value, sub, icon: Icon, color, trend }: StatCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="stat-card"
    >
      <div className="flex items-start justify-between">
        <span className="stat-label">{title}</span>
        <div className={`stat-icon ${color}`}>
          <Icon size={16} />
        </div>
      </div>
      <div className="mt-3 flex items-end gap-2">
        <div className="stat-value">{value}</div>
        {trend && <span className="trend">{trend}</span>}
      </div>
      <div className="stat-sub">{sub}</div>
    </motion.div>
  )
}
