const ALLOWED_PPE = new Set(['helmet', 'vest', 'gloves', 'boots', 'goggles'])

export type ViolationListFilters = {
  cameraId?: string
  zoneId?: string
  missingPpe?: string[]
  search?: string
  resolved?: boolean
  snapshotLocked?: boolean
  from?: string
  to?: string
  page: number
  limit: number
}

export type ViolationListWhere = {
  where: string
  params: unknown[]
}

/** Build parameterized WHERE for violation_event list/count queries. */
export function buildViolationEventListWhere(filters: ViolationListFilters): ViolationListWhere {
  const conditions: string[] = []
  const params: unknown[] = []

  if (filters.cameraId) {
    params.push(filters.cameraId)
    conditions.push(`ve.camera_id = $${params.length}`)
  }
  if (filters.zoneId) {
    params.push(filters.zoneId)
    conditions.push(`ve.zone_id = $${params.length}`)
  }
  if (filters.missingPpe && filters.missingPpe.length > 0) {
    params.push(filters.missingPpe)
    conditions.push(`ve.violation_type = ANY($${params.length}::text[])`)
  }
  if (filters.search) {
    const raw = filters.search.trim()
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
  if (typeof filters.resolved === 'boolean') {
    if (filters.resolved) {
      conditions.push('s.resolved_at IS NOT NULL')
    } else {
      conditions.push('s.resolved_at IS NULL')
    }
  }
  if (typeof filters.snapshotLocked === 'boolean') {
    conditions.push(filters.snapshotLocked ? 's.snapshot_locked = true' : 's.snapshot_locked = false')
  }
  if (filters.from) {
    params.push(filters.from)
    conditions.push(`ve.detected_at >= $${params.length}`)
  }
  if (filters.to) {
    params.push(filters.to)
    conditions.push(`ve.detected_at <= $${params.length}`)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  return { where, params }
}

export function normalizeMissingPpeQuery(raw: unknown): string[] {
  const list = (Array.isArray(raw) ? raw : raw ? [raw] : [])
    .map((v) => String(v).trim().toLowerCase())
    .filter((v) => ALLOWED_PPE.has(v))
  return list
}

export function parseViolationListFilters(query: Record<string, unknown>): ViolationListFilters {
  const page = Math.max(1, Number(query.page) || 1)
  const limit = Math.max(1, Number(query.limit) || 20)

  let resolved: boolean | undefined
  if (typeof query.resolved !== 'undefined') {
    resolved = String(query.resolved) === 'true'
  }

  let snapshotLocked: boolean | undefined
  if (typeof query.snapshot_locked !== 'undefined') {
    snapshotLocked = String(query.snapshot_locked) === 'true'
  }

  return {
    cameraId: query.camera_id ? String(query.camera_id) : undefined,
    zoneId: query.zone_id ? String(query.zone_id) : undefined,
    missingPpe: normalizeMissingPpeQuery(query.missing_ppe),
    search: query.q ? String(query.q) : undefined,
    resolved,
    snapshotLocked,
    from: query.from ? String(query.from) : undefined,
    to: query.to ? String(query.to) : undefined,
    page,
    limit,
  }
}
