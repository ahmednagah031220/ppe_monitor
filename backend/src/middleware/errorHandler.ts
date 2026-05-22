import type { NextFunction, Request, Response } from 'express'

import { AppError } from '../../../shared/errors/AppError.js'
import { logStructured } from '../lib/logger.js'

/** Global error handler — register last in `app.ts`. Keeps `{ error: string }` for API clients. */
export function globalErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    if (!err.isOperational) {
      logStructured('error', 'app_error', { code: err.code, message: err.message })
    }
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    })
    return
  }

  logStructured('error', 'unhandled_error', {
    err: err instanceof Error ? err.message : String(err),
  })
  res.status(500).json({
    error: 'An unexpected error occurred',
    code: 'INTERNAL_ERROR',
  })
}
