import { KeyRound, ShieldCheck } from 'lucide-react'

export default function LicensePage() {
  return (
    <section className="panel p-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <div className="stat-icon violet">
          <KeyRound size={18} />
        </div>
        <div>
          <h2 className="panel-title">KHS MUSE AI ROUTER PRO — License & Activation</h2>
          <p className="panel-caption">Unified Desktop (Electron) & Web Control Plane</p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs">
        <div className="flex justify-between">
          <span className="text-slate-400">Edition</span>
          <span className="font-semibold text-cyan-300">PRO Unified Edition v1.1.0</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Status</span>
          <span className="flex items-center gap-1 text-emerald-300">
            <ShieldCheck size={13} /> Active Local Workspace
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Modules</span>
          <span>GodMode Account Pool · MUSE Core · Smart Routing · AI Gateway</span>
        </div>
      </div>
    </section>
  )
}
