import { apiRequest } from './api'

export interface SystemStatus {
  db: { ok: boolean }
  inference: { ok: boolean }
  ingestion: { ok: boolean; pipeline_idle?: boolean }
  cameras: { active_count: number; connected_count?: number }
  live_pipeline_ok: boolean
  violation_dedupe?: {
    window_sec: number
    hamming_max: number
    active_exit_timeout_sec?: number
    cluster_hamming_max?: number
    same_camera_cluster_hamming_max?: number
    reid_temporal_sec?: number
    reid_cluster_hamming_max?: number
    merge_single_active_in_zone?: boolean
    fp_anchors_cap?: number
  }
}

export async function fetchSystemStatus(token: string): Promise<SystemStatus> {
  return apiRequest<SystemStatus>('/system/status', { token })
}
