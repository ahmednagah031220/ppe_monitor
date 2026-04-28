import { Request, Response } from 'express'
import pool from '../config/db.js'
import type { CameraDto } from '../../../shared/dto.js'


export const createCamera = async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id, name, rtsp_url, inference_fps, status } = req.body

    if (!name) {
      res.status(400).json({ error: 'name is required' })
      return
    }

    const { rows } = await pool.query<CameraDto>(
      `INSERT INTO camera (zone_id, name, rtsp_url, inference_fps, status)
       VALUES ($1, $2, $3, COALESCE($4, 1), COALESCE($5, 'active'))
       RETURNING *`,
      [zone_id ?? null, name, rtsp_url ?? null, inference_fps ?? null, status ?? null]
    )

    res.status(201).json(rows[0])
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

    res.json(rows)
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

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const updateCamera = async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id, name, rtsp_url, inference_fps, status } = req.body

    const { rows } = await pool.query<CameraDto>(
      `UPDATE camera
       SET zone_id    = COALESCE($1, zone_id),
           name       = COALESCE($2, name),
           rtsp_url   = COALESCE($3, rtsp_url),
           inference_fps = COALESCE($4, inference_fps),
           status     = COALESCE($5, status)
       WHERE id = $6
       RETURNING *`,
      [zone_id, name, rtsp_url, inference_fps, status, req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }

    res.json(rows[0])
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

    res.status(204).send()
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}
