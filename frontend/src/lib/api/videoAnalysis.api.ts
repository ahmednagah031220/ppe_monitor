import { apiRequest } from './request.js'
import type { InferenceDetectResponseDto } from '../inference/types'

export type ProcessFrameBody = {
  frame_b64: string
  frame_index: number
  camera_id: string
  zone_id: string | null
  required_ppe: string[]
  sample_fps: number
  confidence_threshold: number | null
  report_violations: boolean
  analysis_session_id: string
}

export type ProcessFrameResponse = {
  skipped: boolean
  detect: InferenceDetectResponseDto
  totals: {
    violations_posted: number
    violations_deduped: number
  }
}

export const videoAnalysisApi = {
  resetSession: (token: string, analysisSessionId: string) =>
    apiRequest<void>('/video/session/reset', {
      method: 'POST',
      token,
      body: { analysis_session_id: analysisSessionId },
    }),

  processFrame: (token: string, body: ProcessFrameBody) =>
    apiRequest<ProcessFrameResponse>('/video/process-frame', {
      method: 'POST',
      token,
      body,
    }),
}
