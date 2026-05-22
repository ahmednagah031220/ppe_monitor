/**
 * Canonical violation-ingest rules mirrored from ingestion/workers/inference_worker.py.
 * Lives under backend/src so tsx dev resolves runtime exports reliably.
 */

import type { InferenceStartedEventDto } from '../../../shared/inferenceDto.js'

export const PPE_NORMALIZATION_MAP: Record<string, string> = {
  no_helmet: 'helmet',
  no_vest: 'vest',
  no_gloves: 'gloves',
  no_goggles: 'goggles',
  no_boots: 'boots',
  no_safety_boots: 'boots',
}

export const ALLOWED_PPE = new Set(['helmet', 'vest', 'gloves', 'goggles', 'boots'])

export function normalizePpeLabel(value: string): string | null {
  const normalized = value.trim().toLowerCase()
  const mapped = PPE_NORMALIZATION_MAP[normalized] ?? normalized
  return ALLOWED_PPE.has(mapped) ? mapped : null
}

/** Same gate as inference_worker._report_started_events (per event, before per-label loop). */
export function isReportableStartedEvent(event: InferenceStartedEventDto): boolean {
  const eventId = String(event.id ?? '').trim()
  const sessionId = String(event.session_id ?? '').trim()
  const snapshotUrl = String(event.snapshot_url ?? '').trim()
  if (!eventId || !sessionId || !snapshotUrl) return false
  const delta = event.delta_missing_ppe
  return Array.isArray(delta) && delta.length > 0
}

export function violationPostDedupeKey(
  eventId: string,
  sessionId: string,
  normalizedLabel: string,
): string {
  return `${eventId}:${sessionId}:${normalizedLabel}`
}

export type ViolationPostPayload = {
  event_id: string
  session_id: string
  camera_id: string
  track_id: string | null
  delta_missing_ppe: string[]
  snapshot_url: string
  confidence: number
  detected_at: string
  identity_fingerprint?: string
}

/** Build one POST /violations body per delta label (ingestion shape). */
export function buildViolationPostPayload(
  event: InferenceStartedEventDto,
  cameraId: string,
  normalizedLabel: string,
): ViolationPostPayload | null {
  if (!isReportableStartedEvent(event)) return null
  const fp = String(event.identity_fingerprint ?? '').trim().toLowerCase()
  const payload: ViolationPostPayload = {
    event_id: event.id,
    session_id: event.session_id,
    camera_id: cameraId,
    track_id: String(event.track_id ?? '').trim() || null,
    delta_missing_ppe: [normalizedLabel],
    snapshot_url: event.snapshot_url,
    confidence: Math.round(Number(event.confidence ?? 0) * 1000) / 1000,
    detected_at: event.started_at,
  }
  if (fp.length === 16 && /^[0-9a-f]+$/.test(fp)) {
    payload.identity_fingerprint = fp
  }
  return payload
}

/** Expand started_events into POST payloads (one per normalized delta label). */
export function expandStartedEventsToViolationPosts(
  events: InferenceStartedEventDto[],
  cameraId: string,
): ViolationPostPayload[] {
  const out: ViolationPostPayload[] = []
  for (const event of events) {
    if (!isReportableStartedEvent(event)) continue
    const deltaRaw = event.delta_missing_ppe
    for (const label of deltaRaw) {
      const normalized = normalizePpeLabel(String(label))
      if (!normalized) continue
      const payload = buildViolationPostPayload(event, cameraId, normalized)
      if (payload) out.push(payload)
    }
  }
  return out
}
