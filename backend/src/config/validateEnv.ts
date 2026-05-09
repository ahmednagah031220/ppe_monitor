import 'dotenv/config'

/**
 * Fail fast on missing configuration so the process never serves half-configured.
 */
export function validateRequiredEnv(): void {
  const required = [
    'JWT_SECRET',
    'CORS_ORIGINS',
    'SWAGGER_SERVER_URL',
    'PORT',
    'PG_POOL_MAX',
    'PG_IDLE_TIMEOUT_MS',
  ] as const

  const missing = required.filter((name) => !process.env[name]?.trim())
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  }

  const databaseUrl = process.env.DATABASE_URL?.trim()
  const hasDiscrete =
    Boolean(process.env.POSTGRES_HOST?.trim()) &&
    Boolean(process.env.POSTGRES_USER?.trim()) &&
    Boolean(process.env.POSTGRES_PASSWORD?.trim()) &&
    Boolean(process.env.POSTGRES_DB?.trim()) &&
    Boolean(process.env.POSTGRES_PORT?.trim())
  if (!databaseUrl && !hasDiscrete) {
    throw new Error(
      'Database not configured: set DATABASE_URL or POSTGRES_HOST, POSTGRES_PORT, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB',
    )
  }

  const jwt = process.env.JWT_SECRET!.trim()
  if (jwt.length < 16) {
    throw new Error('JWT_SECRET must be at least 16 characters')
  }
}

validateRequiredEnv()
