/**
 * Legacy demo/placeholder types (pre–shared/ migration).
 * TODO: migrate each export to shared/dto or frontend/src/models/ — see CURSOR_REFACTOR_RULES.md Step 6.
 */

// TODO: migrate to shared/models/
export type ViolationType = 'helmet_missing' | 'vest_missing' | 'gloves_missing'

// TODO: migrate to shared/models/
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

// TODO: migrate to shared/models/
export interface Worker {
  id: string
  name: string
  role: string
  department: string
  complianceScore: number
  violations: number
  avatar: string
}

// TODO: migrate to shared/models/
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

// TODO: migrate to shared/models/
export interface DetectionResult {
  person: boolean
  helmet: boolean
  vest: boolean
  gloves: boolean
  confidence: number
}

// TODO: migrate to shared/models/
export interface AnalyticsStat {
  day: string
  violations: number
  helmet: number
  vest: number
  gloves: number
  compliance: number
}

// TODO: migrate to shared/models/
export interface ZoneStat {
  zone: string
  workers: number
  compliance: number
  violations: number
  status: 'compliant' | 'at-risk' | 'critical'
}
