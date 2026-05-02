import 'dotenv/config'
import pkg from 'pg'
const { Pool } = pkg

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

/** TLS for remote Postgres (e.g. Supabase). Discrete env vars omit sslmode; without ssl, pooler can hang until checkout timeout. */
function sslForPool(): false | { rejectUnauthorized: boolean } {
  if (process.env.DATABASE_SSL === 'false') {
    return false
  }
  return { rejectUnauthorized: false }
}

function buildPool() {
  const databaseUrl = process.env.DATABASE_URL?.trim()
  const poolMax = requirePositiveNumberEnv('PG_POOL_MAX')
  const idleTimeoutMs = requirePositiveNumberEnv('PG_IDLE_TIMEOUT_MS')

  if (databaseUrl) {
    const poolOpts: ConstructorParameters<typeof Pool>[0] = {
      connectionString: databaseUrl,
      max: poolMax,
      idleTimeoutMillis: idleTimeoutMs,
      connectionTimeoutMillis: 15_000,
    }
    if (process.env.DATABASE_SSL === 'false') {
      poolOpts.ssl = false
    }
    return new Pool(poolOpts)
  }

  const requiredEnvVars = [
    'POSTGRES_HOST',
    'POSTGRES_PORT',
    'POSTGRES_USER',
    'POSTGRES_PASSWORD',
    'POSTGRES_DB',
  ] as const

  const missingEnvVars = requiredEnvVars.filter((varName) => !process.env[varName])
  if (missingEnvVars.length > 0) {
    throw new Error(
      `Set DATABASE_URL (e.g. Supabase) or all of: ${requiredEnvVars.join(', ')}. Missing: ${missingEnvVars.join(', ')}`,
    )
  }

  return new Pool({
    host: process.env.POSTGRES_HOST,
    port: Number(process.env.POSTGRES_PORT),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB,
    max: poolMax,
    idleTimeoutMillis: idleTimeoutMs,
    ssl: sslForPool(),
    connectionTimeoutMillis: 15_000,
  })
}

const pool = buildPool()

export async function connectDB(): Promise<void> {
  const client = await pool.connect()
  console.log('Database connected')
  client.release()
}

export default pool
