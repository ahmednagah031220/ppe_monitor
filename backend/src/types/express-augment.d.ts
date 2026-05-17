import 'express-serve-static-core'

declare module 'express-serve-static-core' {
  interface Request {
    /** Correlation id from {@link requestIdMiddleware} (client header or generated). */
    requestId?: string
  }
}

export {}
