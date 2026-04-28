import { Request, Response } from 'express';
import pool from '../config/db.js';
import bcrypt from 'bcrypt';
import { sendEmail } from '../services/emailService.js';
import { createOpaqueToken, hashToken } from '../services/tokenService.js';
import type { ManagedUserDto } from '../../../shared/dto.js';

const TEMP_PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';

const generateTempPassword = (length = 14): string => {
  let password = '';
  for (let i = 0; i < length; i += 1) {
    password += TEMP_PASSWORD_CHARS.charAt(Math.floor(Math.random() * TEMP_PASSWORD_CHARS.length));
  }
  return password;
};

function requireAppBaseUrl(): string {
  const value = process.env.APP_BASE_URL?.trim();
  if (!value) {
    throw new Error('APP_BASE_URL is required');
  }
  return value;
}

function requirePositiveNumberEnv(name: string): number {
  const rawValue = process.env[name]?.trim();
  if (!rawValue) {
    throw new Error(`${name} is required`);
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return parsed;
}

export const createUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const inviteExpiryMinutes = requirePositiveNumberEnv('AUTH_INVITE_EXPIRES_MINUTES');
    const full_name = String(req.body.full_name ?? '').trim();
    const email = String(req.body.email ?? '').trim();
    const { role } = req.body;

    if (!full_name || !email || !role) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    if (!['admin', 'supervisor'].includes(role)) {
      res.status(400).json({ error: "role must be admin or supervisor" });
      return;
    }

    const password_hash = await bcrypt.hash(createOpaqueToken(), 10);
    const verifyToken = createOpaqueToken();
    const verifyTokenHash = hashToken(verifyToken);
    const verifyExpiresAt = new Date(Date.now() + inviteExpiryMinutes * 60 * 1000);
    const appBaseUrl = requireAppBaseUrl();
    const setupUrl = `${appBaseUrl}/setup-account?token=${encodeURIComponent(verifyToken)}`;

    const query = `
      INSERT INTO "user" (
        full_name, email, password_hash, role, force_password_change,
        email_verified, email_verification_token_hash, email_verification_expires_at
      )
      VALUES ($1, $2, $3, $4, true, false, $5, $6)
      RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at
    `;

    const { rows } = await pool.query<ManagedUserDto>(query, [
      full_name,
      email,
      password_hash,
      role,
      verifyTokenHash,
      verifyExpiresAt,
    ]);

    await sendEmail(
      email,
      'Complete your PPE Monitor account',
      `<p>Hello ${full_name},</p>
       <p>An administrator created your account. Use the link below to verify your email and choose your password:</p>
       <p><a href="${setupUrl}">Activate account</a></p>
       <p>This link expires in 24 hours.</p>
       <p>You can also sign in with Google using <b>the same email address</b> your administrator entered (no need to use this link first).</p>`,
    )

    res.status(201).json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}

export const getUsers = async (req: Request, res: Response): Promise<void> => {
  try {
    const { role, is_active } = req.query;
    const conditions: string[] = [];
    const params: Array<string | boolean> = [];

    if (role) {
      params.push(String(role));
      conditions.push(`role = $${params.length}`);
    }
    if (typeof is_active !== 'undefined') {
      params.push(String(is_active) === 'true');
      conditions.push(`is_active = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await pool.query<ManagedUserDto>(`
      SELECT id, full_name, email, role, is_active, force_password_change, email_verified, created_at
      FROM "user"
      ${where}
      ORDER BY created_at DESC
    `, params);

    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}

export const getUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const isAdmin = req.user?.role === 'admin';
    if (!isAdmin && req.user?.id !== req.params.id) {
      res.status(403).json({ error: "Insufficient permissions" });
      return;
    }

    const { rows } = await pool.query<ManagedUserDto>(
      `SELECT id, full_name, email, role, is_active, force_password_change, email_verified, created_at
       FROM "user" WHERE id = $1`,
      [req.params.id]
    );

    if (!rows.length) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}

export const updateUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const { full_name, role, is_active } = req.body;

    const { rows } = await pool.query<ManagedUserDto>(
      `UPDATE "user"
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at`,
      [full_name, role, is_active, req.params.id]
    );

    if (!rows.length) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}

export const deleteUser = async (req: Request, res: Response): Promise<void> => {
  try {
    if (req.user?.id === req.params.id) {
      res.status(400).json({ error: 'Cannot delete your own account' })
      return
    }

    const { rows } = await pool.query<{ role: string }>(
      `SELECT id, role FROM "user" WHERE id = $1`,
      [req.params.id],
    )

    if (!rows.length) {
      res.status(404).json({ error: 'User not found' })
      return
    }

    if (rows[0].role === 'admin') {
      res.status(403).json({ error: 'Administrator accounts cannot be deleted. Deactivate the user instead.' })
      return
    }

    await pool.query(`DELETE FROM "user" WHERE id = $1`, [req.params.id])
    res.status(204).send()
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const resetUserPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const temporaryPassword = generateTempPassword();
    const password_hash = await bcrypt.hash(temporaryPassword, 10);

    const { rows } = await pool.query<ManagedUserDto>(
      `UPDATE "user"
       SET password_hash = $1, force_password_change = true
       WHERE id = $2
       RETURNING id, full_name, email, role, is_active, force_password_change, email_verified, created_at`,
      [password_hash, req.params.id]
    );

    if (!rows.length) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json({ ...rows[0], temporary_password: temporaryPassword });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}
