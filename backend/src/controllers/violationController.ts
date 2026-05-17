import { Request, Response } from 'express'
import type { Pool, PoolClient } from 'pg'
import pool from '../config/db.js'
import { logStructured, serializeError } from '../lib/logger.js'
import { dispatchViolationWebhooks } from '../services/webhookDispatcher.js'
import { violationAutoExpireEnabled } from '../config/violationEnv.js'
import { canResolveViolations } from '../lib/violationAuth.js'
import { expireStaleOpenViolations } from '../services/violationPresence.js'
import {
  anchorSetForRow,
  mergeFingerprintAnchors,
  pickActiveIncidentMergeTarget,
  violationActiveExitTimeoutSec,
  violationClusterHammingMax,
  violationFingerprintAnchorsCap,
  violationLogDedupeEnabled,
  violationMergeSingleActiveInZone,
  violationReidClusterHammingMax,
  violationReidTemporalSec,
  violationSameCameraClusterHammingMax,
} from '../services/violationDedupe.js'
import { violationUseSessionEvents } from '../config/violationEnv.js'
import {
  bulkReviewViolationEvents,
  recordSessionDeltas,
  reviewViolationEvent,
  setViolationSessionSnapshotLock,
} from '../services/violationSession.js'
import { syncZoneActiveFromCameras } from '../services/zoneLifecycle.js'
import {
  CameraZoneError,
  personKeyForLogicalZone,
  resolveCameraZone,
  ZoneInactiveError,
} from '../services/zoneResolution.js'
import { broadcastViolationCreated, broadcastViolationUpdated } from '../realtime/ws.js'
import type { ViolationDto } from '../../../shared/dto.js'

function normalizeMissingPpeSlugs(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const out = [
    ...new Set(
      raw
        .map((x) => String(x).trim().toLowerCase())
        .filter(Boolean),
    ),
  ].sort()
  return out.length ? out : null
}

async function fetchViolationView(db: Pool | PoolClient, id: string) {
  const { rows } = await db.query<ViolationDto>(
    `SELECT v.*, c.name AS camera_name, z.name AS zone_name
     FROM violation v
     LEFT JOIN camera c ON c.id = v.camera_id
     LEFT JOIN zone z ON z.id = v.zone_id
     WHERE v.id = $1`,
    [id],
  )
  return rows[0] ?? null
}

