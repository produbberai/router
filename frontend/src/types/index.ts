export type AccountStatus =
  | 'Ready'
  | 'Working'
  | 'Rate Limited'
  | 'Expired'
  | 'Unauthorized'
  | 'Error'
  | 'Disabled'

export interface Account {
  id: string
  provider_id: string
  proxy_id: string | null
  label: string
  masked_identity: string
  auth_method: 'api_key' | 'session_token' | 'oauth_token' | 'none'
  credential_preview: string
  status: AccountStatus
  enabled: boolean
  priority: number
  concurrency_limit: number
  active_requests: number
  rate_limit_rpm: number
  usage_count: number
  usage_limit: number
  avg_latency_ms: number
  available_models: string[]
  last_verified_at: string | null
  last_error: string | null
  created_at: string
}

export interface AIModelInfo {
  id: string
  display_name: string
  context_window: number
  supports_streaming: boolean
  input_cost_per_1k: number
  output_cost_per_1k: number
  enabled: boolean
}

export interface Provider {
  id: string
  name: string
  adapter_type: 'openai' | 'anthropic' | 'gemini' | 'ollama'
  base_url: string
  auth_scheme: string
  enabled: boolean
  priority: number
  rate_limit_rpm: number
  timeout_seconds: number
  health_status: string
  last_checked_at: string | null
  last_error: string | null
  models: AIModelInfo[]
}

export interface TaskItem {
  id: string
  task_type: string
  provider_id: string | null
  account_id: string | null
  model: string | null
  worker_id: string | null
  priority: number
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  token_usage: number
  error_details: string | null
  started_at: string | null
  completed_at: string | null
  duration_ms: number | null
  created_at: string
}

export interface WorkerNode {
  id: string
  name: string
  status: string
  concurrency: number
  active_jobs: number
  completed_jobs: number
  failed_jobs: number
  last_heartbeat_at: string
}

export interface ProxyItem {
  id: string
  name: string
  protocol: 'http' | 'https' | 'socks5'
  host: string
  port: number
  username: string | null
  enabled: boolean
  health_status: string
  latency_ms: number | null
  last_tested_at: string | null
  last_error: string | null
}

export interface AnalyticsResponse {
  summary: {
    total_accounts: number
    ready_accounts: number
    working_accounts: number
    failed_accounts: number
    total_requests: number
    active_requests: number
    successful_requests: number
    failed_requests: number
    total_tokens: number
    estimated_cost_usd: number
    avg_latency_ms: number
  }
  provider_breakdown: Array<{
    provider: string
    requests: number
    tokens: number
    failures: number
  }>
  timeline: Array<{
    time: string
    latency_ms: number
    tokens: number
    success: number
    failed: number
  }>
  account_performance: Array<{
    id: string
    label: string
    provider_id: string
    usage: number
    latency_ms: number
    status: string
  }>
}

export interface AuditLogItem {
  id: number
  actor: string
  action: string
  resource_type: string
  resource_id: string | null
  details: string
  tone: 'cyan' | 'violet' | 'amber' | 'red'
  created_at: string
}

export interface NetworkTopology {
  core: {
    id: string
    label: string
    status: string
    active_sessions: number
    total_requests: number
    failed_requests: number
  }
  nodes: Array<{
    id: string
    label: string
    category: string
    status: string
    metric: string
    active: number
  }>
}

export interface TelemetryEvent {
  type: string
  timestamp: string
  data: Record<string, unknown>
}
