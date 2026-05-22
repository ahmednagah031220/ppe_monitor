export type CameraStatus = 'active' | 'inactive' | 'error'

/** Ingestion-reported stream health (orthogonal to admin `status`). */
export type CameraConnectionStatus = 'connected' | 'disconnected' | 'unreachable' | 'unknown'

/** UI-facing combined state. */
export type CameraDisplayStatus = 'inactive' | 'connected' | 'disconnected' | 'error'

export type CameraDto = {
  id: string
  zone_id: string | null
  zone_name?: string | null
  name: string
  rtsp_url: string | null
  inference_fps: number
  detection_confidence: number | null
  status: CameraStatus
  connection_status?: CameraConnectionStatus
  connection_checked_at?: string | null
  connection_error?: string | null
  last_frame_at?: string | null
  display_status?: CameraDisplayStatus
  created_at?: string
}
