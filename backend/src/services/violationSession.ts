import type { Pool, PoolClient } from 'pg'

import { logStructured } from '../lib/logger.js'
import {
  violationAutoExpireEnabled,
  violationMergeSingleActiveInZone,
  violationReidClusterHammingMax,
  violationReidTemporalSec,
  violationZoneTypeDedupeSec,
} from '../config/violationEnv.js'
import { hammingU64Hex } from './violationDedupe.js'
import type { ViolationDto } from '../../../shared/dto.js'

export type ZoneSessionPeer = {
  id: string
  identity_fingerprint: string | null
  owner_camera_id: string | null
  last_seen_at: string
  opened_at: string
  person_key: string
}

export type ViolationSessionState = 'ACTIVE' | 'UPDATED' | 'RESOLVED' | 'EXPIRED'

export type RecordDeltaInput = {
  sessionId: string
  zoneId: string
  /** Zones sharing dedupe_group_key (logical area); defaults to [zoneId]. */
  logicalZoneIds: string[]
  dedupeGroupKey: string
  personKey: string
  cameraId: string | null
  deltaMissingPpe: string[]
  snapshotUrl: string
  confidence: number | null
  detectedAt: string | Date | null
  inferenceEventId: string
  identityFingerprint: string | null
}

export type RecordDeltaResult = {
  sessionId: string
  createdEvents: ViolationDto[]
  skippedTypes: string[]
  /** PPE type → canonical violation_event.id when suppressed as cross-camera duplicate. */
  duplicateOfEventId: Record<string, string>
  sessionState: ViolationSessionState
}

export type ZoneCanonicalEvent = {
  id: string
  session_id: string
  detected_at: string
  created_at: string
  snapshot_url: string
  confidence: number | null
  camera_id: string | null
}

function normalizePpeList(raw: string[]): string[] {
  const allowed = new Set(['helmet', 'vest', 'gloves', 'goggles', 'boots'])
  return [...new Set(raw.map((x) => x.trim().toLowerCase()).filter((x) => allowed.has(x)))].sort()
}

function personKeyFor(zoneId: string, trackId: string): string {
  return `${zoneId.trim()}:${trackId.trim()}`
}

export function parseSessionUuid(sessionId: string): string {
  const h = sessionId.trim().replace(/-/g, '').toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(h)) {
    throw new Error('session_id must be a UUID')
  }
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function idempotencyKeyFor(
  inferenceEventId: string,
  sessionId: string,
  violationType: string,
): string {
  return `${inferenceEventId.trim()}:${parseSessionUuid(sessionId)}:${violationType.trim().toLowerCase()}`
}

/** Pick an existing zone session for the same physical person (cross-camera). */
export function pickCrossCameraCanonicalSessionId(
  peers: ZoneSessionPeer[],
  incomingSessionId: string,
  incomingFp: string | null,
  incomingAt: Date | null,
): string | null {
  const reidMax = violationReidClusterHammingMax()
  const reidSec = violationReidTemporalSec()
  const mergeSingle = violationMergeSingleActiveInZone()
  const incomingMs = incomingAt?.getTime() ?? Date.now()

  const others = peers.filter((p) => p.id !== incomingSessionId)
  if (others.length === 0) return null

  if (mergeSingle && others.length === 1) {
    return others[0].id
  }

  let bestId: string | null = null
  let bestDist = 65

  for (const peer of others) {
    const peerMs = new Date(peer.last_seen_at).getTime()
    const withinTemporal = Math.abs(incomingMs - peerMs) <= reidSec * 1000

    if (!incomingFp || !peer.identity_fingerprint) continue
    const dist = hammingU64Hex(incomingFp, peer.identity_fingerprint)
    if (dist > reidMax || !withinTemporal) continue

    if (dist < bestDist) {
      bestDist = dist
      bestId = peer.id
    }
  }

  return bestId
}

/** Earliest active event for this PPE type across a logical zone scope. */
export async function findZoneCanonicalEventForType(
  client: Pool | PoolClient,
  zoneIds: string[],
  violationType: string,
  detectedAt: Date | null,
  windowSec: number = violationZoneTypeDedupeSec(),
): Promise<ZoneCanonicalEvent | null> {
  if (zoneIds.length === 0) return null
  const at = detectedAt ?? new Date()
  const { rows } = await client.query<ZoneCanonicalEvent>(
    `SELECT ve.id, ve.session_id, ve.detected_at::text, ve.created_at::text,
            ve.snapshot_url, ve.confidence, ve.camera_id
     FROM violation_event ve
     JOIN violation_session s ON s.id = ve.session_id
     JOIN zone z ON z.id = ve.zone_id AND z.is_active = true
     WHERE ve.zone_id = ANY($1::uuid[])
       AND ve.violation_type = $2
       AND s.state IN ('ACTIVE', 'UPDATED')
       AND ve.detected_at >= $3::timestamptz - ($4::double precision * INTERVAL '1 second')
       AND ve.detected_at <= $3::timestamptz + ($4::double precision * INTERVAL '1 second')
     ORDER BY ve.created_at ASC
     LIMIT 1`,
    [zoneIds, violationType, at, windowSec],
  )
  return rows[0] ?? null
}

