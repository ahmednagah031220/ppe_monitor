import { Request, Response } from 'express'
import bcrypt from 'bcrypt'

import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/index.js'
import type { ManagedUserDto } from '../../../shared/dto/auth.dto.js'
import pool from '../config/db.js'
import { container } from '../container.js'
import { sendEmail } from '../services/emailService.js'
import { createOpaqueToken, hashToken } from '../services/tokenService.js'
import { asyncHandler } from './_base.js'

const TEMP_PASSWORD_CHARS =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*'

const generateTempPassword = (length = 14): string => {
  let password = ''
  for (let i = 0; i < length; i += 1) {
    password += TEMP_PASSWORD_CHARS.charAt(
      Math.floor(Math.random() * TEMP_PASSWORD_CHARS.length),
    )
  }
  return password
}

function requireAppBaseUrl(): string {
  const value = process.env.APP_BASE_URL?.trim()
  if (!value) {
    throw new Error('APP_BASE_URL is required')
  }
  return value
}

function requirePositiveNumberEnv(name: string): number {
  const rawValue = process.env[name]?.trim()
  if (!rawValue) {
    throw new Error(`${name} is required`)
  }
  const parsed = Number(rawValue)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`)
  }
  return parsed
}

function userIdParam(req: Request): string {
  return String(req.params.id ?? '').trim()
}

export const createUser = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const inviteExpiryMinutes = requirePositiveNumberEnv('AUTH_INVITE_EXPIRES_MINUTES')
  const full_name = String(req.body.full_name ?? '').trim()
  const email = String(req.body.email ?? '').trim()
  const { role } = req.body

  if (!full_name || !email || !role) {
    throw new ValidationError('Missing required fields')
  }

  if (!['admin', 'supervisor'].includes(role)) {
    throw new ValidationError('role must be admin or supervisor')
  }

  const password_hash = await bcrypt.hash(createOpaqueToken(), 10)
  const verifyToken = createOpaqueToken()
  const verifyTokenHash = hashToken(verifyToken)
  const verifyExpiresAt = new Date(Date.now() + inviteExpiryMinutes * 60 * 1000)
  const appBaseUrl = requireAppBaseUrl()
  const setupUrl = `${appBaseUrl}/setup-account?token=${encodeURIComponent(verifyToken)}`

  const row = await container.userRepository.createInvite(pool, {
    full_name,
    email,
    role,
    password_hash,
    verify_token_hash: verifyTokenHash,
    verify_expires_at: verifyExpiresAt,
  })

  await sendEmail(
    email,
    'Complete your PPE Monitor account',
    `<p>Hello ${full_name},</p>
       <p>An administrator created your account. Use the link below to verify your email and choose your password:</p>
       <p><a href="${setupUrl}">Activate account</a></p>
       <p>This link expires in 24 hours.</p>
       <p>You can also sign in with Google using <b>the same email address</b> your administrator entered (no need to use this link first).</p>`,
  )

  res.status(201).json(row)
})

export const getUsers = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { role, is_active } = req.query
  const filters =
    typeof is_active !== 'undefined'
      ? {
          role: role ? String(role) : undefined,
          isActive: String(is_active) === 'true',
        }
      : { role: role ? String(role) : undefined }

  const rows = await container.userRepository.list(pool, filters)
  res.json(rows)
})

export const getUser = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const id = userIdParam(req)
  const isAdmin = req.user?.role === 'admin'
  if (!isAdmin && req.user?.id !== id) {
    throw new ForbiddenError('Insufficient permissions')
  }

  const row = await container.userRepository.findById(pool, id)
  if (!row) {
    throw new NotFoundError('User', id)
  }

  res.json(row)
})

export const updateUser = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { full_name, role, is_active } = req.body
  const row = await container.userRepository.update(pool, userIdParam(req), {
    full_name,
    role,
    is_active,
  })

  if (!row) {
    throw new NotFoundError('User', userIdParam(req))
  }

  res.json(row)
})

export const deleteUser = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const id = userIdParam(req)
  if (req.user?.id === id) {
    throw new ValidationError('Cannot delete your own account')
  }

  const role = await container.userRepository.findRoleById(pool, id)
  if (!role) {
    throw new NotFoundError('User', id)
  }

  if (role === 'admin') {
    throw new ForbiddenError(
      'Administrator accounts cannot be deleted. Deactivate the user instead.',
    )
  }

  await container.userRepository.delete(pool, id)
  res.status(204).send()
})

export const resetUserPassword = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const temporaryPassword = generateTempPassword()
  const password_hash = await bcrypt.hash(temporaryPassword, 10)

  const row = await container.userRepository.updatePasswordHash(
    pool,
    userIdParam(req),
    password_hash,
  )

  if (!row) {
    throw new NotFoundError('User', userIdParam(req))
  }

  res.json({ ...row, temporary_password: temporaryPassword } satisfies ManagedUserDto & {
    temporary_password: string
  })
})
