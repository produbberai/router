import type { Account, Activity } from './types'

export const initialAccounts: Account[] = [
  { id: 'ACC-001', provider: 'OpenAI', label: 'Primary Workspace', email: 'dev•••@example.com', status: 'Ready', usage: 1240, limit: 5000, latency: 184, enabled: true, lastCheck: '2 min ago' },
  { id: 'ACC-002', provider: 'Google Gemini', label: 'Gemini Studio', email: 'team•••@example.com', status: 'Working', usage: 2840, limit: 5000, latency: 231, enabled: true, lastCheck: 'Just now' },
  { id: 'ACC-003', provider: 'Anthropic', label: 'Claude Account', email: 'ai•••@example.com', status: 'Ready', usage: 760, limit: 3000, latency: 196, enabled: true, lastCheck: '5 min ago' },
  { id: 'ACC-004', provider: 'DeepSeek', label: 'DeepSeek API', email: 'ops•••@example.com', status: 'Rate Limited', usage: 2980, limit: 3000, latency: 620, enabled: true, lastCheck: '1 min ago' },
  { id: 'ACC-005', provider: 'OpenRouter', label: 'Router Backup', email: 'backup•••@example.com', status: 'Disabled', usage: 0, limit: 5000, latency: 0, enabled: false, lastCheck: 'Yesterday' }
]

export const initialActivity: Activity[] = [
  { id: 1, title: 'Gateway initialized', detail: 'MUSE Core dashboard is ready', time: '09:41:08', tone: 'cyan' },
  { id: 2, title: 'Account health check', detail: 'OpenAI · Primary Workspace · Ready', time: '09:40:52', tone: 'violet' },
  { id: 3, title: 'Provider response received', detail: 'Gemini Studio · 231 ms', time: '09:40:31', tone: 'cyan' },
  { id: 4, title: 'Rate limit warning', detail: 'DeepSeek API is near configured limit', time: '09:39:57', tone: 'amber' }
]
