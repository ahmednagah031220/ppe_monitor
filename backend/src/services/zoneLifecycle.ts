import type { Pool, PoolClient } from 'pg'

import { buildDedupeGroupKey } from './zoneResolution.js'

export type ZoneLifecycleSyncResult = {
  activated: string[]
  deactivated: string[]
}

/** Zone active state is derived from active camera assignments (source of truth). */
export async function syncZoneActiveFromCameras(
  client: Pool | PoolClient,
): Promise<ZoneLifecycleSyncResult> {
  const { rows: deactivated } = await client.query<{ id: string }>(
    `UPDATE zone z
     SET is_active = false
     WHERE z.is_active = true
       AND NOT EXISTS (
         SELECT 1 FROM camera c
         WHERE c.zone_id = z.id AND c.status = 'active'
       )
     RETURNING z.id::text AS id`,
  )

  const { rows: activated } = await client.query<{ id: string }>(
    `UPDATE zone z
     SET is_active = true
     WHERE z.is_active = false
       AND EXISTS (
         SELECT 1 FROM camera c
         WHERE c.zone_id = z.id AND c.status = 'active'
       )
     RETURNING z.id::text AS id`,
  )

  return {
    activated: activated.map((r) => r.id),
    deactivated: deactivated.map((r) => r.id),
  }
}

/** Ensure dedupe_group_key is set from zone name (idempotent). */
export async function ensureZoneDedupeGroupKey(
  client: Pool | PoolClient,
  zoneId: string,
  zoneName: string,
): Promise<string> {
  const key = buildDedupeGroupKey(zoneName)
  await client.query(
    `UPDATE zone SET dedupe_group_key = $1 WHERE id = $2::uuid AND (dedupe_group_key IS NULL OR dedupe_group_key = id::text)`,
    [key, zoneId],
  )
  return key
}

/** Backfill dedupe_group_key from zone names (migration helper / startup). */
export async function backfillZoneDedupeGroupKeys(client: Pool | PoolClient): Promise<number> {
  const { rows } = await client.query<{ id: string; name: string; dedupe_group_key: string | null }>(
    `SELECT id::text AS id, name, dedupe_group_key FROM zone`,
  )
  let updated = 0
  for (const row of rows) {
    const key = buildDedupeGroupKey(row.name)
    if (row.dedupe_group_key !== key) {
      await client.query(`UPDATE zone SET dedupe_group_key = $1 WHERE id = $2::uuid`, [key, row.id])
      updated++
    }
  }
  return updated
}

/**
 * Mark sessions in inactive zones as EXPIRED for dedupe only (does not set resolved_at).
 * Violations remain open in the dashboard until manually resolved.
 */
export async function expireSessionsInInactiveZones(
  client: Pool | PoolClient,
): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE violation_session s
     SET state = 'EXPIRED'
     FROM zone z
     WHERE s.zone_id = z.id
       AND z.is_active = false
       AND s.state IN ('ACTIVE', 'UPDATED')
       AND s.resolved_at IS NULL`,
  )
  return rowCount ?? 0
}