export async function expireStaleSessionsForScope(
  client: Pool | PoolClient,
  input: { zoneIds: string[]; exitTimeoutSec: number },
): Promise<string[]> {
  if (!violationAutoExpireEnabled() || input.zoneIds.length === 0) return []
  const { rows } = await client.query<{ id: string }>(
    `UPDATE violation_session s
     SET state = 'EXPIRED'
     WHERE s.zone_id = ANY($1::uuid[])
       AND s.state IN ('ACTIVE', 'UPDATED')
       AND s.resolved_at IS NULL
       AND s.last_seen_at < NOW() - ($2::double precision * INTERVAL '1 second')
     RETURNING s.id`,
    [input.zoneIds, input.exitTimeoutSec],
  )
  return rows.map((r) => r.id)
}

/** @deprecated Prefer expireStaleSessionsForScope with logical zone scope. */
export async function expireStaleSessions(
  client: Pool | PoolClient,
  input: { zoneId: string; exitTimeoutSec: number },
): Promise<string[]> {
  return expireStaleSessionsForScope(client, {
    zoneIds: [input.zoneId],
    exitTimeoutSec: input.exitTimeoutSec,
  })
}

export async function fetchViolationEventDto(
  client: Pool | PoolClient,
  eventRowId: string,
): Promise<ViolationDto | null> {
  const { rows } = await client.query<ViolationDto>(
    `SELECT ve.id, ve.camera_id, ve.zone_id, c.name AS camera_name, z.name AS zone_name,
            ARRAY[ve.violation_type]::text[] AS missing_ppe,
            ve.confidence, ve.detected_at::text, s.resolved_at::text,
            s.resolved_by::text AS resolved_by,
            ve.snapshot_url, s.video_url, s.thumbnail_url,
            s.canonical_inference_event_id AS event_id,
            COALESCE(s.snapshot_locked, false) AS snapshot_locked,
            s.identity_fingerprint,
            '[]'::jsonb AS identity_fp_anchors,
            s.last_seen_at::text AS last_seen_at
     FROM violation_event ve
     JOIN violation_session s ON s.id = ve.session_id
     LEFT JOIN camera c ON c.id = ve.camera_id
     LEFT JOIN zone z ON z.id = ve.zone_id
     WHERE ve.id = $1::uuid`,
    [eventRowId],
  )
  return rows[0] ?? null
}

/**
 * Persist only delta missing-PPE types for a session (immutable violation_event rows).
 * Idempotent on idempotency_key = {event_id}:{session_id}:{violation_type}.
 */
