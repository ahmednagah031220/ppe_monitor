import { inferenceServiceUrl } from '../config/runtime.js'
import type { InferenceDetectResponseDto } from '../../../shared/inferenceDto.js'

export type DetectFrameParams = {
  cameraId: string
  timestamp: string
  requiredPpe: string[]
  zoneId: string | null
  confidenceThreshold: number | null
}

function detectTimeoutMs(): number {
  const raw = Number(process.env.VIDEO_DETECT_TIMEOUT_MS ?? 10_000)
  return Number.isFinite(raw) && raw > 0 ? raw : 10_000
}

function detectRetries(): number {
  const raw = Number(process.env.VIDEO_DETECT_RETRIES ?? 2)
  return Number.isFinite(raw) && raw >= 0 ? Math.min(5, Math.floor(raw)) : 2
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function postDetectFrameWithRetry(
  jpeg: Buffer,
  params: DetectFrameParams,
): Promise<InferenceDetectResponseDto> {
  const timeoutMs = detectTimeoutMs()
  const maxAttempts = 1 + detectRetries()
  let lastError: Error | null = null

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const form = new FormData()
      form.append(
        'frame',
        new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }),
        'frame.jpg',
      )
      form.append('camera_id', params.cameraId)
      form.append('timestamp', params.timestamp)
      form.append('required_ppe', params.requiredPpe.join(','))
      if (params.zoneId) form.append('zone_id', params.zoneId)
      if (params.confidenceThreshold != null) {
        form.append('confidence_threshold', String(params.confidenceThreshold))
      }

      const res = await fetch(`${inferenceServiceUrl()}/detect`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      })
      if (!res.ok) {
        const text = await res.text()
        throw new Error(`Inference ${res.status}: ${text.slice(0, 200)}`)
      }
      return (await res.json()) as InferenceDetectResponseDto
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (attempt < maxAttempts) await sleep(400 * attempt)
    } finally {
      clearTimeout(timer)
    }
  }

  throw lastError ?? new Error('Inference request failed')
}
