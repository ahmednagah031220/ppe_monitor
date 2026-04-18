import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt'
import pool from '../config/db.js';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
}

export const login = async (req: Request, res: Response): Promise<void> => {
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
}

export const logout = (_req: Request, res: Response): void => {
  res.clearCookie('access_token', COOKIE_OPTIONS)
  res.json({ message: 'Logged out' })
}

export const me = async (req: Request, res: Response): Promise<void> => {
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
}