export const createViolation = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      camera_id,
      zone_id,
      missing_ppe,
      delta_missing_ppe,
      track_id,
      session_id,
      snapshot_url,
      confidence,
      detected_at,
      event_id,
      identity_fingerprint,
    } = req.body

    const deltaSorted = normalizeMissingPpeSlugs(delta_missing_ppe)
    const missingSorted = normalizeMissingPpeSlugs(missing_ppe)
    if (typeof snapshot_url !== 'string' || snapshot_url.trim().length === 0) {
      res.status(400).json({ error: 'snapshot_url is required' })
      return
    }

    const eventIdValue = typeof event_id === 'string' && event_id.trim().length > 0 ? event_id : null
    const fpRaw = typeof identity_fingerprint === 'string' ? identity_fingerprint.trim().toLowerCase() : ''
    const fpValue = /^[0-9a-f]{16}$/.test(fpRaw) ? fpRaw : null

    const confNum =
      confidence === null || confidence === undefined
        ? null
        : Number.isFinite(Number(confidence))
          ? Number(confidence)
          : null

    const zoneIdStr = typeof zone_id === 'string' && zone_id.trim().length > 0 ? zone_id.trim() : null
    const trackIdStr = typeof track_id === 'string' && track_id.trim().length > 0 ? track_id.trim() : null
    const sessionIdStr =
      typeof session_id === 'string' && session_id.trim().length > 0 ? session_id.trim() : null
    const requestId = typeof req.requestId === 'string' ? req.requestId : undefined

    if (sessionIdStr && trackIdStr && eventIdValue && deltaSorted && violationUseSessionEvents()) {
      if (!camera_id || typeof camera_id !== 'string' || !camera_id.trim()) {
        res.status(400).json({ error: 'camera_id is required for session violation ingestion' })
        return
      }

      let resolvedZone
      try {
        await syncZoneActiveFromCameras(pool)
        resolvedZone = await resolveCameraZone(pool, camera_id.trim(), zoneIdStr)
      } catch (zoneErr: unknown) {
        if (zoneErr instanceof ZoneInactiveError) {
          res.status(403).json({ error: zoneErr.message, zone_id: zoneErr.zoneId })
          return
        }
        if (zoneErr instanceof CameraZoneError) {
          res.status(400).json({ error: zoneErr.message })
          return
        }
        throw zoneErr
      }

      const client = await pool.connect()
      try {
        let result
        try {
          result = await recordSessionDeltas(client, {
          sessionId: sessionIdStr,
          zoneId: resolvedZone.zoneId,
          logicalZoneIds: resolvedZone.logicalZoneIds,
          dedupeGroupKey: resolvedZone.dedupeGroupKey,
          personKey: personKeyForLogicalZone(resolvedZone.dedupeGroupKey, trackIdStr),
          cameraId: camera_id ?? null,
          deltaMissingPpe: deltaSorted,
          snapshotUrl: snapshot_url.trim(),
          confidence: confNum,
          detectedAt: detected_at ?? null,
          inferenceEventId: eventIdValue,
          identityFingerprint: fpValue,
          })
        } catch (sessionErr: unknown) {
          const msg = sessionErr instanceof Error ? sessionErr.message : String(sessionErr)
          if (msg.includes('session_id')) {
            res.status(400).json({ error: msg })
            return
          }
          throw sessionErr
        }

        for (const row of result.createdEvents) {
          void dispatchViolationWebhooks({
            violation_id: row.id,
            camera: row.camera_id ?? null,
            zone: row.zone_id ?? null,
            missing_ppe: row.missing_ppe,
            snapshot_url: row.snapshot_url ?? null,
            detected_at: row.detected_at,
          }).catch((error: unknown) => {
            logStructured('error', 'violation_webhook_dispatch_failed', {
              request_id: requestId,
              violation_id: row.id,
              ...serializeError(error),
            })
          })
          broadcastViolationCreated(row)
        }

        const allSkipped = result.createdEvents.length === 0
        if (allSkipped) {
          res.status(200).json({
            deduplicated: true,
            session_id: result.sessionId,
            events: [],
            skipped_types: result.skippedTypes,
            duplicate_of_event_id: result.duplicateOfEventId,
          })
          return
        }

        res.status(201).json({
          session_id: result.sessionId,
          events: result.createdEvents,
          violation: result.createdEvents[0],
          duplicate_of_event_id: result.duplicateOfEventId,
        })
        return
      } finally {
        client.release()
      }
    }

    if (!missingSorted) {
      res.status(400).json({ error: 'missing_ppe must be a non-empty array' })
      return
    }

    /** Zone-scoped violation persistence (legacy Hamming merge):
     * 1) Advisory lock (zone + missing_ppe) prevents duplicate INSERT races.
     * 2) Optional expireStaleOpenViolations when VIOLATION_AUTO_EXPIRE_ENABLED=1 (off in production).
     * 3) Candidates are unresolved rows with recent last_seen_at.
     * 4) pickActiveIncidentMergeTarget applies Hamming / same-camera / re-ID rules (re-ID off if multiple opens).
     * 5) Merge path updates last_seen_at + anchors; else INSERT new violation.
     */
    if (zoneIdStr) {
      const exitSec = violationActiveExitTimeoutSec()
      const clusterMax = violationClusterHammingMax()
      const sameCamMax = violationSameCameraClusterHammingMax()
      const reidTemporal = violationReidTemporalSec()
      const reidMax = violationReidClusterHammingMax()
      const mergeSingle = violationMergeSingleActiveInZone()
      const anchorsCap = violationFingerprintAnchorsCap()
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query(`SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))`, [
          zoneIdStr,
          missingSorted.join(','),
        ])

        if (violationAutoExpireEnabled()) {
          const expiredIds = await expireStaleOpenViolations(client, {
            zoneId: zoneIdStr,
            missingPpeSlugs: missingSorted,
            exitTimeoutSec: exitSec,
          })
          for (const expiredId of expiredIds) {
            const expiredView = await fetchViolationView(client, expiredId)
            if (expiredView) broadcastViolationUpdated(expiredView)
          }
        }

        type CandRow = {
          id: string
          event_id: string | null
          detected_at: string
          last_seen_at: string
          camera_id: string | null
          identity_fingerprint: string | null
          identity_fp_anchors: unknown
        }
        const { rows: candidates } = await client.query<CandRow>(
          `SELECT v.id, v.event_id, v.detected_at, v.last_seen_at, v.camera_id,
                  v.identity_fingerprint, v.identity_fp_anchors
           FROM violation v
           WHERE v.zone_id = $1::uuid
             AND v.missing_ppe = $2::text[]
             AND v.resolved_at IS NULL
             AND v.last_seen_at > NOW() - ($3::double precision * INTERVAL '1 second')
           ORDER BY v.detected_at ASC`,
          [zoneIdStr, missingSorted, exitSec],
        )

        if (mergeSingle && candidates.length > 1) {
          logStructured('warn', 'violation_dedupe_merge_single_multi_open', {
            request_id: requestId,
            zone_id: zoneIdStr,
            open_candidate_count: candidates.length,
            note:
              'VIOLATION_MERGE_SINGLE_ACTIVE_IN_ZONE only bypasses fingerprint when exactly one open row exists; with multiple opens, re-ID slack is disabled inside pickActiveIncidentMergeTarget.',
          })
        }

        const target = pickActiveIncidentMergeTarget(
          candidates,
          fpValue,
          clusterMax,
          sameCamMax,
          camera_id ?? null,
          detected_at ?? null,
          reidTemporal,
          reidMax,
          mergeSingle,
        )

        if (target) {
          const anchorList = anchorSetForRow(target.identity_fingerprint, target.identity_fp_anchors)
          const anchorMergeMax = Math.max(clusterMax, sameCamMax, reidMax)
          const mergedAnchors = mergeFingerprintAnchors(anchorList, fpValue, anchorsCap, anchorMergeMax)
          const snapTrim = snapshot_url.trim()

          await client.query(
            `UPDATE violation v
             SET last_seen_at = GREATEST(v.last_seen_at, COALESCE($1::timestamptz, NOW())),
                 confidence = GREATEST(COALESCE(v.confidence, 0)::float8, COALESCE($2::float8, 0)::float8),
                 snapshot_url = CASE
                   WHEN COALESCE($2::float8, 0) >= COALESCE(v.confidence, 0)::float8 THEN $3::text
                   ELSE v.snapshot_url
                 END,
                 identity_fp_anchors = $4::jsonb
             WHERE v.id = $5::uuid`,
            [detected_at ?? null, confNum ?? 0, snapTrim, JSON.stringify(mergedAnchors), target.id],
          )

          await client.query('COMMIT')

          const viewRow = (await fetchViolationView(client, target.id)) as ViolationDto
          broadcastViolationUpdated(viewRow)

          res.status(200).json({
            deduplicated: true,
            extended: true,
            canonical_event_id: target.event_id,
            violation: viewRow,
          })
          if (violationLogDedupeEnabled()) {
            logStructured('info', 'violation_dedupe_extended', {
              request_id: requestId,
              zone_id: zoneIdStr,
              camera_id: camera_id ?? null,
              target_violation_id: target.id,
              incoming_event_id: eventIdValue,
              canonical_event_id: target.event_id,
              identity_fingerprint_present: Boolean(fpValue),
              open_candidate_count: candidates.length,
              merge_single_active_zone: mergeSingle,
            })
          }
          return
        }

        const initialAnchorsJson = JSON.stringify(fpValue ? [fpValue] : [])
        const { rows } = await client.query<ViolationDto>(
          `INSERT INTO violation (
             camera_id, zone_id, missing_ppe, snapshot_url, confidence, detected_at, last_seen_at,
             event_id, identity_fingerprint, identity_fp_anchors
           )
           VALUES ($1, $2::uuid, $3::text[], $4, $5, COALESCE($6, NOW()), COALESCE($6, NOW()), $7, $8, $9::jsonb)
           ON CONFLICT (event_id) WHERE event_id IS NOT NULL
           DO UPDATE SET
             snapshot_url = COALESCE(EXCLUDED.snapshot_url, violation.snapshot_url)
           RETURNING *`,
          [
            camera_id ?? null,
            zoneIdStr,
            missingSorted,
            snapshot_url.trim(),
            confNum,
            detected_at ?? null,
            eventIdValue,
            fpValue,
            initialAnchorsJson,
          ],
        )

        await client.query('COMMIT')

        void dispatchViolationWebhooks({
          violation_id: rows[0].id,
          camera: rows[0].camera_id ?? null,
          zone: rows[0].zone_id ?? null,
          missing_ppe: rows[0].missing_ppe,
          snapshot_url: rows[0].snapshot_url ?? null,
          detected_at: rows[0].detected_at,
        }).catch((error: unknown) => {
          logStructured('error', 'violation_webhook_dispatch_failed', {
            request_id: requestId,
            violation_id: rows[0].id,
            ...serializeError(error),
          })
        })

        const viewRows = await fetchViolationView(client, rows[0].id)
        broadcastViolationCreated(viewRows ?? rows[0])
        res.status(201).json(viewRows ?? rows[0])
        return
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        throw e
      } finally {
        client.release()
      }
    }

    /**
     * No `zone_id`: legacy path — no advisory clustering. Duplicate rows are still suppressed by
     * `ON CONFLICT (event_id)` when inference sends the same `event_id`; fingerprint+time dedupe for
     * zoneless installs is intentionally limited compared to the zoned pipeline.
     */
    const initialAnchorsJsonNoZone = JSON.stringify(fpValue ? [fpValue] : [])
    const { rows } = await pool.query<ViolationDto>(
      `INSERT INTO violation (
         camera_id, zone_id, missing_ppe, snapshot_url, confidence, detected_at, last_seen_at,
         event_id, identity_fingerprint, identity_fp_anchors
       )
       VALUES ($1, $2, $3::text[], $4, $5, COALESCE($6, NOW()), COALESCE($6, NOW()), $7, $8, $9::jsonb)
       ON CONFLICT (event_id) WHERE event_id IS NOT NULL
       DO UPDATE SET
         snapshot_url = COALESCE(EXCLUDED.snapshot_url, violation.snapshot_url)
       RETURNING *`,
      [
        camera_id ?? null,
        zone_id ?? null,
        missingSorted,
        snapshot_url.trim(),
        confNum,
        detected_at ?? null,
        eventIdValue,
        fpValue,
        initialAnchorsJsonNoZone,
      ],
    )

    void dispatchViolationWebhooks({
      violation_id: rows[0].id,
      camera: rows[0].camera_id ?? null,
      zone: rows[0].zone_id ?? null,
      missing_ppe: rows[0].missing_ppe,
      snapshot_url: rows[0].snapshot_url ?? null,
      detected_at: rows[0].detected_at,
    }).catch((error: unknown) => {
      logStructured('error', 'violation_webhook_dispatch_failed', {
        request_id: requestId,
        violation_id: rows[0].id,
        ...serializeError(error),
      })
    })

    const viewRows = await fetchViolationView(pool, rows[0].id)
    broadcastViolationCreated(viewRows ?? rows[0])

    res.status(201).json(viewRows ?? rows[0])
  } catch (err: unknown) {
    if ((err as { code?: string }).code === '23503') {
      res.status(404).json({ error: 'Camera not found' })
      return
    }
    logStructured('error', 'violation_create_failed', {
      request_id: typeof req.requestId === 'string' ? req.requestId : undefined,
      ...serializeError(err),
    })
    res.status(500).json({ error: serializeError(err).err_message })
  }
}

