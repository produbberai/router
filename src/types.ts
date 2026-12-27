export type AccountStatus = 'Ready' | 'Working' | 'Rate Limited' | 'Expired' | 'Error' | 'Disabled'
export interface Account {
  id: string
  provider: string
  label: string
  email: string
  status: AccountStatus
  usage: number
  limit: number
  latency: number
  enabled: boolean
  lastCheck: string
}
export interface Activity {
  id: number
  title: string
  detail: string
  time: string
  tone: 'cyan' | 'violet' | 'amber' | 'red'
}
