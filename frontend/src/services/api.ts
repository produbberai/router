import { useAppStore } from '../stores/appStore'

const API_BASE = import.meta.env.VITE_API_BASE || ''

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = useAppStore.getState().token
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (res.status === 401) {
    useAppStore.getState().logout()
    throw new Error('Session expired. Please sign in again.')
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const errBody = await res.json()
      detail = errBody.detail?.error?.message || errBody.detail || JSON.stringify(errBody)
    } catch {
      detail = await res.text()
    }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }

  return res.json() as Promise<T>
}

export function getWebSocketUrl(token: string): string {
  if (API_BASE.startsWith('http')) {
    return `${API_BASE.replace(/^http/, 'ws')}/ws/telemetry?token=${encodeURIComponent(token)}`
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws/telemetry?token=${encodeURIComponent(token)}`
}
