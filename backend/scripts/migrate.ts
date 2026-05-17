/**
 * Apply pending SQL migrations and exit (no HTTP server).
 * Uses the same DATABASE_URL / POSTGRES_* config as the API.
 */
import 'dotenv/config'

import pool from '../src/config/db.js'
import { runMigrations } from '../src/db/migrate.js'

async function main(): Promise<void> {
  await runMigrations()
  console.log('Migrations complete.')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await pool.end()
  })
