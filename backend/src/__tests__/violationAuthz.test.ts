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
  return {
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
}

function mockReq(role: string, token: string): Request {
  return {
    headers: { authorization: `Bearer ${token}` },
    cookies: {},
    body: { status: 'confirmed' },
    params: { id: 'violation-1' },
  } as unknown as Request
}

interface RouteLayer {
  route?: {
    path: string
    methods: Record<string, boolean>
    stack: { handle: (req: Request, res: Response, next: NextFunction) => unknown }[]
  }
}

function findRouteHandlers(
  layers: RouteLayer[],
  method: 'patch' | 'delete' | 'get' | 'post',
  path: string,
): ((req: Request, res: Response, next: NextFunction) => unknown)[] {
  const layer = layers.find((l) => l.route?.path === path && l.route.methods[method])
  if (!layer || !layer.route) {
    throw new Error(`No ${method.toUpperCase()} ${path} route registered`)
  }
  return layer.route.stack.map((s) => s.handle)
}

async function runChain(
  handlers: ((req: Request, res: Response, next: NextFunction) => unknown)[],
  req: Request,
  res: Response,
): Promise<{ called: number; res: Response }> {
  let called = 0
  for (const handler of handlers) {
    let nextCalled = false
    const next: NextFunction = (err?: unknown) => {
      if (err) throw err
      nextCalled = true
    }
    await handler(req, res, next)
    called += 1
    if (!nextCalled) {
      break
    }
  }
  return { called, res }
}

const JWT_SECRET = 'unit-test-jwt-secret'

describe('violation route authorization', () => {
  let originalEnv: NodeJS.ProcessEnv

  beforeEach(() => {
    originalEnv = { ...process.env }
    process.env.JWT_SECRET = JWT_SECRET
    process.env.PPE_INTERNAL_API_SECRET = 'internal-secret'
    process.env.PPE_INTERNAL_SERVICE_USER_ID = '11111111-1111-1111-1111-111111111111'
    process.env.PPE_INTERNAL_SERVICE_EMAIL = 'service@local'
    vi.resetModules()
    vi.doMock('../config/db.js', () => ({
      default: { query: vi.fn(async () => ({ rows: [] })) },
    }))
    vi.doMock('../controllers/violationController.js', () => ({
      bulkReviewViolations: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      createViolation: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      setViolationSnapshotLock: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      getViolationAnalytics: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      getViolations: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      getViolationById: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      updateViolation: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      updateViolationMedia: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
      deleteViolation: vi.fn((_req: Request, res: Response) => res.json({ ok: true })),
    }))
    vi.doMock('../middleware/validate.js', () => ({
      validateBulkReviewViolations: (_req: Request, _res: Response, next: NextFunction) => next(),
      validateCreateViolation: (_req: Request, _res: Response, next: NextFunction) => next(),
      validateReviewViolation: (_req: Request, _res: Response, next: NextFunction) => next(),
      validateSnapshotLock: (_req: Request, _res: Response, next: NextFunction) => next(),
      validateUpdateViolationMedia: (_req: Request, _res: Response, next: NextFunction) => next(),
    }))
  })

  afterEach(() => {
    process.env = originalEnv
    vi.resetAllMocks()
    vi.resetModules()
  })

  async function loadStack(): Promise<RouteLayer[]> {
    const mod = await import('../routes/violation.js')
    const router = mod.default as unknown as { stack: RouteLayer[] }
    return router.stack
  }

  it('allows supervisor on PATCH /:id/review', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/:id/review')
    const token = jwt.sign({ id: 'sup-1', email: 's@local', role: 'supervisor' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('supervisor', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).body).toMatchObject({ ok: true })
  })

  it('allows admin on PATCH /:id/review', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/:id/review')
    const token = jwt.sign({ id: 'adm-1', email: 'a@local', role: 'admin' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('admin', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).body).toMatchObject({ ok: true })
  })

  it('rejects viewer on PATCH /:id/review with 403', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/:id/review')
    const token = jwt.sign({ id: 'vw-1', email: 'v@local', role: 'viewer' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('viewer', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).statusCode).toBe(403)
  })

  it('allows supervisor on bulk PATCH /', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/')
    const token = jwt.sign({ id: 'sup-1', email: 's@local', role: 'supervisor' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('supervisor', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).body).toMatchObject({ ok: true })
  })

  it('rejects supervisor on DELETE /:id with 403', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'delete', '/:id')
    const token = jwt.sign({ id: 'sup-1', email: 's@local', role: 'supervisor' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('supervisor', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).statusCode).toBe(403)
  })

  it('allows admin on DELETE /:id', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'delete', '/:id')
    const token = jwt.sign({ id: 'adm-1', email: 'a@local', role: 'admin' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('admin', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).body).toMatchObject({ ok: true })
  })

  it('rejects supervisor on PATCH /:id/snapshot-lock with 403', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/:id/snapshot-lock')
    const token = jwt.sign({ id: 'sup-1', email: 's@local', role: 'supervisor' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = mockReq('supervisor', token)
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).statusCode).toBe(403)
  })

  it('accepts internal-secret on PATCH /by-event/:event_id/media', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/by-event/:event_id/media')
    const res = makeRes() as unknown as Response
    const req = {
      headers: { 'x-ppe-internal-api-secret': 'internal-secret' },
      cookies: {},
      body: { video_url: 'http://example/v.mp4' },
      params: { event_id: 'evt-aaa' },
    } as unknown as Request
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).body).toMatchObject({ ok: true })
  })

  it('rejects JWT (any role) on PATCH /by-event/:event_id/media with 403', async () => {
    const stack = await loadStack()
    const handlers = findRouteHandlers(stack, 'patch', '/by-event/:event_id/media')
    const token = jwt.sign({ id: 'adm-1', email: 'a@local', role: 'admin' }, JWT_SECRET)
    const res = makeRes() as unknown as Response
    const req = {
      headers: { authorization: `Bearer ${token}` },
      cookies: {},
      body: { video_url: 'http://example/v.mp4' },
      params: { event_id: 'evt-aaa' },
    } as unknown as Request
    await runChain(handlers, req, res)
    expect((res as unknown as MockRes).statusCode).toBe(403)
  })
})
