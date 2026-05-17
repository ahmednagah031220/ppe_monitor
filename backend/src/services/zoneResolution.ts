import type { Pool, PoolClient } from 'pg'

import { logStructured } from '../lib/logger.js'

export type ResolvedCameraZone = {
  zoneId: string
  zoneName: string
  isActive: boolean
  dedupeGroupKey: string
  /** All zone UUIDs that share the same dedupe_group_key (logical area). */
  logicalZoneIds: string[]
}

export class ZoneInactiveError extends Error {
  readonly zoneId: string
  readonly zoneName: string

  constructor(zoneId: string, zoneName: string) {
    super(`Zone is inactive: ${zoneName}`)
    this.name = 'ZoneInactiveError'
    this.zoneId = zoneId
    this.zoneName = zoneName
  }
}

export class CameraZoneError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CameraZoneError'
  }
}

/** Normalize zone names so "Nagah Room" and "Nagah Room 2" share one dedupe group. */
export function buildDedupeGroupKey(zoneName: string): string {
  const base = zoneName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const stripped = base
    .replace(/\s+(2|ii|iii|iv|b|copy|duplicate)\s*$/i, '')
    .trim()
  return stripped || base || zoneName.trim().toLowerCase()
}

/** Active zones only — inactive zones must not participate in dedupe or session scope. */
export async function listActiveZoneIdsInDedupeGroup(
  client: Pool | PoolClient,
  dedupeGroupKey: string,
): Promise<string[]> {
  const key = dedupeGroupKey.trim()
  if (!key) return []

  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text AS id
     FROM zone
     WHERE dedupe_group_key = $1 AND is_active = true
     ORDER BY id ASC`,
    [key],
  )
  return rows.map((r) => r.id)
}

/**
 * Authoritative camera → zone resolution. Ignores client-supplied zone_id when it disagrees.
 * Rejects ingestion when the mapped zone is inactive.
 */
export async function resolveCameraZone(
  client: Pool | PoolClient,
  cameraId: string,
  claimedZoneId?: string | null,
): Promise<ResolvedCameraZone> {
  const { rows } = await client.query<{
    zone_id: string | null
    id: string
    name: string
    is_active: boolean
    dedupe_group_key: string | null
  }>(
    `SELECT c.zone_id, z.id, z.name, z.is_active, z.dedupe_group_key
     FROM camera c
     LEFT JOIN zone z ON z.id = c.zone_id
     WHERE c.id = $1::uuid`,
    [cameraId],
  )

  if (!rows.length) {
    throw new CameraZoneError('Camera not found')
  }
  if (!rows[0].zone_id || !rows[0].id) {
    throw new CameraZoneError('Camera has no zone assigned')
  }

  const zoneId = rows[0].id
  const zoneName = rows[0].name
  const claimed = claimedZoneId?.trim()
  if (claimed && claimed !== zoneId) {
    logStructured('warn', 'violation_zone_id_mismatch', {
      camera_id: cameraId,
      claimed_zone_id: claimed,
      resolved_zone_id: zoneId,
    })
  }

  if (!rows[0].is_active) {
    throw new ZoneInactiveError(zoneId, zoneName)
  }

  const dedupeGroupKey = (rows[0].dedupe_group_key ?? buildDedupeGroupKey(zoneName)).trim()
  const activeInGroup = await listActiveZoneIdsInDedupeGroup(client, dedupeGroupKey)
  const scope =
    activeInGroup.length > 0
      ? activeInGroup.includes(zoneId)
        ? activeInGroup
        : [zoneId, ...activeInGroup]
      : [zoneId]

  return {
    zoneId,
    zoneName,
    isActive: true,
    dedupeGroupKey,
    logicalZoneIds: scope,
  }
}

export function personKeyForLogicalZone(dedupeGroupKey: string, trackId: string): string {
  return `${dedupeGroupKey.trim()}:${trackId.trim()}`
}