export async function recordSessionDeltas(
  client: Pool | PoolClient,
  input: RecordDeltaInput,
): Promise<RecordDeltaResult> {
  const sessionUuid = parseSessionUuid(input.sessionId)
  const zoneId = input.zoneId.trim()
  const scopeZoneIds =
    input.logicalZoneIds.length > 0 ? input.logicalZoneIds : [zoneId]
  const dedupeGroupKey = input.dedupeGroupKey.trim()
  const personKey = input.personKey.trim()
  const delta = normalizePpeList(input.deltaMissingPpe)
  const cameraId = input.cameraId?.trim() || null
  const detectedAt = input.detectedAt ?? null
  const inferenceEventId = input.inferenceEventId.trim()
  const fp = input.identityFingerprint?.trim().toLowerCase() || null
  const fpValue = fp && /^[0-9a-f]{16}$/.test(fp) ? fp : null

  if (!zoneId || !personKey) {
    throw new Error('zoneId and personKey are required')
  }
  if (delta.length === 0) {
    throw new Error('deltaMissingPpe must be non-empty')
  }
  if (!input.snapshotUrl?.trim()) {
    throw new Error('snapshotUrl is required')
  }

  await client.query('BEGIN')
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('vs_dedupe'), hashtext($1::text))`, [
    dedupeGroupKey || zoneId,
  ])

  const incomingAt =
    detectedAt instanceof Date ? detectedAt : detectedAt ? new Date(detectedAt) : new Date()

  const { rows: zonePeers } = await client.query<ZoneSessionPeer>(
    `SELECT s.id, s.identity_fingerprint, s.owner_camera_id, s.last_seen_at::text, s.opened_at::text, s.person_key
     FROM violation_session s
     INNER JOIN zone z ON z.id = s.zone_id AND z.is_active = true
     WHERE s.zone_id = ANY($1::uuid[]) AND s.state IN ('ACTIVE', 'UPDATED')
     ORDER BY s.opened_at ASC`,
    [scopeZoneIds],
  )

  const canonicalFromPeer = pickCrossCameraCanonicalSessionId(
    zonePeers,
    sessionUuid,
    fpValue,
    incomingAt,
  )
  const targetSessionId = canonicalFromPeer ?? sessionUuid

  const { rows: sessionZoneRows } = await client.query<{ zone_id: string }>(
    `SELECT zone_id::text AS zone_id FROM violation_session WHERE id = $1::uuid`,
    [targetSessionId],
  )
  const persistedZoneId = sessionZoneRows[0]?.zone_id ?? zoneId

  type SessionRow = {
    id: string
    state: ViolationSessionState
    owner_camera_id: string | null
    active_missing_ppe: string[]
  }

  const { rows: existing } = await client.query<SessionRow>(
    `SELECT id, state, owner_camera_id, active_missing_ppe
     FROM violation_session
     WHERE id = $1::uuid
     FOR UPDATE`,
    [targetSessionId],
  )

  let sessionState: ViolationSessionState = 'ACTIVE'
  let ownerCameraId: string | null = cameraId
  let activeMissing: string[] = []

  if (existing.length > 0) {
    const row = existing[0]
    sessionState = row.state
    ownerCameraId = row.owner_camera_id
    activeMissing = [...row.active_missing_ppe]

    if (row.state === 'EXPIRED' || row.state === 'RESOLVED') {
      await client.query('COMMIT')
      return {
        sessionId: targetSessionId,
        createdEvents: [],
        skippedTypes: delta,
        duplicateOfEventId: {},
        sessionState: row.state,
      }
    }

    if (ownerCameraId && cameraId && ownerCameraId !== cameraId) {
      const pendingFromObserver = delta.filter((t) => !activeSet.has(t))
      if (pendingFromObserver.length === 0) {
        await client.query(
          `UPDATE violation_session
           SET last_seen_at = GREATEST(last_seen_at, COALESCE($1::timestamptz, NOW())),
               state = CASE WHEN state = 'ACTIVE' THEN 'UPDATED' ELSE state END
           WHERE id = $2::uuid`,
          [detectedAt, targetSessionId],
        )
        await client.query('COMMIT')
        if (canonicalFromPeer) {
          logStructured('info', 'violation_session_cross_camera_observer', {
            zone_id: zoneId,
            canonical_session_id: targetSessionId,
            inference_session_id: sessionUuid,
            camera_id: cameraId,
            owner_camera_id: ownerCameraId,
          })
        }
        return {
          sessionId: targetSessionId,
          createdEvents: [],
          skippedTypes: delta,
          duplicateOfEventId: {},
          sessionState,
        }
      }
      logStructured('info', 'violation_session_cross_camera_observer_writes_pending', {
        zone_id: zoneId,
        canonical_session_id: targetSessionId,
        inference_session_id: sessionUuid,
        camera_id: cameraId,
        owner_camera_id: ownerCameraId,
        pending_types: pendingFromObserver,
      })
    }
    if (cameraId && !ownerCameraId) {
      await client.query(
        `UPDATE violation_session SET owner_camera_id = $1::uuid WHERE id = $2::uuid`,
        [cameraId, targetSessionId],
      )
      ownerCameraId = cameraId
    }
  } else if (targetSessionId === sessionUuid) {
    await client.query(
      `INSERT INTO violation_session (
         id, zone_id, person_key, owner_camera_id, state, active_missing_ppe,
         last_seen_at, opened_at, identity_fingerprint, canonical_inference_event_id
       )
       VALUES ($1::uuid, $2::uuid, $3, $4::uuid, 'ACTIVE', '{}'::text[], COALESCE($5::timestamptz, NOW()), NOW(), $6, $7)`,
      [sessionUuid, zoneId, personKey, cameraId, detectedAt, fpValue, inferenceEventId],
    )
  }

  const activeSet = new Set(activeMissing)
  const skipped: string[] = []
  const duplicateOfEventId: Record<string, string> = {}
  const created: ViolationDto[] = []
  const zoneDedupeSec = violationZoneTypeDedupeSec()

  for (const ppeType of delta) {
    if (activeSet.has(ppeType)) {
      skipped.push(ppeType)
      continue
    }

    const zoneCanon = await findZoneCanonicalEventForType(
      client,
      scopeZoneIds,
      ppeType,
      incomingAt,
      zoneDedupeSec,
    )
    if (zoneCanon && zoneCanon.session_id !== targetSessionId) {
      skipped.push(ppeType)
      duplicateOfEventId[ppeType] = zoneCanon.id
      activeSet.add(ppeType)
      logStructured('info', 'violation_event_zone_duplicate_suppressed', {
        zone_id: zoneId,
        violation_type: ppeType,
        canonical_event_id: zoneCanon.id,
        canonical_session_id: zoneCanon.session_id,
        inference_session_id: sessionUuid,
        target_session_id: targetSessionId,
        canonical_detected_at: zoneCanon.detected_at,
        canonical_camera_id: zoneCanon.camera_id,
        incoming_camera_id: cameraId,
      })
      continue
    }

    const idemKey = idempotencyKeyFor(inferenceEventId, targetSessionId, ppeType)
    const confNum = input.confidence ?? 0
    const snap = input.snapshotUrl.trim()

    const { rows: eventRows } = await client.query<{ id: string }>(
      `INSERT INTO violation_event (
         session_id, violation_type, zone_id, camera_id, snapshot_url, confidence,
         detected_at, idempotency_key
       )
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5, $6, COALESCE($7::timestamptz, NOW()), $8)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [targetSessionId, ppeType, persistedZoneId, cameraId, snap, confNum, detectedAt, idemKey],
    )

    if (eventRows.length === 0) {
      skipped.push(ppeType)
      activeSet.add(ppeType)
      continue
    }

    activeSet.add(ppeType)
    const dto = await fetchViolationEventDto(client, eventRows[0].id)
    if (dto) created.push(dto)
  }

  const newActive = [...activeSet].sort()
  await client.query(
    `UPDATE violation_session
     SET active_missing_ppe = $1::text[],
         last_seen_at = GREATEST(last_seen_at, COALESCE($2::timestamptz, NOW())),
         canonical_inference_event_id = COALESCE(canonical_inference_event_id, $3),
         state = CASE WHEN state IN ('ACTIVE', 'UPDATED') THEN 'UPDATED' ELSE state END
     WHERE id = $4::uuid`,
    [newActive, detectedAt, inferenceEventId, targetSessionId],
  )

  await client.query('COMMIT')

  if (canonicalFromPeer) {
    logStructured('info', 'violation_session_cross_camera_merged', {
      zone_id: zoneId,
      canonical_session_id: targetSessionId,
      inference_session_id: sessionUuid,
      identity_fingerprint: fpValue,
    })
  }

  if (skipped.length > 0) {
    logStructured('debug', 'violation_session_delta_skipped', {
      session_id: targetSessionId,
      zone_id: zoneId,
      person_key: personKey,
      skipped_types: skipped,
    })
  }

  return {
    sessionId: targetSessionId,
    createdEvents: created,
    skippedTypes: skipped,
    duplicateOfEventId,
    sessionState,
  }
}

