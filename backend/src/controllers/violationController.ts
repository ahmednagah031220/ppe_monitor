import { Request, Response } from 'express'
import pool from '../config/db.js'
import { dispatchViolationWebhooks } from '../services/webhookDispatcher.js'
import { broadcastViolationCreated, broadcastViolationUpdated } from '../realtime/ws.js'
import type { ViolationDto } from '../../../shared/dto.js'

export const createViolation = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      camera_id,
      zone_id,
      missing_ppe,
      snapshot_url,
      confidence,
      detected_at,
      event_id,
    } = req.body

    if (!missing_ppe || !Array.isArray(missing_ppe) || missing_ppe.length === 0) {
      res.status(400).json({ error: 'missing_ppe must be a non-empty array' })
      return
    }
    if (typeof snapshot_url !== 'string' || snapshot_url.trim().length === 0) {
      res.status(400).json({ error: 'snapshot_url is required' })
      return
    }

    const eventIdValue = typeof event_id === 'string' && event_id.trim().length > 0 ? event_id : null

    // Idempotent on (event_id) — if a duplicate POST sneaks past the ingestion
    // dedupe cache, the partial unique index turns it into a no-op and we
    // return the original row. snapshot_url stays NOT NULL across the upsert.
    const { rows } = await pool.query<ViolationDto>(
      `INSERT INTO violation (camera_id, zone_id, missing_ppe, snapshot_url, confidence, detected_at, event_id)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, NOW()), $7)
       ON CONFLICT (event_id) WHERE event_id IS NOT NULL
       DO UPDATE SET
         snapshot_url = COALESCE(EXCLUDED.snapshot_url, violation.snapshot_url)
       RETURNING *`,
      [
        camera_id ?? null,
        zone_id ?? null,
        missing_ppe,
        snapshot_url,
        confidence ?? null,
        detected_at ?? null,
        eventIdValue,
      ],
    )

    void dispatchViolationWebhooks({
      violation_id: rows[0].id,
      camera: rows[0].camera_id ?? null,
      zone: rows[0].zone_id ?? null,
      missing_ppe: rows[0].missing_ppe,
      snapshot_url: rows[0].snapshot_url ?? null,
      detected_at: rows[0].detected_at,
    }).catch((error: unknown) => {
      console.error('Webhook dispatch failed:', error)
    })

    const { rows: viewRows } = await pool.query<ViolationDto>(
      `SELECT v.*, c.name AS camera_name, z.name AS zone_name
       FROM violation v
       LEFT JOIN camera c ON c.id = v.camera_id
       LEFT JOIN zone z ON z.id = v.zone_id
       WHERE v.id = $1`,
      [rows[0].id],
    )
    broadcastViolationCreated(viewRows[0] ?? rows[0])

    res.status(201).json(rows[0])
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(404).json({ error: 'Camera not found' })
      return
    }
    res.status(500).json({ error: err.message })
  }
}

