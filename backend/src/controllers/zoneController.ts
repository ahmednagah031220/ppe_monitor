import { Request, Response } from 'express'
import pool from '../config/db.js'

export const createZone = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, location, description } = req.body

    if (!name) {
      res.status(400).json({ error: 'Name is required' })
      return
    }

    const { rows } = await pool.query(
      `INSERT INTO zone (name, location, description)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, location ?? null, description ?? null]
    )

    res.status(201).json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getZones = async (_req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM zone ORDER BY name ASC`
    )
    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getZoneById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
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
    const { name, location, description, is_active } = req.body

    const { rows } = await pool.query(
      `UPDATE zone
       SET name        = COALESCE($1, name),
           location    = COALESCE($2, location),
           description = COALESCE($3, description),
           is_active   = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING *`,
      [name, location, description, is_active, req.params.id]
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

    res.json({ message: 'Zone deleted' })
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(409).json({ error: 'Zone has cameras attached, remove them first' })
      return
    }
    res.status(500).json({ error: err.message })
  }
}
