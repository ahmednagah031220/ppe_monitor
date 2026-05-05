// ── Original v3 types (unchanged) ────────────────────────────
export type ViolationType = 'helmet_missing' | 'vest_missing' | 'gloves_missing'

export interface Camera {
  id: string
  name: string
  location: string
  status: 'online' | 'offline' | 'degraded'
  fps: number
  resolution: string
  zone: string
  lastSeen: string
}

export interface Worker {
  id: string
  name: string
  role: string
  department: string
  complianceScore: number
  violations: number
  avatar: string
}

export interface Violation {
  id: string
  camera_id: string
  camera_name: string
  worker_id: string | null
  worker_name: string | null
  violation_type: ViolationType
  image_url: string
  timestamp: string
  resolved: boolean
  zone: string
  confidence: number
}

export interface DetectionResult {
  person: boolean
  helmet: boolean
  vest: boolean
  gloves: boolean
  confidence: number
}

export interface AnalyticsStat {
  day: string
  violations: number
  helmet: number
  vest: number
  gloves: number
  compliance: number
}

export interface ZoneStat {
  zone: string
  workers: number
  compliance: number
  violations: number
  status: 'compliant' | 'at-risk' | 'critical'
}

// ── New v4 API DTO types ──────────────────────────────────────
export interface ZoneDto {
  id: string
  name: string
  description: string | null
  required_ppe: string[]
  is_active: boolean
  created_at: string
}

export interface CameraDto {
  id: string
  zone_id: string | null
  zone_name: string | null
  name: string
  rtsp_url: string | null
  inference_fps: number
  status: 'active' | 'inactive' | 'error'
  created_at: string
}

export interface ViolationDto {
  id: string
  camera_id: string | null
  camera_name: string | null
  zone_id: string | null
  zone_name: string | null
  missing_ppe: string[]
  snapshot_url: string | null
  snapshot_locked: boolean
  snapshot_expires_at: string | null
  confidence: number | null
  detected_at: string
  resolved_at: string | null
  resolved_by: string | null
}

export interface ManagedUserDto {
  id: string
  full_name: string
  email: string
  role: 'admin' | 'supervisor'
  is_active: boolean
  force_password_change: boolean
  created_at: string
}

export interface AlertWebhookDto {
  id: string
  name: string
  url: string
  secret: string | null
  is_active: boolean
  created_at: string
}

export interface LoginResponseDto {
  token: string
  user: ManagedUserDto
}

export interface ViolationAnalyticsByDay {
  day: string
  violations: number
}

export interface ViolationAnalyticsByPpe {
  ppe: string
  violations: number
}

export interface ViolationAnalytics {
  by_day: ViolationAnalyticsByDay[]
  by_ppe: ViolationAnalyticsByPpe[]
  summary: {
    total: number
    resolved: number
    compliance_rate: number
  }
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  limit: number
}
