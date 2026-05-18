import type { Pool, PoolClient } from 'pg'

import { broadcastCameraUpdated } from '../realtime/ws.js'
import { logStructured } from '../lib/logger.js'
import type { CameraDto } from '../../../shared/dto.js'

export type ConnectionStatus = 'connected' | 'disconnected' | 'unreachable' | 'unknown'

export type CameraConnectionReport = {
  cameraId: string
  connectionStatus: ConnectionStatus
  error?: string | null
  lastFrameAt?: string | null
}

export type CameraDisplayStatus = 'inactive' | 'connected' | 'disconnected' | 'error'

export function deriveCameraDisplayStatus(
  adminStatus: string,
  connectionStatus: string,
): CameraDisplayStatus {
  if (adminStatus === 'inactive') return 'inactive'
  if (adminStatus === 'error') return 'error'
  if (connectionStatus === 'connected') return 'connected'
  if (connectionStatus === 'unreachable') return 'error'
  if (connectionStatus === 'disconnected') return 'disconnected'
  return 'disconnected'
}

export async function reportCameraConnections(
  client: Pool | PoolClient,
  reports: CameraConnectionReport[],
): Promise<CameraDto[]> {
  if (reports.length === 0) return []

  const updated: CameraDto[] = []

  for (const report of reports) {
    const { rows } = await client.query<{
      id: string
      status: string
      connection_status: string
    }>(
      `UPDATE camera c
       SET connection_status = $2,
           connection_checked_at = NOW(),
           connection_error = $3,
           last_frame_at = COALESCE($4::timestamptz, last_frame_at),
           status = CASE
             WHEN c.status = 'inactive' THEN c.status
             WHEN $2 = 'unreachable' AND c.status = 'active' THEN 'error'
             WHEN $2 = 'connected' AND c.status = 'error' THEN 'active'
             ELSE c.status
           END
       WHERE c.id = $1::uuid
       RETURNING c.id, c.status, c.connection_status`,
      [
        report.cameraId,
        report.connectionStatus,
        report.error?.trim() || null,
        report.lastFrameAt ?? null,
      ],
    )

    if (rows.length === 0) continue

    const dtoRows = await client.query<CameraDto>(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       LEFT JOIN zone z ON z.id = c.zone_id
       WHERE c.id = $1::uuid`,
      [report.cameraId],
    )
    const row = dtoRows.rows[0]
    if (!row) continue

    const withDisplay = {
      ...row,
      display_status: deriveCameraDisplayStatus(row.status, row.connection_status ?? 'unknown'),
    }
    updated.push(withDisplay)
    broadcastCameraUpdated(withDisplay)
  }

  if (updated.length > 0) {
    logStructured('debug', 'camera_connection_reported', {
      count: updated.length,
      statuses: updated.map((c) => ({
        id: c.id,
        connection_status: c.connection_status,
        display_status: c.display_status,
      })),
    })
  }

  return updated
}
