import { videoAnalysisApi } from '../api/videoAnalysis.api.js'
import { apiBaseUrl } from '../../config/runtimeEnv.js'
import { aggregateDetectResponses } from '../inference/aggregateResults'
import type { InferenceDetectResponseDto, OfflineVideoAnalysisResultDto } from '../inference/types'
import {
  isBrowserVideoDecodeError,
  iterateVideoFramesFromFile,
  probeVideoFileDuration,
} from './frameSampler'

export type OfflineAnalysisInput = {
  cameraId: string
  zoneId?: string | null
  requiredPpe: string[]
  confidenceThreshold?: number | null
  sampleFps: number
  reportViolations?: boolean
}

export type OfflineAnalysisProgress = {
  phase: 'probing' | 'sampling' | 'inference' | 'reporting' | 'done'
  framesProcessed: number
  estimatedTotal: number
  violationsPosted: number
  violationsDeduped: number
  skippedFrames: number
}

type ProcessFrameResponse = {
  frame_index: number
  skipped: boolean
  violations_posted: number
  violations_deduped: number
  detect: InferenceDetectResponseDto
  totals: {
    violations_posted: number
    violations_deduped: number
    media_patched: number
  }
}

function randomSessionId(): string {
  return crypto.randomUUID()
}

/**
 * Upload mode: browser frame sampling when possible; otherwise server ffmpeg (SSE).
 */
export async function analyzeUploadedVideoFile(
  file: File,
  input: OfflineAnalysisInput,
  token: string,
  onProgress?: (p: OfflineAnalysisProgress) => void,
  onPartial?: (partial: OfflineVideoAnalysisResultDto) => void,
): Promise<OfflineVideoAnalysisResultDto> {
  try {
    return await analyzeUploadedVideoInBrowser(file, input, token, onProgress, onPartial)
  } catch (err) {
    if (!isBrowserVideoDecodeError(err)) throw err
    return analyzeUploadedVideoViaServerUpload(file, input, token, onProgress, onPartial)
  }
}

/** Browser canvas sampling → POST /video/process-frame per frame. */
async function analyzeUploadedVideoInBrowser(
  file: File,
  input: OfflineAnalysisInput,
  token: string,
  onProgress?: (p: OfflineAnalysisProgress) => void,
  onPartial?: (partial: OfflineVideoAnalysisResultDto) => void,
): Promise<OfflineVideoAnalysisResultDto> {
  const sessionId = randomSessionId()
  await videoAnalysisApi.resetSession(token, sessionId).catch(() => undefined)

  onProgress?.({
    phase: 'probing',
    framesProcessed: 0,
    estimatedTotal: 1,
    violationsPosted: 0,
    violationsDeduped: 0,
    skippedFrames: 0,
  })

  const duration = await probeVideoFileDuration(file)
  const estimatedTotal = Math.min(600, Math.max(1, Math.ceil(duration * input.sampleFps)))

  const frameResults: InferenceDetectResponseDto[] = []
  let violationsPosted = 0
  let violationsDeduped = 0
  let skippedFrames = 0
  let framesProcessed = 0

  for await (const frame of iterateVideoFramesFromFile(file, {
    sampleFps: input.sampleFps,
    maxFrames: estimatedTotal,
    onProgress: (done, total) =>
      onProgress?.({
        phase: 'sampling',
        framesProcessed: done,
        estimatedTotal: total,
        violationsPosted,
        violationsDeduped,
        skippedFrames,
      }),
  })) {
    onProgress?.({
      phase: 'inference',
      framesProcessed,
      estimatedTotal,
      violationsPosted,
      violationsDeduped,
      skippedFrames,
    })

    const resp = await videoAnalysisApi.processFrame(token, {
      frame_b64: await blobToBase64(frame.blob),
      frame_index: frame.frameIndex,
      camera_id: input.cameraId,
      zone_id: input.zoneId ?? null,
      required_ppe: input.requiredPpe,
      sample_fps: input.sampleFps,
      confidence_threshold: input.confidenceThreshold ?? null,
      report_violations: input.reportViolations !== false,
      analysis_session_id: sessionId,
    })

    if (!resp.skipped) frameResults.push(resp.detect)
    else skippedFrames += 1
    violationsPosted = resp.totals.violations_posted
    violationsDeduped = resp.totals.violations_deduped
    framesProcessed += 1

    const partial = aggregateDetectResponses(frameResults, {
      cameraId: input.cameraId,
      zoneId: input.zoneId ?? null,
      requiredPpe: input.requiredPpe,
    })
    partial.frames_analyzed = framesProcessed
    onPartial?.(partial)

    onProgress?.({
      phase: 'inference',
      framesProcessed,
      estimatedTotal,
      violationsPosted,
      violationsDeduped,
      skippedFrames,
    })
  }

  onProgress?.({
    phase: 'done',
    framesProcessed,
    estimatedTotal,
    violationsPosted,
    violationsDeduped,
    skippedFrames,
  })

  return aggregateDetectResponses(frameResults, {
    cameraId: input.cameraId,
    zoneId: input.zoneId ?? null,
    requiredPpe: input.requiredPpe,
  })
}

