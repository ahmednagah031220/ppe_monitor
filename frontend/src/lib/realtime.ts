import { websocketBaseUrl } from '../config/runtimeEnv.js'

const WS_BASE = websocketBaseUrl()

export interface ViolationEvent {
  type: string
  data: Record<string, unknown>
}

export function subscribeToViolationEvents(
  cb: (event: ViolationEvent) => void,
  token: string | null,
): () => void {
  if (!WS_BASE || !token) return () => {}

  let ws: WebSocket | null = null
  let closed = false
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  function connect() {
    if (closed) return
    try {
      const url = `${WS_BASE}/ws/violations?token=${encodeURIComponent(token!)}`
      ws = new WebSocket(url)
      ws.onmessage = (e) => {
        try {
          const raw = JSON.parse(e.data as string) as Record<string, unknown>
          cb({
            type: String(raw.type ?? raw.event ?? 'unknown'),
            data: (raw.data ?? {}) as Record<string, unknown>,
          })
        } catch { /* ignore */ }
      }
      ws.onerror = () => {
        try { ws?.close() } catch { /* ignore */ }
      }
      ws.onclose = () => {
        if (!closed) retryTimer = setTimeout(connect, 5000)
      }
    } catch { /* ignore */ }
  }

  connect()
  return () => {
    closed = true
    if (retryTimer) clearTimeout(retryTimer)
    ws?.close()
  }
}
