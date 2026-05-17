import { randomUUID } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'

const HEADER = 'x-request-id'

/**
 * Propagates or assigns a request correlation id for structured logs and client tracing.
 * Accepts incoming `X-Request-Id`; otherwise generates a UUID. Echoes the value on the response.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get(HEADER)?.trim()
  req.requestId = incoming && incoming.length > 0 ? incoming : randomUUID()
  res.setHeader('X-Request-Id', req.requestId)
  next()
}
