import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getWebSocketUrl } from '../services/api'
import { useAppStore } from '../stores/appStore'
import type { TelemetryEvent } from '../types'

export function useTelemetryWebSocket() {
  const token = useAppStore((s) => s.token)
  const setWsConnected = useAppStore((s) => s.setWsConnected)
  const pushEvent = useAppStore((s) => s.pushEvent)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!token) return
    let ws: WebSocket | null = null
    let pingTimer: number | undefined
    let closed = false

    const connect = () => {
      if (closed) return
      ws = new WebSocket(getWebSocketUrl(token))

      ws.onopen = () => {
        setWsConnected(true)
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping')
          }
        }, 20000)
      }

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as TelemetryEvent
          if (parsed.type === 'pong') return
          pushEvent(parsed)

          if (parsed.type.startsWith('account')) {
            queryClient.invalidateQueries({ queryKey: ['accounts'] })
            queryClient.invalidateQueries({ queryKey: ['topology'] })
          } else if (parsed.type.startsWith('task')) {
            queryClient.invalidateQueries({ queryKey: ['tasks'] })
            queryClient.invalidateQueries({ queryKey: ['workers'] })
          } else if (parsed.type.startsWith('request')) {
            queryClient.invalidateQueries({ queryKey: ['analytics'] })
            queryClient.invalidateQueries({ queryKey: ['topology'] })
          }
        } catch {
          // ignore malformed messages
        }
      }

      ws.onclose = () => {
        setWsConnected(false)
        if (pingTimer) window.clearInterval(pingTimer)
        if (!closed) {
          window.setTimeout(connect, 4000)
        }
      }
    }

    connect()

    return () => {
      closed = true
      if (pingTimer) window.clearInterval(pingTimer)
      if (ws) ws.close()
    }
  }, [token, setWsConnected, pushEvent, queryClient])
}
