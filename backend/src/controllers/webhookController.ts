import { Request, Response } from 'express'
import pool from '../config/db.js'
import type { WebhookDto } from '../../../shared/dto.js'

export const getWebhooks = async (_req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query<WebhookDto>(
      `SELECT id, name, url, is_active, created_at
       FROM alert_webhook
       ORDER BY created_at DESC`,
    )
    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const createWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, url, secret, is_active } = req.body
    if (!name || !url) {
      res.status(400).json({ error: 'name and url are required' })
      return
    }
    const { rows } = await pool.query<WebhookDto>(
      `INSERT INTO alert_webhook (name, url, secret, is_active)
       VALUES ($1, $2, $3, COALESCE($4, true))
       RETURNING id, name, url, is_active, created_at`,
      [name, url, secret ?? null, is_active ?? null],
    )
    res.status(201).json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const updateWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, url, secret, is_active } = req.body
    const { rows } = await pool.query<WebhookDto>(
      `UPDATE alert_webhook
       SET name = COALESCE($1, name),
           url = COALESCE($2, url),
           secret = COALESCE($3, secret),
           is_active = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING id, name, url, is_active, created_at`,
      [name, url, secret, is_active, req.params.id],
    )
    if (!rows.length) {
      res.status(404).json({ error: 'Webhook not found' })
      return
    }
    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const deleteWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(`DELETE FROM alert_webhook WHERE id = $1`, [req.params.id])
    if (!rowCount) {
      res.status(404).json({ error: 'Webhook not found' })
      return
    }
    res.status(204).send()
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}
