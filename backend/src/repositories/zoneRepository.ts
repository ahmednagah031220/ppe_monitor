import type { Pool, PoolClient } from 'pg'

import type { ZoneDto } from '../../../shared/dto/zone.dto.js'

export type ZoneListFilters = {
  isActive?: boolean
}

export type ZoneCreateInput = {
  name: string
  description?: string | null
  required_ppe?: string[] | null
  is_active?: boolean | null
  dedupe_group_key: string
}

export type ZoneUpdateInput = {
  name?: string
  description?: string | null
  required_ppe?: string[] | null
  is_active?: boolean | null
  dedupe_group_key?: string | null
}

export interface IZoneRepository {
  list(db: Pool | PoolClient, filters?: ZoneListFilters): Promise<ZoneDto[]>
  findById(db: Pool | PoolClient, id: string): Promise<ZoneDto | null>
  create(db: Pool | PoolClient, input: ZoneCreateInput): Promise<ZoneDto>
  update(db: Pool | PoolClient, id: string, input: ZoneUpdateInput): Promise<ZoneDto | null>
  delete(db: Pool | PoolClient, id: string): Promise<boolean>
}

export class ZoneRepository implements IZoneRepository {
  async list(db: Pool | PoolClient, filters: ZoneListFilters = {}): Promise<ZoneDto[]> {
    const params: boolean[] = []
    const where =
      typeof filters.isActive === 'boolean' ? 'WHERE is_active = $1' : ''
    if (typeof filters.isActive === 'boolean') {
      params.push(filters.isActive)
    }

    const { rows } = await db.query<ZoneDto>(
      `SELECT * FROM zone ${where} ORDER BY name ASC`,
      params,
    )
    return rows
  }

  async findById(db: Pool | PoolClient, id: string): Promise<ZoneDto | null> {
    const { rows } = await db.query<ZoneDto>(`SELECT * FROM zone WHERE id = $1`, [id])
    return rows[0] ?? null
  }

  async create(db: Pool | PoolClient, input: ZoneCreateInput): Promise<ZoneDto> {
    const { rows } = await db.query<ZoneDto>(
      `INSERT INTO zone (name, description, required_ppe, is_active, dedupe_group_key)
       VALUES ($1, $2, COALESCE($3, '{}'::text[]), COALESCE($4, true), $5)
       RETURNING *`,
      [
        input.name,
        input.description ?? null,
        input.required_ppe ?? null,
        input.is_active ?? null,
        input.dedupe_group_key,
      ],
    )
    return rows[0]
  }

  async update(
    db: Pool | PoolClient,
    id: string,
    input: ZoneUpdateInput,
  ): Promise<ZoneDto | null> {
    const { rows } = await db.query<ZoneDto>(
      `UPDATE zone
       SET name        = COALESCE($1, name),
           description = COALESCE($2, description),
           required_ppe = COALESCE($3, required_ppe),
           is_active   = COALESCE($4, is_active),
           dedupe_group_key = COALESCE($6, dedupe_group_key)
       WHERE id = $5
       RETURNING *`,
      [
        input.name,
        input.description,
        input.required_ppe,
        input.is_active,
        id,
        input.dedupe_group_key ?? null,
      ],
    )
    return rows[0] ?? null
  }

  async delete(db: Pool | PoolClient, id: string): Promise<boolean> {
    const { rowCount } = await db.query(`DELETE FROM zone WHERE id = $1`, [id])
    return (rowCount ?? 0) > 0
  }
}

export const zoneRepository = new ZoneRepository()
