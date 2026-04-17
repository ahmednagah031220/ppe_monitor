import { Router, Request, Response } from 'express'
import pool from '../config/db.js'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { authenticate } from '../middleware/auth.js'

const router = Router()

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
}

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [full_name, email, password, role]
 *             properties:
 *               full_name:
 *                 type: string
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               role:
 *                 type: string
 *                 example: admin
 *     responses:
 *       201:
 *         description: User created successfully
 *       409:
 *         description: Email already exists
 */
router.post('/register', async (req: Request, res: Response): Promise<void> => {
  try {
    const { full_name, email, password, role } = req.body

    if (!full_name || !email || !password || !role) {
      res.status(400).json({ error: 'Missing required fields' })
      return
    }

    const { rows: existing } = await pool.query(
      `SELECT id FROM "user" WHERE email = $1`,
      [email]
    )

    if (existing.length) {
      res.status(409).json({ error: 'Email already in use' })
      return
    }

    const password_hash = await bcrypt.hash(password, 10)

    const { rows } = await pool.query(
      `INSERT INTO "user" (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, email, role, is_active, created_at`,
      [full_name, email, password_hash, role]
    )

    const user = rows[0]

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    )

    res.cookie('access_token', token, COOKIE_OPTIONS)
    res.status(201).json({ user })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Login to the system
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login successful
 *       401:
 *         description: Invalid credentials
 */
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      res.status(400).json({ error: 'Missing required fields' })
      return
    }

    const { rows } = await pool.query(
      `SELECT id, full_name, email, password_hash, role, is_active, created_at
       FROM "user" WHERE email = $1`,
      [email]
    )

    const user = rows[0]

    if (!user) {
      res.status(401).json({ error: 'Invalid credentials' })
      return
    }

    if (!user.is_active) {
      res.status(403).json({ error: 'Account is disabled' })
      return
    }

    const valid = await bcrypt.compare(password, user.password_hash)

    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials' })
      return
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    )

    res.cookie('access_token', token, COOKIE_OPTIONS)
    res.json({
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        is_active: user.is_active,
        created_at: user.created_at,
      },
    })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

/**
 * @swagger
 * /api/auth/logout:
 *   post:
 *     summary: Logout from the system
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Logout successful
 */
router.post('/logout', authenticate, (_req: Request, res: Response): void => {
  res.clearCookie('access_token', COOKIE_OPTIONS)
  res.json({ message: 'Logged out' })
})

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Get current user information
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: User information retrieved successfully
 *       404:
 *         description: User not found
 */
router.get('/me', authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query(
      `SELECT id, full_name, email, role, is_active, created_at
       FROM "user" WHERE id = $1`,
      [req.user!.id]
    )

    if (!rows.length) {
      res.status(404).json({ error: 'User not found' })
      return
    }

    res.json({ user: rows[0] })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

export default router