export const updateViolationMedia = async (req: Request, res: Response): Promise<void> => {
  try {
    const eventIdParam = req.params.event_id
    const eventId = typeof eventIdParam === 'string' ? eventIdParam : ''
    if (eventId.trim().length === 0) {
      res.status(400).json({ error: 'event_id is required' })
      return
    }

    const { video_url, thumbnail_url, snapshot_url } = req.body ?? {}
    if (
      typeof video_url === 'undefined' &&
      typeof thumbnail_url === 'undefined' &&
      typeof snapshot_url === 'undefined'
    ) {
      res.status(400).json({ error: 'no media fields supplied' })
      return
    }

    const { rows: sessionRows } = await pool.query<{ id: string }>(
      `UPDATE violation_session
         SET video_url     = COALESCE($1, video_url),
             thumbnail_url = COALESCE($2, thumbnail_url)
       WHERE canonical_inference_event_id = $3
       RETURNING id`,
      [video_url ?? null, thumbnail_url ?? null, eventId],
    )

    if (sessionRows.length > 0) {
      const { rows: viewRows } = await pool.query<ViolationDto>(
        `SELECT ve.id, ve.camera_id, ve.zone_id, c.name AS camera_name, z.name AS zone_name,
                ARRAY[ve.violation_type]::text[] AS missing_ppe,
                ve.confidence, ve.detected_at::text, s.resolved_at::text,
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
         WHERE s.id = $1::uuid
         ORDER BY ve.detected_at DESC
         LIMIT 1`,
        [sessionRows[0].id],
      )
      if (viewRows[0]) {
        if (typeof snapshot_url === 'string' && snapshot_url.trim()) {
          await pool.query(
            `UPDATE violation_event SET snapshot_url = $1
             WHERE session_id = $2::uuid AND id = $3::uuid`,
            [snapshot_url.trim(), sessionRows[0].id, viewRows[0].id],
          )
          viewRows[0].snapshot_url = snapshot_url.trim()
        }
        broadcastViolationUpdated(viewRows[0])
        res.json(viewRows[0])
        return
      }
    }

    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
         SET video_url     = COALESCE($1, video_url),
             thumbnail_url = COALESCE($2, thumbnail_url),
             snapshot_url  = COALESCE($3, snapshot_url)
       WHERE event_id = $4
       RETURNING *`,
      [video_url ?? null, thumbnail_url ?? null, snapshot_url ?? null, eventId],
    )

    if (!rows.length) {
      res.status(404).json({ error: 'No violation matches this event_id' })
      return
    }

    const { rows: viewRows } = await pool.query<ViolationDto>(
      `SELECT v.*, c.name AS camera_name, z.name AS zone_name
       FROM violation v
       LEFT JOIN camera c ON c.id = v.camera_id
       LEFT JOIN zone z ON z.id = v.zone_id
       WHERE v.id = $1`,
      [rows[0].id],
    )
    const broadcastRow = viewRows[0] ?? rows[0]
    broadcastViolationUpdated(broadcastRow)

    res.json(broadcastRow)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

/**
 * Aggregated stats for dashboard / analytics: last N calendar days (1–90), server date boundaries.
 */
export const getViolationAnalytics = async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = Number(req.query.days ?? 7)
    const days = Math.min(90, Math.max(1, Number.isFinite(raw) ? raw : 7))

    const { rows: seriesRows } = await pool.query<{
      d: string
      day_label: string
      count: number
    }>(
      `WITH bounds AS (
         SELECT (CURRENT_DATE - ($1::int - 1))::date AS start_d, CURRENT_DATE::date AS end_d
       ),
       day_series AS (
         SELECT generate_series((SELECT start_d FROM bounds), (SELECT end_d FROM bounds), INTERVAL '1 day')::date AS d
       ),
       daily AS (
         SELECT detected_at::date AS d, COUNT(*)::int AS cnt
         FROM violation_event
         WHERE (detected_at::date) >= (SELECT start_d FROM bounds)
          AND (detected_at::date) <= (SELECT end_d FROM bounds)
         GROUP BY 1
       )
       SELECT day_series.d::text AS d,
              TRIM(TO_CHAR(day_series.d, 'Dy')) AS day_label,
              COALESCE(daily.cnt, 0)::int AS count
       FROM day_series
       LEFT JOIN daily ON daily.d = day_series.d
       ORDER BY day_series.d`,
      [days]
    )

    const { rows: ppeRows } = await pool.query<{ ppe: string; cnt: string }>(
      `SELECT violation_type AS ppe, COUNT(*)::int AS cnt
       FROM violation_event
       WHERE (detected_at::date) >= (CURRENT_DATE - ($1::int - 1))
         AND (detected_at::date) <= CURRENT_DATE
       GROUP BY violation_type
       ORDER BY cnt DESC`,
      [days]
    )

    const { rows: sumRows } = await pool.query<{
      total: string
      resolved: string
      unresolved: string
    }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE s.resolved_at IS NOT NULL)::int AS resolved,
         COUNT(*) FILTER (WHERE s.resolved_at IS NULL)::int AS unresolved
       FROM violation_event ve
       JOIN violation_session s ON s.id = ve.session_id
       WHERE (ve.detected_at::date) >= (CURRENT_DATE - ($1::int - 1))
         AND (ve.detected_at::date) <= CURRENT_DATE`,
      [days]
    )

    const sum = sumRows[0] ?? { total: '0', resolved: '0', unresolved: '0' }
    const total = Number(sum.total)
    const resolved = Number(sum.resolved)
    const complianceRate = total === 0 ? 100 : Math.max(0, Math.min(100, Number(((resolved / total) * 100).toFixed(1))))

    res.json({
      days,
      by_day: seriesRows.map((row) => ({
        date: row.d,
        day: row.day_label,
        violations: row.count,
      })),
      by_ppe: ppeRows.map((row) => ({ type: row.ppe, count: Number(row.cnt) })),
      summary: {
        total,
        resolved,
        unresolved: Number(sum.unresolved),
        compliance_rate: complianceRate,
      },
    })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

const VIOLATION_EVENT_SELECT = `
  SELECT ve.id, ve.camera_id, ve.zone_id, c.name AS camera_name, z.name AS zone_name,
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
  LEFT JOIN zone z ON z.id = ve.zone_id`

export const getViolations = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      camera_id,
      zone_id,
      missing_ppe,
      q,
      resolved,
      snapshot_locked,
      from,
      to,
      page = 1,
      limit = 20,
    } = req.query

    const conditions: string[] = []
    const params: unknown[] = []

    if (camera_id) {
      params.push(camera_id)
      conditions.push(`ve.camera_id = $${params.length}`)
    }
    if (zone_id) {
      params.push(zone_id)
      conditions.push(`ve.zone_id = $${params.length}`)
    }
    const allowedPpe = new Set(['helmet', 'vest', 'gloves', 'boots', 'goggles'])
    const missingPpeList = (Array.isArray(missing_ppe) ? missing_ppe : missing_ppe ? [missing_ppe] : [])
      .map((v) => String(v).trim().toLowerCase())
      .filter((v) => allowedPpe.has(v))
    if (missingPpeList.length > 0) {
      params.push(missingPpeList)
      conditions.push(`ve.violation_type = ANY($${params.length}::text[])`)
    }
    if (q) {
      const raw = String(q).trim()
      const like = `%${raw.toLowerCase()}%`
      const compactId = raw.replace(/-/g, '').toLowerCase()
      params.push(like)
      const likeIdx = params.length
      if (compactId.length >= 4 && /^[0-9a-f]+$/i.test(compactId)) {
        params.push(`%${compactId}%`)
        const compactIdx = params.length
        conditions.push(`(
          LOWER(ve.id::text) LIKE $${likeIdx}
          OR LOWER(REPLACE(ve.id::text, '-', '')) LIKE $${compactIdx}
          OR LOWER(COALESCE(c.name, '')) LIKE $${likeIdx}
          OR LOWER(COALESCE(z.name, '')) LIKE $${likeIdx}
          OR LOWER(ve.violation_type) LIKE $${likeIdx}
        )`)
      } else {
        conditions.push(`(
          LOWER(ve.id::text) LIKE $${likeIdx}
          OR LOWER(COALESCE(c.name, '')) LIKE $${likeIdx}
          OR LOWER(COALESCE(z.name, '')) LIKE $${likeIdx}
          OR LOWER(ve.violation_type) LIKE $${likeIdx}
        )`)
      }
    }
    if (typeof resolved !== 'undefined') {
      if (String(resolved) === 'true') {
        conditions.push('s.resolved_at IS NOT NULL')
      } else if (String(resolved) === 'false') {
        conditions.push('s.resolved_at IS NULL')
      }
    }
    if (typeof snapshot_locked !== 'undefined') {
      if (String(snapshot_locked) === 'true') {
        conditions.push('s.snapshot_locked = true')
      } else if (String(snapshot_locked) === 'false') {
        conditions.push('s.snapshot_locked = false')
      }
    }
    if (from) {
      params.push(from)
      conditions.push(`ve.detected_at >= $${params.length}`)
    }
    if (to) {
      params.push(to)
      conditions.push(`ve.detected_at <= $${params.length}`)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const limitValue = Math.max(1, Number(limit) || 20)
    const pageValue = Math.max(1, Number(page) || 1)
    const offsetValue = (pageValue - 1) * limitValue

    const { rows } = await pool.query<ViolationDto>(
      `${VIOLATION_EVENT_SELECT}
       ${where}
       ORDER BY ve.detected_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limitValue, offsetValue],
    )

    const { rows: countRows } = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM violation_event ve
       JOIN violation_session s ON s.id = ve.session_id
       LEFT JOIN camera c ON c.id = ve.camera_id
       LEFT JOIN zone z ON z.id = ve.zone_id
       ${where}`,
      params,
    )

    res.json({ data: rows, total: countRows[0]?.total ?? 0, page: pageValue, limit: limitValue })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const getViolationById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rows } = await pool.query<ViolationDto>(
      `${VIOLATION_EVENT_SELECT}
       WHERE ve.id = $1::uuid`,
      [req.params.id],
    )

    if (!rows.length) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.json(rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const updateViolation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body
    const violationId = String(req.params.id ?? '').trim()

    if (!req.user?.id || !canResolveViolations(req.user.role)) {
      res.status(403).json({ error: 'Only administrators or supervisors may resolve violations' })
      return
    }

    if (!['confirmed', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'status must be confirmed or dismissed' })
      return
    }

    const eventRow = await reviewViolationEvent(pool, violationId, req.user.id)
    if (eventRow) {
      logStructured('info', 'violation_manually_resolved', {
        violation_id: violationId,
        resolved_by: req.user.id,
        resolution_status: status,
        source: 'violation_event',
      })
      broadcastViolationUpdated(eventRow)
      res.json(eventRow)
      return
    }

    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
       SET resolved_at = NOW(),
           resolved_by = $1
       WHERE id = $2::uuid
         AND resolved_at IS NULL
       RETURNING *`,
      [req.user.id, violationId],
    )

    if (!rows.length) {
      const { rows: existing } = await pool.query<{ resolved_at: string | null }>(
        `SELECT resolved_at::text FROM violation WHERE id = $1::uuid
         UNION ALL
         SELECT s.resolved_at::text FROM violation_event ve
         JOIN violation_session s ON s.id = ve.session_id
         WHERE ve.id = $1::uuid
         LIMIT 1`,
        [violationId],
      )
      if (existing.length && existing[0].resolved_at) {
        res.status(409).json({ error: 'Violation is already resolved' })
        return
      }
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    logStructured('info', 'violation_manually_resolved', {
      violation_id: violationId,
      resolved_by: req.user.id,
      resolution_status: status,
      source: 'violation_legacy',
    })

    const viewRows = await fetchViolationView(pool, rows[0].id)
    const out = viewRows ?? rows[0]
    broadcastViolationUpdated(out)
    res.json(out)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const setViolationSnapshotLock = async (req: Request, res: Response): Promise<void> => {
  try {
    const { snapshot_locked } = req.body
    const violationId = String(req.params.id ?? '').trim()

    const eventRow = await setViolationSessionSnapshotLock(pool, violationId, Boolean(snapshot_locked))
    if (eventRow) {
      res.json(eventRow)
      return
    }

    const { rows } = await pool.query<ViolationDto>(
      `UPDATE violation
       SET snapshot_locked = $1
       WHERE id = $2::uuid
       RETURNING *`,
      [snapshot_locked, violationId],
    )
    if (!rows.length) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }
    const viewRows = await fetchViolationView(pool, rows[0].id)
    res.json(viewRows ?? rows[0])
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const bulkReviewViolations = async (req: Request, res: Response): Promise<void> => {
  try {
    const { ids, status } = req.body

    if (!req.user?.id || !canResolveViolations(req.user.role)) {
      res.status(403).json({ error: 'Only administrators or supervisors may resolve violations' })
      return
    }

    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: 'ids must be a non-empty array' })
      return
    }
    if (!['confirmed', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'status must be confirmed or dismissed' })
      return
    }

    const idList = ids as string[]
    const eventRows = await bulkReviewViolationEvents(pool, idList, req.user.id)
    for (const row of eventRows) {
      broadcastViolationUpdated(row)
    }
    const reviewedEventIds = new Set(eventRows.map((r) => r.id))
    const legacyIds = idList.filter((id) => !reviewedEventIds.has(id))

    let legacyRows: ViolationDto[] = []
    if (legacyIds.length > 0) {
      const { rows } = await pool.query<ViolationDto>(
        `UPDATE violation
         SET resolved_at = NOW(),
             resolved_by = $1
         WHERE id = ANY($2::uuid[])
           AND resolved_at IS NULL
         RETURNING *`,
        [req.user.id, legacyIds],
      )
      legacyRows = rows
    }

    if (eventRows.length > 0 || legacyRows.length > 0) {
      logStructured('info', 'violation_bulk_manually_resolved', {
        resolved_by: req.user.id,
        resolution_status: status,
        event_count: eventRows.length,
        legacy_count: legacyRows.length,
      })
    }

    res.json({ data: [...eventRows, ...legacyRows], updated: eventRows.length + legacyRows.length })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}

export const deleteViolation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM violation WHERE id = $1`,
      [req.params.id]
    )

    if (!rowCount) {
      res.status(404).json({ error: 'Violation not found' })
      return
    }

    res.status(204).send()
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
}
