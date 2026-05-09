import { apiRequest } from './api'

export interface SystemStatus {
  db: { ok: boolean }
  inference: { ok: boolean }
  ingestion: { ok: boolean }
  cameras: { active_count: number }
  live_pipeline_ok: boolean
}

export async function fetchSystemStatus(token: string): Promise<SystemStatus> {
  return apiRequest<SystemStatus>('/system/status', { token })
}
