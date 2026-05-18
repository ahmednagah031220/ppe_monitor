import { Request, Response } from 'express'
import pool from '../config/db.js'
import type { CameraDto } from '../../../shared/dto.js'
import { deriveCameraDisplayStatus } from '../services/cameraConnectivity.js'
import { syncZoneActiveFromCameras } from '../services/zoneLifecycle.js'

function enrichCameraRow(row: CameraDto): CameraDto {
  const connection = row.connection_status ?? 'unknown'
  return {
    ...row,
    connection_status: connection,
    display_status: deriveCameraDisplayStatus(row.status, connection),
  }
}

async function deactivateCamerasWithoutZone(): Promise<void> {
  await pool.query(
    `UPDATE camera
     SET status = 'inactive'
     WHERE zone_id IS NULL
       AND status <> 'inactive'`,
  )
}

export const createCamera = async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id, name, rtsp_url, inference_fps, detection_confidence, status } = req.body

    if (!name) {
      res.status(400).json({ error: 'name is required' })
      return
    }

    const effectiveStatus = zone_id ? (status ?? 'active') : 'inactive'
    const { rows } = await pool.query<CameraDto>(
      `INSERT INTO camera (zone_id, name, rtsp_url, inference_fps, detection_confidence, status)
       VALUES ($1, $2, $3, COALESCE($4, 1), $5, COALESCE($6, 'active'))
       RETURNING *`,
      [
        zone_id ?? null,
        name,
        rtsp_url ?? null,
        inference_fps ?? null,
        detection_confidence ?? null,
        effectiveStatus,
      ]
    )

    await syncZoneActiveFromCameras(pool)
    res.status(201).json(enrichCameraRow(rows[0]))
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(404).json({ error: 'Zone not found' })
      return
    }
    res.status(500).json({ error: err.message })
  }
}

export const getCameras = async (req: Request, res: Response): Promise<void> => {
  try {
    await deactivateCamerasWithoutZone()
    await syncZoneActiveFromCameras(pool)
    const { zone_id, status } = req.query
    const conditions: string[] = []
    const params: string[] = []

    if (zone_id) {
      params.push(String(zone_id))
      conditions.push(`c.zone_id = $${params.length}`)
    }
    if (status) {
      params.push(String(status))
      conditions.push(`c.status = $${params.length}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const { rows } = await pool.query<CameraDto>(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       LEFT JOIN zone z ON z.id = c.zone_id
       ${where}
       ORDER BY c.created_at DESC`,
      params
    )

    res.json(rows.map(enrichCameraRow))
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getCamera = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query<CameraDto>(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       LEFT JOIN zone z ON z.id = c.zone_id
       WHERE c.id = $1`,
      [req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }

    res.json(enrichCameraRow(rows[0]))
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const updateCamera = async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id, name, rtsp_url, inference_fps, detection_confidence, status } = req.body
    const existing = await pool.query<CameraDto>(`SELECT * FROM camera WHERE id = $1`, [req.params.id])
    if (!existing.rows.length) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }
    const hasZoneIdField = Object.prototype.hasOwnProperty.call(req.body, 'zone_id')
    const hasDetectionConfidenceField = Object.prototype.hasOwnProperty.call(req.body, 'detection_confidence')
    const nextZoneId = hasZoneIdField ? (zone_id ?? null) : (existing.rows[0].zone_id ?? null)
    const nextDetectionConfidence = hasDetectionConfidenceField
      ? (detection_confidence ?? null)
      : existing.rows[0].detection_confidence ?? null
    const nextStatus = nextZoneId ? (status ?? existing.rows[0].status) : 'inactive'

    const { rows } = await pool.query<CameraDto>(
      `UPDATE camera
       SET zone_id    = $1,
           name       = COALESCE($2, name),
           rtsp_url   = COALESCE($3, rtsp_url),
           inference_fps = COALESCE($4, inference_fps),
           detection_confidence = $5,
           status     = $6
       WHERE id = $7
       RETURNING *`,
      [
        nextZoneId,
        name,
        rtsp_url,
        inference_fps,
        nextDetectionConfidence,
        nextStatus,
        req.params.id,
      ]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }

    await syncZoneActiveFromCameras(pool)
    res.json(enrichCameraRow(rows[0]))
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const deleteCamera = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM camera WHERE id = $1`,
      [req.params.id]
    )

    if (!rowCount) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }

    await syncZoneActiveFromCameras(pool)
    res.status(204).send()
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}
