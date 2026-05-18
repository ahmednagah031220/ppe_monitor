import { Request, Response } from 'express'
import pool from '../config/db.js'
import {
  reportCameraConnections,
  type CameraConnectionReport,
  type ConnectionStatus,
} from '../services/cameraConnectivity.js'

const ALLOWED: ConnectionStatus[] = ['connected', 'disconnected', 'unreachable', 'unknown']

function parseReports(body: unknown): CameraConnectionReport[] | null {
  if (!body || typeof body !== 'object') return null
  const raw = (body as { cameras?: unknown }).cameras
  if (!Array.isArray(raw)) return null

  const out: CameraConnectionReport[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const cameraId = typeof row.camera_id === 'string' ? row.camera_id.trim() : ''
    const connectionStatus = typeof row.connection_status === 'string'
      ? (row.connection_status.trim() as ConnectionStatus)
      : 'unknown'
    if (!cameraId) continue
    if (!ALLOWED.includes(connectionStatus)) continue
    out.push({
      cameraId,
      connectionStatus,
      error: typeof row.error === 'string' ? row.error : null,
      lastFrameAt: typeof row.last_frame_at === 'string' ? row.last_frame_at : null,
    })
  }
  return out
}

/** Internal: ingestion reports per-camera RTSP health. */
export const postCameraConnectionReport = async (req: Request, res: Response): Promise<void> => {
  try {
    const reports = parseReports(req.body)
    if (!reports) {
      res.status(400).json({ error: 'cameras must be a non-empty array' })
      return
    }

    const updated = await reportCameraConnections(pool, reports)
    res.status(200).json({ updated: updated.length, cameras: updated })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    res.status(500).json({ error: message })
  }
}
