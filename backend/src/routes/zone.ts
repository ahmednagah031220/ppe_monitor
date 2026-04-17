import { Router, Request, Response } from 'express'
import pool from '../config/db.js'
import { authenticate, authorize } from '../middleware/auth.js'

const router = Router()

/**
  * @swagger
  * /api/zones:
  *   post:
  *     summary: Create a new zone
  *     tags: [Zones]
  *     security:
  *       - cookieAuth: []
  *     requestBody:
  *       required: true
  *       content:
  *         application/json:
  *           schema:
  *             type: object
  *             required: [name]
  *             properties:
  *               name:
  *                 type: string
  *               location:
  *                 type: string
  *               description:
  *                 type: string
  *     responses:
  *       201:
  *         description: Zone created successfully
  *       400:
  *         description: Bad request
 */
router.post('/', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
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
})

/**
 * @swagger
 * /api/zones:
 *   get:
 *     summary: Get all zones
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: List of zones
 *       500:
 *         description: Server error
 */
router.get('/', authenticate, async (_req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM zone ORDER BY name ASC`
    )
    res.json(rows)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/zones/{id}:
 *   get:
 *     summary: Get zone by ID
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Zone ID
 *     responses:
 *       200:
 *         description: Zone information retrieved successfully
 *       404:
 *         description: Zone not found
 */
router.get('/:id', authenticate, async (req: Request, res: Response): Promise<void> => {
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
})

/**
 * @swagger
 * /api/zones/{id}:
 *   put:
 *     summary: Update zone information
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Zone ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               location:
 *                 type: string
 *               description:
 *                 type: string
 *               is_active:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Zone information updated successfully
 *       404:
 *         description: Zone not found
 */
router.put('/:id', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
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
})

/**
 * @swagger
 * /api/zones/{id}:
 *   delete:
 *     summary: Delete a zone
 *     tags: [Zones]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Zone ID
 *     responses:
 *       200:
 *         description: Zone deleted successfully
 *       404:
 *         description: Zone not found
 */
router.delete('/:id', authenticate, authorize('admin'), async (req: Request, res: Response): Promise<void> => {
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
})

export default router
