import crypto from 'node:crypto'

import type { InferenceDetectResponseDto, InferenceFinalizedEventDto } from '../../../shared/inferenceDto.js'
import {
  expandStartedEventsToViolationPosts,
  violationPostDedupeKey,
} from '../lib/violationIngest.js'

const REPORTED_CACHE_MAX = 4096
const PATCHED_CACHE_MAX = 4096
const SHADOW_MAP_MAX = 8192

function internalApiBaseUrl(): string {
  const explicit = process.env.BACKEND_INTERNAL_URL?.trim()
  if (explicit) return explicit.replace(/\/$/, '')
  const port = process.env.PORT?.trim() || '3000'
  return `http://127.0.0.1:${port}/api`
}

function internalHeaders(): Record<string, string> {
  const secret = process.env.PPE_INTERNAL_API_SECRET?.trim()
  if (!secret) throw new Error('PPE_INTERNAL_API_SECRET is not configured')
  return {
    'Content-Type': 'application/json',
    'X-PPE-Internal-Api-Secret': secret,
    'X-Request-Id': crypto.randomUUID(),
  }
}

/**
 * In-process reporter using the same HTTP paths as ingestion (POST /violations, PATCH media).
 * Does not modify violationController — mirrors inference_worker dedupe caches.
 */
export class ViolationIngestReporter {
  private readonly postedKeys = new Map<string, number>()
  private readonly patchedIds = new Map<string, number>()
  private readonly shadowToCanonical = new Map<string, string>()

  violationsPosted = 0
  violationsDeduped = 0
  mediaPatched = 0

  private reservePost(dedupeKey: string): boolean {
    if (this.postedKeys.has(dedupeKey)) return false
    this.postedKeys.set(dedupeKey, Date.now())
    while (this.postedKeys.size > REPORTED_CACHE_MAX) {
      const first = this.postedKeys.keys().next().value
      if (first) this.postedKeys.delete(first)
    }
    return true
  }

  private canonicalEventId(eventId: string): string {
    return this.shadowToCanonical.get(eventId) ?? eventId
  }

  private rememberShadow(shadowId: string, canonicalId: string): void {
    this.shadowToCanonical.set(shadowId, canonicalId)
    while (this.shadowToCanonical.size > SHADOW_MAP_MAX) {
      const first = this.shadowToCanonical.keys().next().value
      if (first) this.shadowToCanonical.delete(first)
    }
  }

  private markPatched(eventId: string): void {
    this.patchedIds.set(eventId, Date.now())
    while (this.patchedIds.size > PATCHED_CACHE_MAX) {
      const first = this.patchedIds.keys().next().value
      if (first) this.patchedIds.delete(first)
    }
  }

  async reportDetectResponse(
    cameraId: string,
    detect: InferenceDetectResponseDto,
  ): Promise<void> {
    await this.reportStartedEvents(cameraId, detect.started_events ?? [])
    await this.reportFinalizedEvents(detect.finalized_events ?? [])
  }

  async reportStartedEvents(
    cameraId: string,
    events: InferenceDetectResponseDto['started_events'],
  ): Promise<void> {
    const payloads = expandStartedEventsToViolationPosts(events, cameraId)
    const base = internalApiBaseUrl()

    for (const payload of payloads) {
      const label = payload.delta_missing_ppe[0]
      const dedupeKey = violationPostDedupeKey(
        payload.event_id,
        payload.session_id,
        label,
      )
      if (!this.reservePost(dedupeKey)) continue

      try {
        const res = await fetch(`${base}/violations`, {
          method: 'POST',
          headers: internalHeaders(),
          body: JSON.stringify(payload),
        })
        if (res.status === 201) {
          this.violationsPosted += 1
        } else if (res.status === 200) {
          this.violationsDeduped += 1
          const body = (await res.json()) as { canonical_event_id?: string }
          if (typeof body.canonical_event_id === 'string' && body.canonical_event_id.trim()) {
            this.rememberShadow(payload.event_id, body.canonical_event_id.trim())
          }
        } else {
          this.postedKeys.delete(dedupeKey)
        }
      } catch {
        this.postedKeys.delete(dedupeKey)
      }
    }
  }

  async reportFinalizedEvents(events: InferenceFinalizedEventDto[]): Promise<void> {
    const base = internalApiBaseUrl()

    for (const event of events) {
      const eventId = String(event.id ?? '').trim()
      if (!eventId) continue
      const canonical = this.canonicalEventId(eventId)
      if (this.patchedIds.has(canonical)) continue

      const videoUrl = event.video_url ?? null
      const thumbnailUrl = event.thumbnail_url ?? null
      const snapshotUrl = event.snapshot_url ?? null
      if (!videoUrl && !thumbnailUrl && !snapshotUrl) continue

      const patchBody: Record<string, string> = {}
      if (videoUrl) patchBody.video_url = videoUrl
      if (thumbnailUrl) patchBody.thumbnail_url = thumbnailUrl
      if (snapshotUrl) patchBody.snapshot_url = snapshotUrl

      try {
        const res = await fetch(`${base}/violations/by-event/${canonical}/media`, {
          method: 'PATCH',
          headers: internalHeaders(),
          body: JSON.stringify(patchBody),
        })
        if (res.status === 200 || res.status === 204) {
          this.markPatched(canonical)
          this.mediaPatched += 1
        } else if (res.status === 404) {
          this.markPatched(canonical)
        }
      } catch {
        /* continue */
      }
    }
  }
}
