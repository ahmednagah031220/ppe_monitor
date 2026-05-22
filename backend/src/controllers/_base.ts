import type { NextFunction, Request, Response } from 'express'

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res, next).catch(next)
  }
}

export function sendOk<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json(data)
}

export function sendCreated<T>(res: Response, data: T): void {
  sendOk(res, data, 201)
}