export async function setViolationSessionSnapshotLock(
  client: Pool | PoolClient,
  eventRowId: string,
  locked: boolean,
): Promise<ViolationDto | null> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE violation_session s
     SET snapshot_locked = $1
     FROM violation_event ve
     WHERE ve.id = $2::uuid AND ve.session_id = s.id
     RETURNING ve.id AS id`,
    [locked, eventRowId],
  )
  if (!rows.length) return null
  return fetchViolationEventDto(client, rows[0].id)
}

/** Resolve the parent session for a violation_event row (manual dashboard review only). */
export async function reviewViolationEvent(
  client: Pool | PoolClient,
  eventRowId: string,
  resolvedByUserId: string,
): Promise<ViolationDto | null> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE violation_session s
     SET state = 'RESOLVED',
         resolved_at = NOW(),
         resolved_by = $2::uuid
     FROM violation_event ve
     WHERE ve.id = $1::uuid
       AND ve.session_id = s.id
       AND s.resolved_at IS NULL
     RETURNING ve.id AS id`,
    [eventRowId, resolvedByUserId],
  )
  if (!rows.length) return null
  return fetchViolationEventDto(client, rows[0].id)
}

export async function bulkReviewViolationEvents(
  client: Pool | PoolClient,
  eventRowIds: string[],
  resolvedByUserId: string,
): Promise<ViolationDto[]> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE violation_session s
     SET state = 'RESOLVED',
         resolved_at = NOW(),
         resolved_by = $2::uuid
     FROM violation_event ve
     WHERE ve.id = ANY($1::uuid[])
       AND ve.session_id = s.id
       AND s.resolved_at IS NULL
     RETURNING ve.id AS id`,
    [eventRowIds, resolvedByUserId],
  )
  const out: ViolationDto[] = []
  for (const row of rows) {
    const dto = await fetchViolationEventDto(client, row.id)
    if (dto) out.push(dto)
  }
  return out
}

export { personKeyFor }
