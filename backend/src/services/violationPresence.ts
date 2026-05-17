import type { PoolClient } from 'pg'

import { violationAutoExpireEnabled } from '../config/violationEnv.js'
import { logStructured } from '../lib/logger.js'

function tryInternalServiceUserUuid(): string | null {
  const raw = process.env.PPE_INTERNAL_SERVICE_USER_ID?.trim()
  if (
    !raw ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)
  ) {
    return null
  }
  return raw
}

/**
 * Closes open violations whose `last_seen_at` is older than `exitTimeoutSec` (usually
 * `VIOLATION_ACTIVE_EXIT_TIMEOUT_SEC` from env). Runs **inside** the same DB transaction as
 * `createViolation` after `pg_advisory_xact_lock`, so merges never see ghosts that should already
 * be closed.
 *
 * Prevents a new person from being merged into a stale "ghost" incident that never received
 * `resolved_at` when the previous person left the zone.
 *
 * Disabled when `VIOLATION_AUTO_EXPIRE_ENABLED` is not set (production default).
 */
export async function expireStaleOpenViolations(
  client: PoolClient,
  input: { zoneId: string; missingPpeSlugs: string[]; exitTimeoutSec: number },
): Promise<string[]> {
  if (!violationAutoExpireEnabled()) {
    return []
  }
  const resolvedBy = tryInternalServiceUserUuid()
  const { rows } = await client.query<{ id: string }>(
    `UPDATE violation v
     SET resolved_at = NOW(),
         resolved_by = CASE
           WHEN $4::text IS NOT NULL AND length(trim($4::text)) > 0 THEN trim($4::text)::uuid
           ELSE NULL
         END
     WHERE v.zone_id = $1::uuid
       AND v.missing_ppe = $2::text[]
       AND v.resolved_at IS NULL
       AND v.last_seen_at < NOW() - ($3::double precision * INTERVAL '1 second')
     RETURNING v.id`,
    [input.zoneId, input.missingPpeSlugs, input.exitTimeoutSec, resolvedBy],
  )
  if (rows.length > 0) {
    logStructured('info', 'violation_presence_auto_resolved', {
      count: rows.length,
      zone_id: input.zoneId,
      exit_timeout_sec: input.exitTimeoutSec,
    })
  }
  return rows.map((r) => r.id)
}
