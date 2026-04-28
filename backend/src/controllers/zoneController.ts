import { Request, Response } from 'express'
import pool from '../config/db.js'
import type { ZoneDto } from '../../../shared/dto.js'

export const createZone = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, description, required_ppe, is_active } = req.body

    if (!name) {
      res.status(400).json({ error: 'Name is required' })
      return
    }

    const { rows } = await pool.query<ZoneDto>(
      `INSERT INTO zone (name, description, required_ppe, is_active)
       VALUES ($1, $2, COALESCE($3, '{}'::text[]), COALESCE($4, true))
       RETURNING *`,
      [name, description ?? null, required_ppe ?? null, is_active ?? null]
    )

    res.status(201).json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getZones = async (req: Request, res: Response): Promise<void> => {
  try {
    const { is_active } = req.query
    const params: boolean[] = []
    const where = typeof is_active !== 'undefined' ? 'WHERE is_active = $1' : ''
    if (typeof is_active !== 'undefined') {
      params.push(String(is_active) === 'true')
    }

    const { rows } = await pool.query<ZoneDto>(
      `SELECT * FROM zone ${where} ORDER BY name ASC`,
      params
    )
    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getZoneById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query<ZoneDto>(
      `SELECT * FROM zone WHERE id = $1`,
      [req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Zone not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const updateZone = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, description, required_ppe, is_active } = req.body

    const { rows } = await pool.query<ZoneDto>(
      `UPDATE zone
       SET name        = COALESCE($1, name),
           description = COALESCE($2, description),
           required_ppe = COALESCE($3, required_ppe),
           is_active   = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING *`,
      [name, description, required_ppe, is_active, req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Zone not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const deleteZone = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM zone WHERE id = $1`,
      [req.params.id]
    )

    if (!rowCount) {
      res.status(404).json({ error: 'Zone not found' })
      return
    }

    res.status(204).send()
  } catch (err: any) {    
    res.status(500).json({ error: err.message })
  }
}
