import type {
  CameraDto as SharedCameraDto,
  LoginResponseDto as SharedLoginResponseDto,
  ManagedUserDto as SharedManagedUserDto,
  ViolationDto as SharedViolationDto,
  WebhookDto as SharedWebhookDto,
  ZoneDto as SharedZoneDto,
} from '../../../shared/dto'

export * from './legacy'

// ── New v4 API DTO types (derived from shared contracts) ─────
export type ZoneDto = SharedZoneDto & { created_at: string }

export type CameraDto = SharedCameraDto & {
  zone_name: string | null
  created_at: string
}

export type ViolationDto = SharedViolationDto & {
  snapshot_locked: boolean
  snapshot_expires_at: string | null
  resolved_by: string | null
}

export type ViolationUpdatedDto = Pick<
  ViolationDto,
  'id' | 'camera_id' | 'zone_id' | 'snapshot_url' | 'video_url' | 'event_id'
> & {
  thumbnail_url?: string | null
}

export type ManagedUserDto = SharedManagedUserDto

export type AlertWebhookDto = SharedWebhookDto

export type LoginResponseDto = SharedLoginResponseDto

export interface ViolationAnalyticsByDay {
  day: string
  violations: number
}

export interface ViolationAnalyticsByPpe {
  type: string
  count: number
}

export interface ViolationAnalytics {
  days?: number
  by_day: ViolationAnalyticsByDay[]
  by_ppe: ViolationAnalyticsByPpe[]
  summary: {
    total: number
    resolved: number
    unresolved?: number
    compliance_rate: number
  }
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  limit: number
}
