import type { Pool, PoolClient } from 'pg'

import type { ViolationDto } from '../../../shared/dto/violation.dto.js'
import {
  buildViolationEventListWhere,
  type ViolationListFilters,
} from './violationEventFilters.js'

const VIOLATION_EVENT_VIEW = `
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

export type ViolationListPage = {
  data: ViolationDto[]
  total: number
  page: number
  limit: number
}

export type ViolationAnalyticsDto = {
  days: number
  by_day: Array<{ date: string; day: string; violations: number }>
  by_ppe: Array<{ type: string; count: number }>
  summary: {
    total: number
    resolved: number
    unresolved: number
    compliance_rate: number
  }
}

export interface IViolationRepository {
  findLegacyViewById(db: Pool | PoolClient, id: string): Promise<ViolationDto | null>
  findEventViewById(db: Pool | PoolClient, id: string): Promise<ViolationDto | null>
  listEvents(db: Pool | PoolClient, filters: ViolationListFilters): Promise<ViolationListPage>
  analytics(db: Pool | PoolClient, days: number): Promise<ViolationAnalyticsDto>
  findResolutionState(
    db: Pool | PoolClient,
    id: string,
  ): Promise<{ resolved_at: string | null } | null>
  resolveLegacyIfOpen(
    db: Pool | PoolClient,
    id: string,
    resolvedBy: string,
  ): Promise<ViolationDto | null>
  setLegacySnapshotLock(
    db: Pool | PoolClient,
    id: string,
    locked: boolean,
  ): Promise<ViolationDto | null>
  bulkResolveLegacy(
    db: Pool | PoolClient,
    ids: string[],
    resolvedBy: string,
  ): Promise<ViolationDto[]>
  deleteLegacy(db: Pool | PoolClient, id: string): Promise<boolean>
}

export class ViolationRepository implements IViolationRepository {
  async findLegacyViewById(db: Pool | PoolClient, id: string): Promise<ViolationDto | null> {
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

  async findEventViewById(db: Pool | PoolClient, id: string): Promise<ViolationDto | null> {
    const { rows } = await db.query<ViolationDto>(
      `${VIOLATION_EVENT_VIEW}
       WHERE ve.id = $1::uuid`,
      [id],
    )
    return rows[0] ?? null
  }

  async listEvents(db: Pool | PoolClient, filters: ViolationListFilters): Promise<ViolationListPage> {
    const { where, params } = buildViolationEventListWhere(filters)
    const offset = (filters.page - 1) * filters.limit

    const { rows } = await db.query<ViolationDto>(
      `${VIOLATION_EVENT_VIEW}
       ${where}
       ORDER BY ve.detected_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, filters.limit, offset],
    )

    const { rows: countRows } = await db.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM violation_event ve
       JOIN violation_session s ON s.id = ve.session_id
       LEFT JOIN camera c ON c.id = ve.camera_id
       LEFT JOIN zone z ON z.id = ve.zone_id
       ${where}`,
      params,
    )

    return {
      data: rows,
      total: countRows[0]?.total ?? 0,
      page: filters.page,
      limit: filters.limit,
    }
  }

  async analytics(db: Pool | PoolClient, days: number): Promise<ViolationAnalyticsDto> {
    const { rows: seriesRows } = await db.query<{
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
      [days],
    )

    const { rows: ppeRows } = await db.query<{ ppe: string; cnt: string }>(
      `SELECT violation_type AS ppe, COUNT(*)::int AS cnt
       FROM violation_event
       WHERE (detected_at::date) >= (CURRENT_DATE - ($1::int - 1))
         AND (detected_at::date) <= CURRENT_DATE
       GROUP BY violation_type
       ORDER BY cnt DESC`,
      [days],
    )

    const { rows: sumRows } = await db.query<{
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
      [days],
    )

    const sum = sumRows[0] ?? { total: '0', resolved: '0', unresolved: '0' }
    const total = Number(sum.total)
    const resolved = Number(sum.resolved)
    const complianceRate =
      total === 0 ? 100 : Math.max(0, Math.min(100, Number(((resolved / total) * 100).toFixed(1))))

    return {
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
    }
  }

  async findResolutionState(
    db: Pool | PoolClient,
    id: string,
  ): Promise<{ resolved_at: string | null } | null> {
    const { rows } = await db.query<{ resolved_at: string | null }>(
      `SELECT resolved_at::text FROM violation WHERE id = $1::uuid
       UNION ALL
       SELECT s.resolved_at::text FROM violation_event ve
       JOIN violation_session s ON s.id = ve.session_id
       WHERE ve.id = $1::uuid
       LIMIT 1`,
      [id],
    )
    return rows[0] ?? null
  }

  async resolveLegacyIfOpen(
    db: Pool | PoolClient,
    id: string,
    resolvedBy: string,
  ): Promise<ViolationDto | null> {
    const { rows } = await db.query<ViolationDto>(
      `UPDATE violation
       SET resolved_at = NOW(),
           resolved_by = $1
       WHERE id = $2::uuid
         AND resolved_at IS NULL
       RETURNING *`,
      [resolvedBy, id],
    )
    return rows[0] ?? null
  }

  async setLegacySnapshotLock(
    db: Pool | PoolClient,
    id: string,
    locked: boolean,
  ): Promise<ViolationDto | null> {
    const { rows } = await db.query<ViolationDto>(
      `UPDATE violation
       SET snapshot_locked = $1
       WHERE id = $2::uuid
       RETURNING *`,
      [locked, id],
    )
    return rows[0] ?? null
  }

  async bulkResolveLegacy(
    db: Pool | PoolClient,
    ids: string[],
    resolvedBy: string,
  ): Promise<ViolationDto[]> {
    if (ids.length === 0) return []
    const { rows } = await db.query<ViolationDto>(
      `UPDATE violation
       SET resolved_at = NOW(),
           resolved_by = $1
       WHERE id = ANY($2::uuid[])
         AND resolved_at IS NULL
       RETURNING *`,
      [resolvedBy, ids],
    )
    return rows
  }

  async deleteLegacy(db: Pool | PoolClient, id: string): Promise<boolean> {
    const { rowCount } = await db.query(`DELETE FROM violation WHERE id = $1`, [id])
    return (rowCount ?? 0) > 0
  }
}

export const violationRepository = new ViolationRepository()
