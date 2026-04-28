import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt'
import pool from '../config/db.js';
import { OAuth2Client } from 'google-auth-library';
import { sendEmail } from '../services/emailService.js';
import { createOpaqueToken, hashToken } from '../services/tokenService.js';
import type { ManagedUserDto } from '../../../shared/dto.js';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
}

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const issueAuthToken = (payload: { id: string; email: string; role: string }): string =>
  jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: requireEnv('AUTH_JWT_EXPIRES_IN') as jwt.SignOptions['expiresIn'] })

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`${name} is required`)
  }
  return value
}

function requirePositiveNumberEnv(name: string): number {
  const rawValue = requireEnv(name)
  const parsed = Number(rawValue)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`)
  }
  return parsed
}

function requireAppBaseUrl(): string {
  return requireEnv('APP_BASE_URL')
}

function trimEmail(value: unknown): string {
  return String(value ?? '').trim()
}

function hasActiveEmailInvite(row: {
  email_verification_token_hash: string | null
  email_verification_expires_at: Date | string | null
}): boolean {
  if (!row.email_verification_token_hash || !row.email_verification_expires_at) {
    return false
  }
  return new Date(row.email_verification_expires_at) > new Date()
}

type AuthUserRow = ManagedUserDto & {
  password_hash: string
  email_verification_token_hash: string | null
  email_verification_expires_at: Date | string | null
}

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const email = trimEmail(req.body.email)
    const password = String(req.body.password ?? '')

    if (!email || !password) {
      res.status(400).json({ error: 'Missing required fields' })
      return
    }

    const { rows } = await pool.query<AuthUserRow>(
      `SELECT id, full_name, email, password_hash, role, is_active, force_password_change, email_verified, created_at,
              email_verification_token_hash, email_verification_expires_at
       FROM "user" WHERE LOWER(email) = LOWER($1)`,
      [email],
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
    if (!user.email_verified && hasActiveEmailInvite(user)) {
      res.status(403).json({
        error:
          'Finish account setup using the link in your invite email first (password sign-in is disabled until then). You can use “Resend setup email” on the login page if the link expired.',
      })
      return
    }
    if (!user.email_verified && user.email_verification_token_hash && !hasActiveEmailInvite(user)) {
      res.status(403).json({
        error:
          'Your invite link has expired. Use “Resend setup email” on the login page with this email address.',
      })
      return
    }

    const valid = await bcrypt.compare(password, user.password_hash)

    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials' })
      return
    }

    if (!user.email_verified) {
      await pool.query(
        `UPDATE "user" SET email_verified = true WHERE id = $1 AND email_verified = false`,
        [user.id],
      )
      user.email_verified = true
    }

    const token = issueAuthToken({ id: user.id, email: user.email, role: user.role })

    res.cookie('access_token', token, COOKIE_OPTIONS)
    res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        is_active: user.is_active,
        force_password_change: user.force_password_change,
        email_verified: user.email_verified,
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
    const { rows } = await pool.query<ManagedUserDto>(
      `SELECT id, full_name, email, role, is_active, force_password_change, email_verified, created_at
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

export const changePassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { new_password } = req.body
    if (!new_password || String(new_password).length < 8) {
      res.status(400).json({ error: 'new_password must be at least 8 characters' })
      return
    }

    const password_hash = await bcrypt.hash(new_password, 10)
    const { rows } = await pool.query<ManagedUserDto>(
      `UPDATE "user"
       SET password_hash = $1, force_password_change = false
       WHERE id = $2
       RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at`,
      [password_hash, req.user!.id],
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

/** One-step invite: verify email + set first password (token from admin invite email). */
export const setupAccount = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token, new_password } = req.body
    const tokenTrimmed = String(token ?? '').trim()
    if (!tokenTrimmed || !new_password || String(new_password).length < 8) {
      res.status(400).json({ error: 'token and new_password (>=8 chars) are required' })
      return
    }
    const tokenHash = hashToken(tokenTrimmed)
    const password_hash = await bcrypt.hash(String(new_password), 10)
    const { rows } = await pool.query<ManagedUserDto>(
      `UPDATE "user"
       SET password_hash = $1,
           email_verified = true,
           email_verification_token_hash = NULL,
           email_verification_expires_at = NULL,
           force_password_change = false
       WHERE email_verification_token_hash = $2
         AND email_verification_expires_at > NOW()
       RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at`,
      [password_hash, tokenHash],
    )
    if (!rows.length) {
      res.status(400).json({ error: 'Invalid or expired invite link' })
      return
    }
    res.json({ message: 'Account activated', user: rows[0] })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

/** Legacy: verify only (no password). Prefer setup-account from invite emails. */
export const verifyEmail = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token } = req.body
    const tokenTrimmed = String(token ?? '').trim()
    if (!tokenTrimmed) {
      res.status(400).json({ error: 'token is required' })
      return
    }
    const tokenHash = hashToken(tokenTrimmed)
    const { rows } = await pool.query(
      `UPDATE "user"
       SET email_verified = true,
           email_verification_token_hash = NULL,
           email_verification_expires_at = NULL
       WHERE email_verification_token_hash = $1
         AND email_verification_expires_at > NOW()
       RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at`,
      [tokenHash],
    )
    if (!rows.length) {
      res.status(400).json({ error: 'Invalid or expired verification token' })
      return
    }
    res.json({ user: rows[0] })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const resendInviteEmail = async (req: Request, res: Response): Promise<void> => {
  try {
    const inviteExpiryMinutes = requirePositiveNumberEnv('AUTH_INVITE_EXPIRES_MINUTES')
    const email = trimEmail(req.body.email)
    if (!email) {
      res.status(400).json({ error: 'email is required' })
      return
    }
    const { rows } = await pool.query<{ id: string; full_name: string; email: string }>(
      `SELECT id, full_name, email
       FROM "user"
       WHERE LOWER(email) = LOWER($1)
         AND email_verified = false
         AND is_active = true
         AND email_verification_token_hash IS NOT NULL`,
      [email],
    )
    if (!rows.length) {
      res.json({ message: 'If an unverified account exists, a new invite was sent.' })
      return
    }
    const user = rows[0]
    const verifyToken = createOpaqueToken()
    const verifyTokenHash = hashToken(verifyToken)
    const verifyExpiresAt = new Date(Date.now() + inviteExpiryMinutes * 60 * 1000)
    await pool.query(
      `UPDATE "user"
       SET email_verification_token_hash = $1,
           email_verification_expires_at = $2
       WHERE id = $3`,
      [verifyTokenHash, verifyExpiresAt, user.id],
    )
    const appBaseUrl = requireAppBaseUrl()
    const setupUrl = `${appBaseUrl}/setup-account?token=${encodeURIComponent(verifyToken)}`
    await sendEmail(
      user.email,
      'Complete your PPE Monitor account',
      `<p>Hello ${user.full_name},</p>
       <p>An administrator invited you. Open the link below to verify your email and set your password:</p>
       <p><a href="${setupUrl}">Activate account</a></p>
       <p>This link expires in 24 hours.</p>`,
    )
    res.json({ message: 'If an unverified account exists, a new invite was sent.' })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const requestPasswordReset = async (req: Request, res: Response): Promise<void> => {
  try {
    const passwordResetExpiryMinutes = requirePositiveNumberEnv('AUTH_PASSWORD_RESET_EXPIRES_MINUTES')
    const email = trimEmail(req.body.email)
    if (!email) {
      res.status(400).json({ error: 'email is required' })
      return
    }
    const { rows } = await pool.query<{ id: string; full_name: string; email: string }>(
      `SELECT id, full_name, email FROM "user" WHERE LOWER(email) = LOWER($1)`,
      [email],
    )
    if (!rows.length) {
      res.json({ message: 'If the account exists, a reset link was sent' })
      return
    }
    const user = rows[0]
    const token = createOpaqueToken()
    const tokenHash = hashToken(token)
    const expiresAt = new Date(Date.now() + passwordResetExpiryMinutes * 60 * 1000)
    await pool.query(
      `INSERT INTO password_reset_token (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt],
    )
    const appBaseUrl = requireAppBaseUrl()
    const resetUrl = `${appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`
    await sendEmail(
      user.email,
      'Reset your PPE Monitor password',
      `<p>Hello ${user.full_name},</p>
       <p>Use the link below to reset your password:</p>
       <p><a href="${resetUrl}">Reset password</a></p>
       <p>This link expires in 30 minutes.</p>`,
    )
    res.json({ message: 'If the account exists, a reset link was sent' })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token, new_password } = req.body
    const tokenTrimmed = String(token ?? '').trim()
    if (!tokenTrimmed || !new_password || String(new_password).length < 8) {
      res.status(400).json({ error: 'token and new_password (>=8 chars) are required' })
      return
    }
    const tokenHash = hashToken(tokenTrimmed)
    const { rows } = await pool.query<{ id: string; user_id: string }>(
      `SELECT id, user_id
       FROM password_reset_token
       WHERE token_hash = $1
         AND used_at IS NULL
         AND expires_at > NOW()`,
      [tokenHash],
    )
    if (!rows.length) {
      res.status(400).json({ error: 'Invalid or expired reset token' })
      return
    }
    const resetRow = rows[0]
    const password_hash = await bcrypt.hash(new_password, 10)
    await pool.query(
      `UPDATE "user"
       SET password_hash = $1, force_password_change = false
       WHERE id = $2`,
      [password_hash, resetRow.user_id],
    )
    await pool.query(`UPDATE password_reset_token SET used_at = NOW() WHERE id = $1`, [resetRow.id])
    res.json({ message: 'Password reset successful' })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const googleLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    const audienceRaw = process.env.GOOGLE_CLIENT_ID?.trim()
    if (!audienceRaw) {
      res.status(503).json({ error: 'Google sign-in is not configured (set GOOGLE_CLIENT_ID on the server)' })
      return
    }
    const audience = audienceRaw.includes(',')
      ? audienceRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : audienceRaw

    const { id_token } = req.body
    if (!id_token) {
      res.status(400).json({ error: 'id_token is required' })
      return
    }
    const ticket = await googleClient.verifyIdToken({
      idToken: id_token,
      audience,
    })
    const payload = ticket.getPayload()
    const email = trimEmail(payload?.email)
    if (!email) {
      res.status(400).json({ error: 'Google account email not available' })
      return
    }
    if (payload?.email_verified === false) {
      res.status(400).json({ error: 'Google account email is not verified' })
      return
    }

    const { rows } = await pool.query<ManagedUserDto>(
      `SELECT id, full_name, email, role, is_active, force_password_change, email_verified, created_at
       FROM "user" WHERE LOWER(email) = LOWER($1)`,
      [email],
    )

    if (!rows.length) {
      res.status(403).json({
        error:
          'No account for this Google email. Ask an administrator to invite you using this exact email address.',
      })
      return
    }

    let user = rows[0]
    if (!user.is_active) {
      res.status(403).json({ error: 'Account is disabled' })
      return
    }

    // Google proves email ownership — complete invite without the email link; app password optional (use Forgot password to set one).
    if (!user.email_verified) {
      const nameFromGoogle = payload?.name
      const { rows: updated } = await pool.query<ManagedUserDto>(
        `UPDATE "user"
         SET email_verified = true,
             email_verification_token_hash = NULL,
             email_verification_expires_at = NULL,
             force_password_change = false,
             full_name = CASE WHEN $2::text IS NOT NULL AND $2::text <> '' THEN $2 ELSE full_name END
         WHERE id = $1
         RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at`,
        [user.id, nameFromGoogle ?? null],
      )
      user = updated[0]
    }

    const token = issueAuthToken({ id: user.id, email: user.email, role: user.role })
    res.cookie('access_token', token, COOKIE_OPTIONS)
    res.json({ token, user })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}
