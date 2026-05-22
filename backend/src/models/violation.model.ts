/** Raw DB row — map to `ViolationDto` in controllers; do not expose directly. */
export interface ViolationSessionRow {
  id: string
  camera_id: string | null
  zone_id: string | null
  missing_ppe: string[]
  confidence: number | null
  detected_at: Date
  resolved_at: Date | null
  resolved_by: string | null
  snapshot_url: string
  video_url: string | null
  thumbnail_url: string | null
  event_id: string | null
  snapshot_locked: boolean
  identity_fingerprint: string | null
  last_seen_at: Date | null
}
