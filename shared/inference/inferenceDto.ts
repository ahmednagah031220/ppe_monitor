/**
 * Mirrors inference service `POST /detect` response (FastAPI DetectResponse).
 * Shared by frontend offline analysis and backend video-file proxy.
 */

export type InferenceDetectionDto = {
  person_id: string
  bbox: number[]
  ppe_status: Record<string, boolean>
  violation: boolean
  missing_ppe: string[]
  confidence: number
}

export type InferenceStartedEventDto = {
  id: string
  camera_id: string
  track_id: string
  session_id: string
  started_at: string
  missing_ppe: string[]
  delta_missing_ppe: string[]
  confidence: number
  snapshot_url: string
  identity_fingerprint?: string
}

export type InferenceFinalizedEventDto = {
  id: string
  camera_id: string
  track_id: string
  started_at: string
  ended_at: string
  missing_ppe: string[]
  confidence: number
  snapshot_url?: string | null
  video_url?: string | null
  thumbnail_url?: string | null
}

export type InferenceDetectResponseDto = {
  camera_id: string
  timestamp: string
  model_version: string
  detections: InferenceDetectionDto[]
  snapshot_url?: string | null
  started_events: InferenceStartedEventDto[]
  finalized_events: InferenceFinalizedEventDto[]
}

/** Aggregated result from multi-frame offline analysis. */
export type OfflineVideoAnalysisResultDto = {
  camera_id: string
  zone_id: string | null
  required_ppe: string[]
  frames_analyzed: number
  model_version: string | null
  detections: InferenceDetectionDto[]
  started_events: InferenceStartedEventDto[]
  finalized_events: InferenceFinalizedEventDto[]
  frame_results: InferenceDetectResponseDto[]
  /** Server-generated H.264 preview; fetch via GET /api/video/playback/:id with auth. */
  playback_id?: string | null
}
