import { Router, Request, Response } from 'express'
import pool from '../config/db.js'
import { authenticate, authorize } from '../middleware/auth.js'

const router = Router()

/**
 * @swagger
 * /api/violations:
 *   post:
 *     summary: Create a new violation
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [camera_id, violation_type]
 *             properties:
 *               camera_id:
 *                 type: string
 *               violation_type:
 *                 type: string
 *               snapshot_url:
 *                 type: string
 *               severity:
 *                 type: string
 *               occurred_at:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Violation created successfully
 *       400:
 *         description: Bad request
 */
router.post('/', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { camera_id, violation_type, snapshot_url, severity, occurred_at } = req.body

    if (!camera_id || !violation_type) {
      res.status(400).json({ error: 'camera_id and violation_type are required' })
      return
    }

    const dedupWindowSeconds = Number(process.env.DEDUP_WINDOW_SECONDS) || 30

    const { rows: duplicates } = await pool.query(
      `SELECT v.id
       FROM violation v
       JOIN camera c ON c.id = v.camera_id
       WHERE c.zone_id = (
           SELECT zone_id FROM camera WHERE id = $1
       )
       AND v.violation_type = $2
       AND v.camera_id     != $1
       AND v.occurred_at    > NOW() - ($3 * INTERVAL '1 second')
       LIMIT 1`,
      [camera_id, violation_type, dedupWindowSeconds]
    )

    if (duplicates.length) {
      res.status(409).json({
        error: 'Duplicate violation detected from another camera in the same zone',
        duplicate_id: duplicates[0].id,
      })
      return
    }

    const { rows } = await pool.query(
      `INSERT INTO violation (camera_id, violation_type, snapshot_url, severity, occurred_at)
       VALUES ($1, $2, $3, COALESCE($4, 'medium'), COALESCE($5, NOW()))
       RETURNING *`,
      [camera_id, violation_type, snapshot_url ?? null, severity ?? null, occurred_at ?? null]
    )

    res.status(201).json(rows[0])
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(404).json({ error: 'Camera not found' })
      return
    }
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/violations:
 *   get:
 *     summary: Get all violations with optional filters
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: camera_id
 *         schema:
 *           type: string
 *         description: Filter by camera ID
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *         description: Filter by violation status (pending, confirmed, dismissed)
 *       - in: query
 *         name: severity
 *         schema:
 *           type: string
 *         description: Filter by severity (low, medium, high)
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *         description: Number of records to return
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *         description: Number of records to skip
 *     responses:
 *       200:
 *         description: List of violations
 *       500:
 *         description: Server error
 */
router.get('/', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { camera_id, status, severity, limit = 50, offset = 0 } = req.query

    const conditions: string[] = []
    const params: any[] = []

    if (camera_id) {
      params.push(camera_id)
      conditions.push(`v.camera_id = $${params.length}`)
    }
    if (status) {
      params.push(status)
      conditions.push(`v.status = $${params.length}`)
    }
    if (severity) {
      params.push(severity)
      conditions.push(`v.severity = $${params.length}`)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    params.push(Number(limit), Number(offset))

    const { rows } = await pool.query(
      `SELECT
         v.*,
         c.name        AS camera_name,
         z.name        AS zone_name,
         u.full_name   AS reviewed_by_name
       FROM violation v
       JOIN camera c ON c.id = v.camera_id
       JOIN zone   z ON z.id = c.zone_id
       LEFT JOIN "user" u ON u.id = v.reviewed_by
       ${where}
       ORDER BY v.occurred_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    )

    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/violations/{id}:
 *   get:
 *     summary: Get violation by ID
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Violation ID
 *     responses:
 *       200:
 *         description: Violation information retrieved successfully
 *       404:
 *         description: Violation not found
 *       500:
 *         description: Server error 
 */
router.get('/:id', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT
         v.*,
         c.name        AS camera_name,
         z.name        AS zone_name,
         u.full_name   AS reviewed_by_name
       FROM violation v
       JOIN camera c ON c.id = v.camera_id
       JOIN zone   z ON z.id = c.zone_id
       LEFT JOIN "user" u ON u.id = v.reviewed_by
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
})

/**
 * @swagger
 * /api/violations:
 *  patch:
 *     summary: Review a violation (confirm or dismiss)
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Violation ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [confirmed, dismissed]
 *     responses:
 *       200:
 *         description: Violation reviewed successfully
 *       400:
 *         description: Bad request
 *       404:
 *         description: Violation not found
 */
router.patch('/:id/review', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body

    if (!['confirmed', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'status must be confirmed or dismissed' })
      return
    }

    const { rows } = await pool.query(
      `UPDATE violation
       SET status      = $1,
           reviewed_by = $2,
           reviewed_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status, req.user!.id, req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/violations/{id}:
 *   delete:
 *     summary: Delete a violation
 *     tags: [Violations]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Violation ID
 *     responses:
 *       200:
 *         description: Violation deleted successfully
 *       404:
 *         description: Violation not found
 */
router.delete('/:id', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM violation WHERE id = $1`,
      [req.params.id]
    )

    if (!rowCount) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.json({ message: 'Violation deleted' })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

export default router
