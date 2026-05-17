import crypto from 'node:crypto'
import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'

import { canResolveViolations } from '../lib/violationAuth.js'

export interface JwtPayload {
  id: string
  email: string
  role: string
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload
    }
  }
}

const INTERNAL_API_SECRET = process.env.PPE_INTERNAL_API_SECRET?.trim()
const INTERNAL_HEADER = 'x-ppe-internal-api-secret'
const INTERNAL_SERVICE_USER_ID = process.env.PPE_INTERNAL_SERVICE_USER_ID?.trim()
const INTERNAL_SERVICE_EMAIL = process.env.PPE_INTERNAL_SERVICE_EMAIL?.trim()

function timingSafeEqualUtf8(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length !== bb.length) {
    return false
  }
  return crypto.timingSafeEqual(ba, bb)
}

function attachInternalServiceUser(req: Request): void {
  if (!INTERNAL_SERVICE_USER_ID || !INTERNAL_SERVICE_EMAIL) {
    throw new Error('PPE_INTERNAL_SERVICE_USER_ID and PPE_INTERNAL_SERVICE_EMAIL must be configured')
  }
  req.user = {
    id: INTERNAL_SERVICE_USER_ID,
    email: INTERNAL_SERVICE_EMAIL,
    role: 'admin',
  }
}

/**
 * Only trusted workers (ingestion) with `X-PPE-Internal-Api-Secret`.
 * Use for creating violations — supervisors must not POST violations from the browser.
 */
export function requireInternalApiSecret(req: Request, res: Response, next: NextFunction): void {
  if (!INTERNAL_API_SECRET) {
    res.status(503).json({ error: 'PPE_INTERNAL_API_SECRET is not configured' })
    return
  }
  const headerVal = req.headers[INTERNAL_HEADER]
  const presented = typeof headerVal === 'string' ? headerVal : Array.isArray(headerVal) ? headerVal[0] : ''
  if (!presented || !timingSafeEqualUtf8(presented, INTERNAL_API_SECRET)) {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  try {
    attachInternalServiceUser(req)
  } catch (error: any) {
    res.status(503).json({ error: error.message })
    return
  }
  next()
}

/** Same as `authenticate`, plus server-to-server auth via `X-PPE-Internal-Api-Secret` (never expose in browsers). */
export function authenticateJwtOrInternalApiSecret(req: Request, res: Response, next: NextFunction): void {
  const headerVal = req.headers[INTERNAL_HEADER]
  const presented = typeof headerVal === 'string' ? headerVal : Array.isArray(headerVal) ? headerVal[0] : ''

  if (INTERNAL_API_SECRET && presented && timingSafeEqualUtf8(presented, INTERNAL_API_SECRET)) {
    try {
      attachInternalServiceUser(req)
    } catch (error: any) {
      res.status(503).json({ error: error.message })
      return
    }
    next()
    return
  }

  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : undefined
  const token = bearer ?? req.cookies?.access_token

  if (!token) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload
    req.user = payload
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : undefined
  const token = bearer ?? req.cookies?.access_token

  if (!token) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload
    req.user = payload
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}

export function authorize(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions' })
      return
    }
    next()
  }
}

/** Manual violation resolution: administrators and supervisors (advisors) only. */
export function authorizeViolationResolver(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  if (!canResolveViolations(req.user.role)) {
    res.status(403).json({
      error: 'Only administrators or supervisors may resolve violations',
    })
    return
  }
  next()
}
