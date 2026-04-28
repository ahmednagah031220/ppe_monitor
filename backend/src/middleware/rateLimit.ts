import rateLimit from 'express-rate-limit'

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

const authWindowMs = requirePositiveNumberEnv('RATE_LIMIT_AUTH_WINDOW_MS')
const authStrictMax = requirePositiveNumberEnv('RATE_LIMIT_AUTH_STRICT_MAX')
const authWriteMax = requirePositiveNumberEnv('RATE_LIMIT_AUTH_WRITE_MAX')

/**
 * Unauthenticated auth flows (login, Google, email verification, password reset).
 * Per-IP; tune via RATE_LIMIT_AUTH_STRICT_MAX and RATE_LIMIT_AUTH_WINDOW_MS.
 */
export const authStrictLimiter = rateLimit({
  windowMs: authWindowMs,
  max: authStrictMax,
  message: { error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})

/**
 * Authenticated auth actions (change password, logout).
 */
export const authWriteLimiter = rateLimit({
  windowMs: authWindowMs,
  max: authWriteMax,
  message: { error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})