export const updateViolationMedia = async (req: Request, res: Response): Promise<void> => {
  try {
    const eventIdParam = req.params.event_id
    const eventId = typeof eventIdParam === 'string' ? eventIdParam : ''
    if (eventId.trim().length === 0) {
      res.status(400).json({ error: 'event_id is required' })
      return
    }

    const { video_url, thumbnail_url, snapshot_url } = req.body ?? {}
    if (
      typeof video_url === 'undefined' &&
      typeof thumbnail_url === 'undefined' &&
      typeof snapshot_url === 'undefined'
    ) {
      res.status(400).json({ error: 'no media fields supplied' })
      return
    }

    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
         SET video_url     = COALESCE($1, video_url),
             thumbnail_url = COALESCE($2, thumbnail_url),
             snapshot_url  = COALESCE($3, snapshot_url)
       WHERE event_id = $4
       RETURNING *`,
      [video_url ?? null, thumbnail_url ?? null, snapshot_url ?? null, eventId],
    )

    if (!rows.length) {
      res.status(404).json({ error: 'No violation matches this event_id' })
      return
    }

    const { rows: viewRows } = await pool.query<ViolationDto>(
      `SELECT v.*, c.name AS camera_name, z.name AS zone_name
       FROM violation v
       LEFT JOIN camera c ON c.id = v.camera_id
       LEFT JOIN zone z ON z.id = v.zone_id
       WHERE v.id = $1`,
      [rows[0].id],
    )
    const broadcastRow = viewRows[0] ?? rows[0]
    broadcastViolationUpdated(broadcastRow)

    res.json(broadcastRow)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

/**
 * Aggregated stats for dashboard / analytics: last N calendar days (1–90), server date boundaries.
 */
export const getViolationAnalytics = async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = Number(req.query.days ?? 7)
    const days = Math.min(90, Math.max(1, Number.isFinite(raw) ? raw : 7))

    const { rows: seriesRows } = await pool.query<{
      d: string
      day_label: string
      count: number
    }>(
      `WITH bounds AS (
         SELECT (CURRENT_DATE - ($1::int - 1))::date AS start_d, CURRENT_DATE::date AS end_d
       ),
       day_series AS (
         SELECT generate_series((SELECT start_d FROM bounds), (SELECT end_d FROM bounds), INTERVAL '1 day')::date AS d
       ),
       daily AS (
         SELECT detected_at::date AS d, COUNT(*)::int AS cnt
         FROM violation
         WHERE (detected_at::date) >= (SELECT start_d FROM bounds)
          AND (detected_at::date) <= (SELECT end_d FROM bounds)
         GROUP BY 1
       )
       SELECT day_series.d::text AS d,
              TRIM(TO_CHAR(day_series.d, 'Dy')) AS day_label,
              COALESCE(daily.cnt, 0)::int AS count
       FROM day_series
       LEFT JOIN daily ON daily.d = day_series.d
       ORDER BY day_series.d`,
      [days]
    )

    const { rows: ppeRows } = await pool.query<{ ppe: string; cnt: string }>(
      `SELECT ppe, COUNT(*)::int AS cnt
       FROM violation v, LATERAL unnest(v.missing_ppe) AS ppe
       WHERE (v.detected_at::date) >= (CURRENT_DATE - ($1::int - 1))
         AND (v.detected_at::date) <= CURRENT_DATE
       GROUP BY ppe
       ORDER BY cnt DESC`,
      [days]
    )

    const { rows: sumRows } = await pool.query<{
      total: string
      resolved: string
      unresolved: string
    }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE resolved_at IS NOT NULL)::int AS resolved,
         COUNT(*) FILTER (WHERE resolved_at IS NULL)::int AS unresolved
       FROM violation
       WHERE (detected_at::date) >= (CURRENT_DATE - ($1::int - 1))
         AND (detected_at::date) <= CURRENT_DATE`,
      [days]
    )

    const sum = sumRows[0] ?? { total: '0', resolved: '0', unresolved: '0' }
    const total = Number(sum.total)
    const resolved = Number(sum.resolved)
    const complianceRate = total === 0 ? 100 : Math.max(0, Math.min(100, Number(((resolved / total) * 100).toFixed(1))))

    res.json({
      days,
      by_day: seriesRows.map((row) => ({
        date: row.d,
        day: row.day_label,
        violations: row.count,
      })),
      by_ppe: ppeRows.map((row) => ({ type: row.ppe, count: Number(row.cnt) })),
      summary: {
        total,
        resolved,
        unresolved: Number(sum.unresolved),
        compliance_rate: complianceRate,
      },
    })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getViolations = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      camera_id,
      zone_id,
      missing_ppe,
      q,
      resolved,
      snapshot_locked,
      from,
      to,
      page = 1,
      limit = 20,
    } = req.query

    const conditions: string[] = []
    const params: any[] = []

    if (camera_id) {
      params.push(camera_id)
      conditions.push(`v.camera_id = $${params.length}`)
    }
    if (zone_id) {
      params.push(zone_id)
      conditions.push(`v.zone_id = $${params.length}`)
    }
    const allowedPpe = new Set(['helmet', 'vest', 'gloves', 'boots', 'goggles'])
    const missingPpeList = (Array.isArray(missing_ppe) ? missing_ppe : missing_ppe ? [missing_ppe] : [])
      .map((v) => String(v).trim().toLowerCase())
      .filter((v) => allowedPpe.has(v))
    if (missingPpeList.length > 0) {
      params.push(missingPpeList)
      conditions.push(`v.missing_ppe && $${params.length}::text[]`)
    }
    if (q) {
      const raw = String(q).trim()
      const like = `%${raw.toLowerCase()}%`
      const compactId = raw.replace(/-/g, '').toLowerCase()
      params.push(like)
      const likeIdx = params.length
      if (compactId.length >= 4 && /^[0-9a-f]+$/i.test(compactId)) {
        params.push(`%${compactId}%`)
        const compactIdx = params.length
        conditions.push(`(
          LOWER(v.id::text) LIKE $${likeIdx}
          OR LOWER(REPLACE(v.id::text, '-', '')) LIKE $${compactIdx}
          OR LOWER(COALESCE(c.name, '')) LIKE $${likeIdx}
          OR LOWER(COALESCE(z.name, '')) LIKE $${likeIdx}
          OR EXISTS (
            SELECT 1 FROM unnest(v.missing_ppe) ppe
            WHERE LOWER(ppe) LIKE $${likeIdx}
          )
        )`)
      } else {
        conditions.push(`(
          LOWER(v.id::text) LIKE $${likeIdx}
          OR LOWER(COALESCE(c.name, '')) LIKE $${likeIdx}
          OR LOWER(COALESCE(z.name, '')) LIKE $${likeIdx}
          OR EXISTS (
            SELECT 1 FROM unnest(v.missing_ppe) ppe
            WHERE LOWER(ppe) LIKE $${likeIdx}
          )
        )`)
      }
    }
    if (typeof resolved !== 'undefined') {
      if (String(resolved) === 'true') {
        conditions.push('v.resolved_at IS NOT NULL')
      } else if (String(resolved) === 'false') {
        conditions.push('v.resolved_at IS NULL')
      }
    }
    if (typeof snapshot_locked !== 'undefined') {
      if (String(snapshot_locked) === 'true') {
        conditions.push('v.snapshot_locked = true')
      } else if (String(snapshot_locked) === 'false') {
        conditions.push('v.snapshot_locked = false')
      }
    }
    if (from) {
      params.push(from)
      conditions.push(`v.detected_at >= $${params.length}`)
    }
    if (to) {
      params.push(to)
      conditions.push(`v.detected_at <= $${params.length}`)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const limitValue = Math.max(1, Number(limit) || 20)
    const pageValue = Math.max(1, Number(page) || 1)
    const offsetValue = (pageValue - 1) * limitValue

    const { rows } = await pool.query<ViolationDto>(
      `SELECT
         v.*,
         c.name        AS camera_name,
         z.name        AS zone_name
       FROM violation v
       LEFT JOIN camera c ON c.id = v.camera_id
       LEFT JOIN zone   z ON z.id = v.zone_id
       ${where}
       ORDER BY v.detected_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limitValue, offsetValue]
    )

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM violation v
       LEFT JOIN camera c ON c.id = v.camera_id
       LEFT JOIN zone z ON z.id = v.zone_id
       ${where}`,
      params
    )

    res.json({ data: rows, total: countRows[0]?.total ?? 0, page: pageValue, limit: limitValue })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getViolationById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query<ViolationDto>(
      `SELECT
         v.*,
         c.name        AS camera_name,
         z.name        AS zone_name
       FROM violation v
       LEFT JOIN camera c ON c.id = v.camera_id
       LEFT JOIN zone   z ON z.id = v.zone_id
       WHERE v.id = $1`,
      [req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const updateViolation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body

    if (!['confirmed', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'status must be confirmed or dismissed' })
      return
    }

    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
       SET resolved_at = NOW(),
           resolved_by = $1
       WHERE id = $2
       RETURNING *`,
      [req.user!.id, req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const setViolationSnapshotLock = async (req: Request, res: Response): Promise<void> => {
  try {
    const { snapshot_locked } = req.body
    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
       SET snapshot_locked = $1
       WHERE id = $2
       RETURNING *`,
      [snapshot_locked, req.params.id],
    )
    if (!rows.length) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }
    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const bulkReviewViolations = async (req: Request, res: Response): Promise<void> => {
  try {
    const { ids, status } = req.body

    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: 'ids must be a non-empty array' })
      return
    }
    if (!['confirmed', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'status must be confirmed or dismissed' })
      return
    }

    const isConfirmed = status === 'confirmed'
    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
       SET resolved_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
           resolved_by = CASE WHEN $1 THEN $2 ELSE NULL END
       WHERE id = ANY($3::uuid[])
       RETURNING *`,
      [isConfirmed, req.user!.id, ids]
    )

    res.json({ data: rows, updated: rows.length })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const deleteViolation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM violation WHERE id = $1`,
      [req.params.id]
    )

    if (!rowCount) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.status(204).send()
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}
