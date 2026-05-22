import fs from 'node:fs/promises'

import type {
  InferenceDetectResponseDto,
  OfflineVideoAnalysisResultDto,
} from '../../../shared/inferenceDto.js'
import { streamMjpegFramesFromFile } from './ffmpegMjpegStream.js'
import { ViolationIngestReporter } from './violationIngestReport.js'
import { postDetectFrameWithRetry } from './videoDetectClient.js'
import { resolveAllowedVideoPath } from './videoFileAnalysis.js'

export type VideoAnalysisInput = {
  cameraId: string
  zoneId: string | null
  requiredPpe: string[]
  sampleFps: number
  confidenceThreshold: number | null
  reportViolations: boolean
}

export type VideoAnalysisProgress = {
  framesProcessed: number
  estimatedTotal: number
  violationsPosted: number
  violationsDeduped: number
  skippedFrames: number
  phase: 'probing' | 'inference' | 'done'
}

export type ProcessFrameResult = {
  frameIndex: number
  detect: InferenceDetectResponseDto
  violationsPosted: number
  violationsDeduped: number
  skipped: boolean
}

function maxFramesCap(): number {
  const raw = Number(process.env.VIDEO_ANALYZE_MAX_FRAMES ?? 600)
  return Number.isFinite(raw) && raw > 0 ? Math.min(10_000, Math.floor(raw)) : 600
}

export async function probeDurationSec(videoPath: string): Promise<number> {
  const { spawn } = await import('node:child_process')
  return new Promise((resolve, reject) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        videoPath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    )
    let out = ''
    proc.stdout.on('data', (c: Buffer) => {
      out += c.toString()
    })
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error('ffprobe failed'))
        return
      }
      const d = parseFloat(out.trim())
      resolve(Number.isFinite(d) && d > 0 ? d : 60)
    })
    proc.on('error', () => reject(new Error('ffprobe not found')))
  })
}

export async function processSingleFrame(
  jpeg: Buffer,
  frameIndex: number,
  input: VideoAnalysisInput,
  reporter: ViolationIngestReporter,
  processedIndices: Set<number>,
): Promise<ProcessFrameResult> {
  if (processedIndices.has(frameIndex)) {
    return {
      frameIndex,
      detect: {
        camera_id: input.cameraId,
        timestamp: new Date().toISOString(),
        model_version: '',
        detections: [],
        started_events: [],
        finalized_events: [],
      },
      violationsPosted: 0,
      violationsDeduped: 0,
      skipped: true,
    }
  }
  processedIndices.add(frameIndex)

  const ts = new Date(Date.now() + frameIndex * 1000).toISOString()
  let detect: InferenceDetectResponseDto
  let skipped = false
  try {
    detect = await postDetectFrameWithRetry(jpeg, {
      cameraId: input.cameraId,
      timestamp: ts,
      requiredPpe: input.requiredPpe,
      zoneId: input.zoneId,
      confidenceThreshold: input.confidenceThreshold,
    })
  } catch {
    skipped = true
    detect = {
      camera_id: input.cameraId,
      timestamp: ts,
      model_version: '',
      detections: [],
      started_events: [],
      finalized_events: [],
    }
  }

  const postedBefore = reporter.violationsPosted
  const dedupedBefore = reporter.violationsDeduped
  if (input.reportViolations && !skipped) {
    await reporter.reportDetectResponse(input.cameraId, detect)
  }

  return {
    frameIndex,
    detect,
    violationsPosted: reporter.violationsPosted - postedBefore,
    violationsDeduped: reporter.violationsDeduped - dedupedBefore,
    skipped,
  }
}

export async function streamAnalyzeVideoFile(
  videoPath: string,
  input: VideoAnalysisInput,
  onProgress: (p: VideoAnalysisProgress) => void,
  onFrame?: (partial: OfflineVideoAnalysisResultDto) => void,
): Promise<OfflineVideoAnalysisResultDto> {
  const resolved = resolveAllowedVideoPath(videoPath)
  const duration = await probeDurationSec(resolved)
  const estimatedTotal = Math.min(
    maxFramesCap(),
    Math.max(1, Math.ceil(duration * input.sampleFps)),
  )

  onProgress({
    framesProcessed: 0,
    estimatedTotal,
    violationsPosted: 0,
    violationsDeduped: 0,
    skippedFrames: 0,
    phase: 'probing',
  })

  const reporter = new ViolationIngestReporter()
  const processedIndices = new Set<number>()
  const frameResults: InferenceDetectResponseDto[] = []
  const startedMap = new Map<string, InferenceDetectResponseDto['started_events'][0]>()
  const finalizedMap = new Map<string, InferenceDetectResponseDto['finalized_events'][0]>()
  const detections: OfflineVideoAnalysisResultDto['detections'] = []
  let modelVersion: string | null = null
  let skippedFrames = 0
  let frameIndex = 0

  onProgress({
    framesProcessed: 0,
    estimatedTotal,
    violationsPosted: 0,
    violationsDeduped: 0,
    skippedFrames: 0,
    phase: 'inference',
  })

  for await (const jpeg of streamMjpegFramesFromFile(resolved, input.sampleFps)) {
    if (frameIndex >= maxFramesCap()) break

    const result = await processSingleFrame(
      jpeg,
      frameIndex,
      input,
      reporter,
      processedIndices,
    )
    if (result.skipped) skippedFrames += 1
    else frameResults.push(result.detect)

    if (result.detect.model_version) modelVersion = result.detect.model_version
    detections.push(...result.detect.detections)
    for (const e of result.detect.started_events ?? []) startedMap.set(e.id, e)
    for (const e of result.detect.finalized_events ?? []) finalizedMap.set(e.id, e)

    frameIndex += 1
    const partial: OfflineVideoAnalysisResultDto = {
      camera_id: input.cameraId,
      zone_id: input.zoneId,
      required_ppe: input.requiredPpe,
      frames_analyzed: frameIndex,
      model_version: modelVersion,
      detections: [...detections],
      started_events: [...startedMap.values()],
      finalized_events: [...finalizedMap.values()],
      frame_results: [...frameResults],
    }
    onFrame?.(partial)
    onProgress({
      framesProcessed: frameIndex,
      estimatedTotal,
      violationsPosted: reporter.violationsPosted,
      violationsDeduped: reporter.violationsDeduped,
      skippedFrames,
      phase: 'inference',
    })
  }

  onProgress({
    framesProcessed: frameIndex,
    estimatedTotal,
    violationsPosted: reporter.violationsPosted,
    violationsDeduped: reporter.violationsDeduped,
    skippedFrames,
    phase: 'done',
  })

  return {
    camera_id: input.cameraId,
    zone_id: input.zoneId,
    required_ppe: input.requiredPpe,
    frames_analyzed: frameIndex,
    model_version: modelVersion,
    detections,
    started_events: [...startedMap.values()],
    finalized_events: [...finalizedMap.values()],
    frame_results: frameResults,
  }
}

export async function removeTempFileIfExists(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath)
  } catch {
    /* ignore */
  }
}
