import { createClient } from '@supabase/supabase-js'
import pool from '../config/db.js'

const DAY_MS = 24 * 60 * 60 * 1000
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

const retentionDays = requirePositiveNumberEnv('SNAPSHOT_RETENTION_DAYS')

const supabaseUrl = process.env.SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY
const snapshotBucket = process.env.SUPABASE_SNAPSHOT_BUCKET?.trim()
if (!snapshotBucket) {
  throw new Error('SUPABASE_SNAPSHOT_BUCKET is required')
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

const getStoragePathFromUrl = (url: string): string | null => {
  const marker = `/storage/v1/object/public/${snapshotBucket}/`
  const idx = url.indexOf(marker)
  if (idx === -1) return null
  return decodeURIComponent(url.slice(idx + marker.length))
}

export const runSnapshotRetention = async (): Promise<void> => {
  const { rows } = await pool.query(
    `SELECT id, snapshot_url
     FROM violation
     WHERE snapshot_url IS NOT NULL
       AND snapshot_locked = false
       AND detected_at < NOW() - ($1::int * INTERVAL '1 day')`,
    [retentionDays],
  )

  for (const row of rows as Array<{ id: string; snapshot_url: string | null }>) {
    if (!row.snapshot_url) continue
    if (supabase) {
      const path = getStoragePathFromUrl(row.snapshot_url)
      if (path) {
        await supabase.storage.from(snapshotBucket).remove([path])
      }
    }
    await pool.query(`UPDATE violation SET snapshot_url = NULL WHERE id = $1`, [row.id])
  }

  if (rows.length > 0) {
    console.log(`[retention] pruned ${rows.length} expired snapshots`)
  }
}

export const startSnapshotRetentionJob = (): void => {
  const scheduleMs = requirePositiveNumberEnv('SNAPSHOT_RETENTION_INTERVAL_MS')
  const firstRunMs = requirePositiveNumberEnv('SNAPSHOT_RETENTION_FIRST_RUN_MS')

  setTimeout(() => {
    void runSnapshotRetention().catch((error) => {
      console.error('[retention] first run failed:', error)
    })
  }, firstRunMs)

  setInterval(() => {
    void runSnapshotRetention().catch((error) => {
      console.error('[retention] scheduled run failed:', error)
    })
  }, scheduleMs)

  console.log(`[retention] enabled: every ${Math.round(scheduleMs / DAY_MS)} day(s), retention=${retentionDays}d`)
}
