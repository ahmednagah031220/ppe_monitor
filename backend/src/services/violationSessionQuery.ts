import type { Pool, PoolClient } from 'pg'

import { violationZoneTypeDedupeSec } from '../config/violationEnv.js'
import type { ViolationDto } from '../../../shared/dto/violation.dto.js'

export type ZoneCanonicalEvent = {
  id: string
  session_id: string
  detected_at: string
  created_at: string
  snapshot_url: string
  confidence: number | null
  camera_id: string | null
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
