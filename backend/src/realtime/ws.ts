import type { Server as HttpServer } from 'node:http'
import { WebSocketServer } from 'ws'
import jwt from 'jsonwebtoken'

interface RealtimeJwtPayload {
  id: string
  email: string
  role: string
}

let violationWss: WebSocketServer | null = null

export const initializeRealtime = (server: HttpServer): void => {
  violationWss = new WebSocketServer({
    server,
    path: '/ws/violations',
  })

  violationWss.on('connection', (socket, req) => {
    const host = req.headers.host ?? 'localhost'
    const url = new URL(req.url ?? '/ws/violations', `http://${host}`)
    const token = url.searchParams.get('token')
    if (!token) {
      socket.close(1008, 'Unauthorized')
      return
    }
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET!) as RealtimeJwtPayload
      if (!['admin', 'supervisor'].includes(payload.role)) {
        socket.close(1008, 'Forbidden')
      }
    } catch {
      socket.close(1008, 'Unauthorized')
    }
  })
}

const broadcastViolationEvent = (event: string, payload: unknown): void => {
  if (!violationWss) return
  const message = JSON.stringify({ event, data: payload })
  for (const client of violationWss.clients) {
    if (client.readyState === client.OPEN) {
      client.send(message)
    }
  }
}

export const broadcastViolationCreated = (payload: unknown): void => {
  broadcastViolationEvent('violation.created', payload)
}

export const broadcastViolationUpdated = (payload: unknown): void => {
  broadcastViolationEvent('violation.updated', payload)
}

export const broadcastCameraUpdated = (payload: unknown): void => {
  broadcastViolationEvent('camera.updated', payload)
}
