import { inferenceDetectUrl } from '../../config/inferenceEnv'
import type { InferenceDetectResponseDto } from './types'

export type DetectFrameParams = {
  cameraId: string
  timestamp: string
  requiredPpe: string[]
  zoneId?: string | null
  confidenceThreshold?: number | null
}

export type DetectRetryOptions = {
  timeoutMs?: number
  retries?: number
}

const DEFAULT_TIMEOUT_MS = 10_000
const DEFAULT_RETRIES = 2

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

/**
 * Single-frame detect — same contract as ingestion → inference `POST /detect`.
 */
export async function postDetectFrame(
  jpegBlob: Blob,
  params: DetectFrameParams,
  retryOpts?: DetectRetryOptions,
): Promise<InferenceDetectResponseDto> {
  const timeoutMs = retryOpts?.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxAttempts = 1 + (retryOpts?.retries ?? DEFAULT_RETRIES)
  let lastError: Error | null = null

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const form = new FormData()
      form.append('frame', jpegBlob, 'frame.jpg')
      form.append('camera_id', params.cameraId)
      form.append('timestamp', params.timestamp)
      form.append('required_ppe', params.requiredPpe.join(','))
      if (params.zoneId) form.append('zone_id', params.zoneId)
      if (params.confidenceThreshold != null) {
        form.append('confidence_threshold', String(params.confidenceThreshold))
      }

      const res = await fetch(inferenceDetectUrl(), {
        method: 'POST',
        body: form,
        signal: controller.signal,
      })

      if (!res.ok) {
        let message = `Inference failed: ${res.status}`
        try {
          const body = (await res.json()) as { detail?: string }
          if (body.detail) message = body.detail
        } catch {
          /* ignore */
        }
        throw new Error(message)
      }

      return res.json() as Promise<InferenceDetectResponseDto>
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (attempt < maxAttempts) await sleep(400 * attempt)
    } finally {
      clearTimeout(timer)
    }
  }

  throw lastError ?? new Error('Inference request failed')
}
