/**
 * Minimal structured logging (JSON lines) for production-friendly aggregation
 * without adding a heavy logging dependency. Always logs a single JSON object per line.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

/** Stable JSON-safe representation of thrown values for structured logs. */
export function serializeError(err: unknown): { err_message: string; err_stack?: string } {
  if (err instanceof Error) {
    return {
      err_message: err.message,
      ...(err.stack ? { err_stack: err.stack } : {}),
    }
  }
  return { err_message: String(err) }
}

export function logStructured(
  level: LogLevel,
  message: string,
  fields?: Record<string, unknown>,
): void {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    service: 'ppe-backend',
    msg: message,
    ...fields,
  }
  const line = JSON.stringify(payload)
  if (level === 'error') {
    // eslint-disable-next-line no-console -- structured sink
    console.error(line)
  } else if (level === 'warn') {
    // eslint-disable-next-line no-console -- structured sink
    console.warn(line)
  } else {
    // eslint-disable-next-line no-console -- structured sink
    console.log(line)
  }
}
