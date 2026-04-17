import { Router, Request, Response } from 'express'
import pool from '../config/db.js'
import { authenticate, authorize } from '../middleware/auth.js'

const router = Router()

/**
 * @swagger
 * /api/cameras:
 *   post:
 *     summary: Create a new camera
 *     tags: [Cameras]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [zone_id, name]
 *             properties:
 *               zone_id:
 *                 type: string
 *               name:
 *                 type: string
 *               ip_address:
 *                 type: string
 *               status:
 *                 type: string
 *     responses:
 *       201:
 *         description: Camera created successfully
 *       400:
 *         description: Bad request
 */
router.post('/', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id, name, ip_address, status } = req.body

    if (!zone_id || !name) {
      res.status(400).json({ error: 'zone_id and name are required' })
      return
    }

    const { rows } = await pool.query(
      `INSERT INTO camera (zone_id, name, ip_address, status)
       VALUES ($1, $2, $3, COALESCE($4, 'active'))
       RETURNING *`,
      [zone_id, name, ip_address ?? null, status ?? null]
    )

    res.status(201).json(rows[0])
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(404).json({ error: 'Zone not found' })
      return
    }
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/cameras:
 *   get:
 *     summary: Get all cameras
 *     tags: [Cameras]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: zone_id
 *         schema:
 *           type: string
 *         description: Zone ID
 *     responses:
 *       200:
 *         description: List of cameras
 *       500:
 *         description: Server error
 */
router.get('/', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id } = req.query

    const { rows } = await pool.query(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       JOIN zone z ON z.id = c.zone_id
       ${zone_id ? 'WHERE c.zone_id = $1' : ''}
       ORDER BY c.installed_at DESC`,
      zone_id ? [zone_id] : []
    )

    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/cameras/{id}:
 *   get:
 *     summary: Get camera by ID
 *     tags: [Cameras]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Camera ID
 *     responses:
 *       200:
 *         description: Camera information retrieved successfully
 *       404:
 *         description: Camera not found
 */
router.get('/:id', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT c.*, z.name AS zone_name
       FROM camera c
       JOIN zone z ON z.id = c.zone_id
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
})

/**
 * @swagger
 * /api/cameras/{id}:
 *   put:
 *     summary: Update camera information
 *     tags: [Cameras]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Camera ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               zone_id:
 *                 type: string
 *               name:
 *                 type: string
 *               ip_address:
 *                 type: string
 *               status:
 *                 type: string
 *     responses:
 *       200:
 *         description: Camera information updated successfully
 *       404:
 *         description: Camera not found
 */
router.put('/:id', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
  try {
    const { zone_id, name, ip_address, status } = req.body

    const { rows } = await pool.query(
      `UPDATE camera
       SET zone_id    = COALESCE($1, zone_id),
           name       = COALESCE($2, name),
           ip_address = COALESCE($3, ip_address),
           status     = COALESCE($4, status)
       WHERE id = $5
       RETURNING *`,
      [zone_id, name, ip_address, status, req.params.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/cameras/{id}:
 *   delete:
 *     summary: Delete a camera
 *     tags: [Cameras]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Camera ID
 *     responses:
 *       200:
 *         description: Camera deleted successfully
 *       404:
 *         description: Camera not found
 */
router.delete('/:id', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM camera WHERE id = $1`,
      [req.params.id]
    )

    if (!rowCount) {
      res.status(404).json({ error: 'Camera not found' })
      return
    }

    res.json({ message: 'Camera deleted' })
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(409).json({ error: 'Camera has violations attached, remove them first' })
      return
    }
    res.status(500).json({ error: err.message })
  }
})

export default router
