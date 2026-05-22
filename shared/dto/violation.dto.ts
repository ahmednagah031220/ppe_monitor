export type ViolationDto = {
  id: string
  camera_id: string | null
  zone_id: string | null
  camera_name: string | null
  zone_name: string | null
  missing_ppe: string[]
  confidence: number | null
  detected_at: string
  resolved_at: string | null
  resolved_by?: string | null
  snapshot_url: string
  video_url: string | null
  thumbnail_url: string | null
  event_id?: string | null
  snapshot_locked?: boolean
  identity_fingerprint?: string | null
  identity_fp_anchors?: string[]
  last_seen_at?: string
}
