import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface MockRes {
  statusCode?: number
  body?: unknown
  status: (code: number) => MockRes
  json: (body: unknown) => MockRes
}

function makeRes(): MockRes {
  const res: MockRes = {
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
  return res
}

function makeReq(headers: Record<string, string> = {}, cookies: Record<string, string> = {}): Request {
  return { headers, cookies } as unknown as Request
}

const INTERNAL_SECRET = 'shared-internal-secret'
const SERVICE_USER_ID = '11111111-1111-1111-1111-111111111111'
const SERVICE_EMAIL = 'service@local'
const JWT_SECRET = 'unit-test-jwt-secret'

describe('auth middleware', () => {
  let originalEnv: NodeJS.ProcessEnv

  beforeEach(() => {
    originalEnv = { ...process.env }
    process.env.PPE_INTERNAL_API_SECRET = INTERNAL_SECRET
    process.env.PPE_INTERNAL_SERVICE_USER_ID = SERVICE_USER_ID
    process.env.PPE_INTERNAL_SERVICE_EMAIL = SERVICE_EMAIL
    process.env.JWT_SECRET = JWT_SECRET
    vi.resetModules()
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('requireInternalApiSecret returns 503 when secret is not configured', async () => {
    delete process.env.PPE_INTERNAL_API_SECRET
    vi.resetModules()
    const { requireInternalApiSecret } = await import('../middleware/auth.js')

    const req = makeReq({})
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    requireInternalApiSecret(req, res as unknown as Response, next)

    expect(res.statusCode).toBe(503)
    expect((res.body as { error: string }).error).toMatch(/PPE_INTERNAL_API_SECRET/)
    expect(next).not.toHaveBeenCalled()
  })

  it('requireInternalApiSecret returns 403 on wrong header', async () => {
    const { requireInternalApiSecret } = await import('../middleware/auth.js')

    const req = makeReq({ 'x-ppe-internal-api-secret': 'wrong' })
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    requireInternalApiSecret(req, res as unknown as Response, next)

    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('requireInternalApiSecret accepts valid header and attaches service user', async () => {
    const { requireInternalApiSecret } = await import('../middleware/auth.js')

    const req = makeReq({ 'x-ppe-internal-api-secret': INTERNAL_SECRET })
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    requireInternalApiSecret(req, res as unknown as Response, next)

    expect(next).toHaveBeenCalledOnce()
    expect((req as Request & { user: { id: string; role: string } }).user.id).toBe(SERVICE_USER_ID)
    expect((req as Request & { user: { id: string; role: string } }).user.role).toBe('admin')
  })

  it('requireInternalApiSecret resists timing attacks via length-different input', async () => {
    const { requireInternalApiSecret } = await import('../middleware/auth.js')

    // Different length input must be rejected without throwing.
    const req = makeReq({ 'x-ppe-internal-api-secret': 'short' })
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    requireInternalApiSecret(req, res as unknown as Response, next)

    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('authenticate rejects missing token with 401', async () => {
    const { authenticate } = await import('../middleware/auth.js')
    const req = makeReq()
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    authenticate(req, res as unknown as Response, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('authenticate accepts valid bearer JWT and attaches user', async () => {
    const { authenticate } = await import('../middleware/auth.js')
    const token = jwt.sign({ id: 'u1', email: 'u@local', role: 'admin' }, JWT_SECRET)
    const req = makeReq({ authorization: `Bearer ${token}` })
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    authenticate(req, res as unknown as Response, next)

    expect(next).toHaveBeenCalledOnce()
    expect((req as Request & { user: { id: string } }).user.id).toBe('u1')
  })

  it('authenticate rejects expired/invalid JWT with 401', async () => {
    const { authenticate } = await import('../middleware/auth.js')
    const token = jwt.sign({ id: 'u1', email: 'u@local', role: 'admin' }, 'wrong-secret')
    const req = makeReq({ authorization: `Bearer ${token}` })
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    authenticate(req, res as unknown as Response, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('authorize permits role in list', async () => {
    const { authorize } = await import('../middleware/auth.js')
    const handler = authorize('admin', 'supervisor')
    const req = makeReq()
    ;(req as Request & { user: { id: string; role: string; email: string } }).user = {
      id: 'u1',
      email: 'u@local',
      role: 'admin',
    }
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    handler(req, res as unknown as Response, next)

    expect(next).toHaveBeenCalledOnce()
  })

  it('authorize rejects role outside list with 403', async () => {
    const { authorize } = await import('../middleware/auth.js')
    const handler = authorize('admin')
    const req = makeReq()
    ;(req as Request & { user: { id: string; role: string; email: string } }).user = {
      id: 'u1',
      email: 'u@local',
      role: 'viewer',
    }
    const res = makeRes()
    const next = vi.fn() as unknown as NextFunction
    handler(req, res as unknown as Response, next)

    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })
})
