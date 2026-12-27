import { useMemo, useState } from 'react'
import { Check, ChevronDown, CirclePlus, MoreHorizontal, Pencil, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import type { Account, AccountStatus } from '../types'

const statusClass: Record<AccountStatus, string> = { Ready: 'status-ready', Working: 'status-working', 'Rate Limited': 'status-warning', Expired: 'status-error', Error: 'status-error', Disabled: 'status-disabled' }

export default function AccountPool({ accounts, setAccounts, onLog }: { accounts: Account[]; setAccounts: (a: Account[]) => void; onLog: (title: string, detail: string, tone?: 'cyan'|'violet'|'amber'|'red') => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const [form, setForm] = useState({ provider: 'OpenAI', label: '', email: '' })
  const filtered = useMemo(() => accounts.filter(a => (filter === 'All' || a.status === filter) && `${a.provider} ${a.label} ${a.email}`.toLowerCase().includes(query.toLowerCase())), [accounts, filter, query])

  function openAdd() { setEditing(null); setForm({ provider: 'OpenAI', label: '', email: '' }); setShowModal(true) }
  function openEdit(a: Account) { setEditing(a); setForm({ provider: a.provider, label: a.label, email: a.email }); setShowModal(true); setMenu(null) }
  function save() {
    if (!form.label.trim()) return
    if (editing) setAccounts(accounts.map(a => a.id === editing.id ? { ...a, ...form } : a))
    else setAccounts([{ id: `ACC-${String(Date.now()).slice(-5)}`, ...form, status: 'Ready', usage: 0, limit: 5000, latency: 0, enabled: true, lastCheck: 'Not verified' }, ...accounts])
    onLog(editing ? 'Account updated' : 'Account added', `${form.provider} · ${form.label}`, 'cyan')
    setShowModal(false)
  }
  function verify(a: Account) {
    setAccounts(accounts.map(x => x.id === a.id ? { ...x, status: x.enabled ? 'Ready' : 'Disabled', lastCheck: 'Just now', latency: x.enabled ? 180 + Math.round(Math.random()*90) : 0 } : x))
    onLog('Account verification completed', `${a.provider} · ${a.label} · UI demo result`, 'violet'); setMenu(null)
  }
  function toggle(a: Account) { setAccounts(accounts.map(x => x.id === a.id ? { ...x, enabled: !x.enabled, status: !x.enabled ? 'Ready' : 'Disabled' } : x)); setMenu(null) }
  function remove(a: Account) { if (confirm(`Delete ${a.label}?`)) { setAccounts(accounts.filter(x => x.id !== a.id)); onLog('Account deleted', a.label, 'amber') } setMenu(null) }

  return <section className="panel account-panel">
    <div className="panel-head account-head"><div><div className="panel-title">Account Pool</div><div className="panel-caption">Manage and monitor connected provider accounts</div></div><button className="primary-btn" onClick={openAdd}><CirclePlus size={16}/> Add Account</button></div>
    <div className="account-toolbar"><div className="search-box"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search accounts or providers..."/></div><div className="filter-wrap"><select value={filter} onChange={e => setFilter(e.target.value)}><option>All</option><option>Ready</option><option>Working</option><option>Rate Limited</option><option>Expired</option><option>Error</option><option>Disabled</option></select><ChevronDown size={13}/></div></div>
    <div className="table-wrap"><table className="account-table"><thead><tr><th>ACCOUNT / PROVIDER</th><th>STATUS</th><th>USAGE</th><th>LATENCY</th><th>LAST CHECK</th><th/></tr></thead><tbody>
      {filtered.map(a => <tr key={a.id}><td><div className="account-cell"><div className={`provider-logo ${a.provider.toLowerCase().split(' ')[0]}`}>{a.provider === 'Google Gemini' ? 'G' : a.provider === 'Anthropic' ? 'A' : a.provider === 'DeepSeek' ? 'D' : 'O'}</div><div><div className="account-name">{a.label}</div><div className="account-meta">{a.provider} <span>·</span> {a.email}</div></div></div></td>
      <td><span className={`status-badge ${statusClass[a.status]}`}><i/>{a.status}</span></td>
      <td><div className="usage-cell"><div className="usage-numbers">{a.usage.toLocaleString()} <span>/ {a.limit.toLocaleString()}</span></div><div className="usage-track"><i style={{ width: `${Math.min(100, a.usage/a.limit*100)}%` }}/></div></div></td>
      <td><span className="latency">{a.latency ? `${a.latency} ms` : '—'}</span></td><td className="last-check">{a.lastCheck}</td>
      <td className="relative"><button className="icon-btn" onClick={() => setMenu(menu === a.id ? null : a.id)}><MoreHorizontal size={18}/></button>{menu === a.id && <div className="row-menu"><button onClick={() => verify(a)}><ShieldCheck size={14}/> Verify</button><button onClick={() => openEdit(a)}><Pencil size={14}/> Edit</button><button onClick={() => toggle(a)}>{a.enabled ? <X size={14}/> : <Check size={14}/>} {a.enabled ? 'Disable' : 'Enable'}</button><button className="danger" onClick={() => remove(a)}><Trash2 size={14}/> Delete</button></div>}</td>
      </tr>)}
      {filtered.length === 0 && <tr><td colSpan={6} className="empty-row">No accounts match your search.</td></tr>}
    </tbody></table></div>
    <div className="table-footer"><span>Showing <b>{filtered.length}</b> of <b>{accounts.length}</b> accounts</span><span>Account data is stored in this browser session only</span></div>
    {showModal && <div className="modal-backdrop" onClick={() => setShowModal(false)}><div className="account-modal" onClick={e => e.stopPropagation()}><div className="flex justify-between items-center"><h3>{editing ? 'Edit account' : 'Add account'}</h3><button className="icon-btn" onClick={() => setShowModal(false)}><X size={17}/></button></div><p>Enter display details for this account. Credentials are not collected in Phase 01.</p><label>Provider<select value={form.provider} onChange={e => setForm({...form, provider:e.target.value})}><option>OpenAI</option><option>Google Gemini</option><option>Anthropic</option><option>DeepSeek</option><option>OpenRouter</option><option>Ollama</option></select></label><label>Account name<input value={form.label} onChange={e => setForm({...form, label:e.target.value})} placeholder="e.g. Main workspace"/></label><label>Masked email / identifier<input value={form.email} onChange={e => setForm({...form, email:e.target.value})} placeholder="e.g. user•••@example.com"/></label><div className="flex justify-end gap-2 mt-5"><button className="secondary-btn" onClick={() => setShowModal(false)}>Cancel</button><button className="primary-btn" onClick={save} disabled={!form.label.trim()}>Save account</button></div></div></div>}
  </section>
}
