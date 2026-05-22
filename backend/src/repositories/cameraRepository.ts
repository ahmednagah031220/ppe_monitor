import type { Pool, PoolClient } from 'pg'

import type { CameraDto } from '../../../shared/dto/camera.dto.js'

export type CameraListFilters = {
  zoneId?: string
  status?: string
}

export type CameraCreateInput = {
  zone_id: string | null
  name: string
  rtsp_url?: string | null
  inference_fps?: number | null
  detection_confidence?: number | null
  status: string
}

export type CameraUpdateInput = {
  zone_id: string | null
  name?: string
  rtsp_url?: string | null
  inference_fps?: number | null
  detection_confidence: number | null
  status: string
}

export interface ICameraRepository {
  deactivateWithoutZone(db: Pool | PoolClient): Promise<void>
  list(db: Pool | PoolClient, filters?: CameraListFilters): Promise<CameraDto[]>
  findViewById(db: Pool | PoolClient, id: string): Promise<CameraDto | null>
  findById(db: Pool | PoolClient, id: string): Promise<CameraDto | null>
  create(db: Pool | PoolClient, input: CameraCreateInput): Promise<CameraDto>
  update(db: Pool | PoolClient, id: string, input: CameraUpdateInput): Promise<CameraDto | null>
  delete(db: Pool | PoolClient, id: string): Promise<boolean>
}

export class CameraRepository implements ICameraRepository {
  async deactivateWithoutZone(db: Pool | PoolClient): Promise<void> {
    await db.query(
      `UPDATE camera
       SET status = 'inactive'
       WHERE zone_id IS NULL
         AND status <> 'inactive'`,
    )
  }

  async list(db: Pool | PoolClient, filters: CameraListFilters = {}): Promise<CameraDto[]> {
    const conditions: string[] = []
    const params: string[] = []

    if (filters.zoneId) {
      params.push(filters.zoneId)
      conditions.push(`c.zone_id = $${params.length}`)
    }
    if (filters.status) {
      params.push(filters.status)
      conditions.push(`c.status = $${params.length}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const { rows } = await db.query<CameraDto>(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       LEFT JOIN zone z ON z.id = c.zone_id
       ${where}
       ORDER BY c.created_at DESC`,
      params,
    )
    return rows
  }

  async findViewById(db: Pool | PoolClient, id: string): Promise<CameraDto | null> {
    const { rows } = await db.query<CameraDto>(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       LEFT JOIN zone z ON z.id = c.zone_id
       WHERE c.id = $1`,
      [id],
    )
    return rows[0] ?? null
  }

  async findById(db: Pool | PoolClient, id: string): Promise<CameraDto | null> {
    const { rows } = await db.query<CameraDto>(`SELECT * FROM camera WHERE id = $1`, [id])
    return rows[0] ?? null
  }

  async create(db: Pool | PoolClient, input: CameraCreateInput): Promise<CameraDto> {
    const { rows } = await db.query<CameraDto>(
      `INSERT INTO camera (zone_id, name, rtsp_url, inference_fps, detection_confidence, status)
       VALUES ($1, $2, $3, COALESCE($4, 1), $5, COALESCE($6, 'active'))
       RETURNING *`,
      [
        input.zone_id,
        input.name,
        input.rtsp_url ?? null,
        input.inference_fps ?? null,
        input.detection_confidence ?? null,
        input.status,
      ],
    )
    return rows[0]
  }

  async update(
    db: Pool | PoolClient,
    id: string,
    input: CameraUpdateInput,
  ): Promise<CameraDto | null> {
    const { rows } = await db.query<CameraDto>(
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
        input.zone_id,
        input.name,
        input.rtsp_url,
        input.inference_fps,
        input.detection_confidence,
        input.status,
        id,
      ],
    )
    return rows[0] ?? null
  }

  async delete(db: Pool | PoolClient, id: string): Promise<boolean> {
    const { rowCount } = await db.query(`DELETE FROM camera WHERE id = $1`, [id])
    return (rowCount ?? 0) > 0
  }
}

export const cameraRepository = new CameraRepository()