export type StreamEvent =
  | { type: 'progress'; framesProcessed: number; estimatedTotal: number; violationsPosted: number; violationsDeduped: number; skippedFrames: number; phase: string }
  | { type: 'partial'; result: OfflineVideoAnalysisResultDto }
  | { type: 'complete'; result: OfflineVideoAnalysisResultDto }
  | { type: 'error'; error: string }

/** Upload fallback when the browser cannot decode the file (ffmpeg on server). */
export async function analyzeUploadedVideoViaServerUpload(
  file: File,
  input: OfflineAnalysisInput,
  token: string,
  onProgress?: (p: OfflineAnalysisProgress) => void,
  onPartial?: (partial: OfflineVideoAnalysisResultDto) => void,
): Promise<OfflineVideoAnalysisResultDto> {
  if (!apiBaseUrl) throw new Error('VITE_API_BASE_URL is not configured')

  onProgress?.({
    phase: 'probing',
    framesProcessed: 0,
    estimatedTotal: 1,
    violationsPosted: 0,
    violationsDeduped: 0,
    skippedFrames: 0,
  })

  const sessionId = randomSessionId()
  const params = new URLSearchParams({
    camera_id: input.cameraId,
    sample_fps: String(input.sampleFps),
    report_violations: input.reportViolations !== false ? 'true' : 'false',
    analysis_session_id: sessionId,
  })
  if (input.zoneId) params.set('zone_id', input.zoneId)
  if (input.requiredPpe.length) params.set('required_ppe', input.requiredPpe.join(','))
  if (input.confidenceThreshold != null) {
    params.set('confidence_threshold', String(input.confidenceThreshold))
  }

  const url = `${apiBaseUrl}/video/analyze/upload/stream?${params.toString()}`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'application/octet-stream',
      'X-Filename': file.name,
    },
    body: file,
  })

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `Server video analysis failed: ${res.status}`)
  }

  return readVideoAnalysisSse(res.body, onProgress, onPartial)
}

/** Server-path mode: SSE stream from backend. */
export async function analyzeVideoByServerPathStream(
  filePath: string,
  input: OfflineAnalysisInput,
  token: string,
  onEvent: (ev: StreamEvent) => void,
): Promise<OfflineVideoAnalysisResultDto> {
  if (!apiBaseUrl) throw new Error('VITE_API_BASE_URL is not configured')
  const url = `${apiBaseUrl}/video/analyze/stream`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      file_path: filePath,
      camera_id: input.cameraId,
      zone_id: input.zoneId ?? null,
      required_ppe: input.requiredPpe,
      sample_fps: input.sampleFps,
      confidence_threshold: input.confidenceThreshold ?? null,
      report_violations: input.reportViolations !== false,
      analysis_session_id: randomSessionId(),
    }),
  })

  if (!res.ok || !res.body) {
    throw new Error(`Stream analysis failed: ${res.status}`)
  }

  return readVideoAnalysisSse(res.body, undefined, undefined, onEvent)
}

async function readVideoAnalysisSse(
  body: ReadableStream<Uint8Array>,
  onProgress?: (p: OfflineAnalysisProgress) => void,
  onPartial?: (partial: OfflineVideoAnalysisResultDto) => void,
  onEvent?: (ev: StreamEvent) => void,
): Promise<OfflineVideoAnalysisResultDto> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finalResult: OfflineVideoAnalysisResultDto | null = null

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const payload = JSON.parse(line.slice(6)) as StreamEvent
      if (onEvent) {
        onEvent(payload)
        if (payload.type === 'complete') finalResult = payload.result
        if (payload.type === 'error') throw new Error(payload.error)
        continue
      }
      if (payload.type === 'progress') {
        onProgress?.({
          phase: payload.phase as OfflineAnalysisProgress['phase'],
          framesProcessed: payload.framesProcessed,
          estimatedTotal: payload.estimatedTotal,
          violationsPosted: payload.violationsPosted,
          violationsDeduped: payload.violationsDeduped,
          skippedFrames: payload.skippedFrames,
        })
      } else if (payload.type === 'partial') {
        onPartial?.(payload.result)
      } else if (payload.type === 'complete') {
        finalResult = payload.result
      } else if (payload.type === 'error') {
        throw new Error(payload.error)
      }
    }
  }

  if (!finalResult) throw new Error('Stream ended without complete result')
  return finalResult
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer()
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}
