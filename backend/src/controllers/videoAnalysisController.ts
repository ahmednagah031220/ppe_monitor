import { Request, Response } from 'express'

import type { VideoUploadRequest } from '../middleware/streamVideoUpload.js'
import { resolveAllowedVideoPath } from '../services/videoFileAnalysis.js'
import { ViolationIngestReporter } from '../services/violationIngestReport.js'
import {
  createWebPlaybackFromSource,
  newPlaybackId,
  openPlaybackReadStream,
  registerPlayback,
} from '../services/videoPlayback.js'
import {
  probeDurationSec,
  processSingleFrame,
  removeTempFileIfExists,
  streamAnalyzeVideoFile,
  type VideoAnalysisInput,
} from '../services/videoStreamAnalysis.js'

const OFFLINE_CAMERA_ID = '00000000-0000-4000-8003-000000000003'

const sessionReporters = new Map<string, ViolationIngestReporter>()
const sessionProcessed = new Map<string, Set<number>>()

function queryParam(
  query: Record<string, unknown>,
  key: string,
): string | undefined {
  const v = query[key]
  if (typeof v === 'string') return v
  if (Array.isArray(v) && typeof v[0] === 'string') return v[0]
  return undefined
}

function parseAnalysisInput(body: Record<string, unknown>): VideoAnalysisInput | null {
  const cameraId =
    typeof body.camera_id === 'string' && body.camera_id.trim()
      ? body.camera_id.trim()
      : OFFLINE_CAMERA_ID

  const zoneId =
    typeof body.zone_id === 'string' && body.zone_id.trim() ? body.zone_id.trim() : null

  const requiredRaw = body.required_ppe
  const requiredPpe = Array.isArray(requiredRaw)
    ? requiredRaw.map((p) => String(p).trim().toLowerCase()).filter(Boolean)
    : typeof requiredRaw === 'string'
      ? requiredRaw.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean)
      : ['helmet', 'vest']

  let sampleFps = Number(body.sample_fps ?? 1)
  if (!Number.isFinite(sampleFps) || sampleFps <= 0) sampleFps = 1
  sampleFps = Math.min(10, Math.max(0.25, sampleFps))

  let confidenceThreshold: number | null = null
  if (body.confidence_threshold != null && body.confidence_threshold !== '') {
    const parsed = Number(body.confidence_threshold)
    if (!Number.isFinite(parsed) || parsed < 0.05 || parsed > 1) return null
    confidenceThreshold = parsed
  }

  return {
    cameraId,
    zoneId,
    requiredPpe,
    sampleFps,
    confidenceThreshold,
    reportViolations: body.report_violations !== false,
  }
}

function sseWrite(res: Response, payload: unknown): void {
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
}

function sessionKey(req: Request, body?: Record<string, unknown>): string {
  const fromBody =
    typeof body?.analysis_session_id === 'string' ? body.analysis_session_id.trim() : ''
  if (fromBody) return fromBody
  const header = req.headers['x-analysis-session']
  if (typeof header === 'string' && header.trim()) return header.trim()
  return req.user?.id ?? 'anonymous'
}

/** SSE: uploaded file streamed to temp → ffmpeg frame extract (browser-incompatible codecs). */
export const postAnalyzeUploadStream = async (
  req: VideoUploadRequest,
  res: Response,
): Promise<void> => {
  const tmpPath = req.videoTempPath
  if (!tmpPath) {
    res.status(400).json({ error: 'No video uploaded' })
    return
  }

  const q = req.query as Record<string, unknown>
  const input = parseAnalysisInput({
    camera_id: queryParam(q, 'camera_id'),
    zone_id: queryParam(q, 'zone_id'),
    required_ppe: queryParam(q, 'required_ppe'),
    sample_fps: queryParam(q, 'sample_fps'),
    confidence_threshold: queryParam(q, 'confidence_threshold'),
    report_violations: queryParam(q, 'report_violations') !== 'false',
  })
  if (!input) {
    await removeTempFileIfExists(tmpPath)
    res.status(400).json({ error: 'Invalid analysis parameters' })
    return
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')

  const playbackId = queryParam(q, 'analysis_session_id')?.trim() || newPlaybackId()

  try {
    const result = await streamAnalyzeVideoFile(
      tmpPath,
      input,
      (progress) => sseWrite(res, { type: 'progress', ...progress }),
      (partial) => sseWrite(res, { type: 'partial', result: partial }),
    )
    try {
      const previewPath = await createWebPlaybackFromSource(tmpPath)
      registerPlayback(playbackId, previewPath)
      sseWrite(res, { type: 'complete', result: { ...result, playback_id: playbackId } })
    } catch {
      sseWrite(res, { type: 'complete', result })
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    sseWrite(res, { type: 'error', error: message })
  } finally {
    await removeTempFileIfExists(tmpPath)
  }
  res.end()
}

export const getVideoPlayback = async (req: Request, res: Response): Promise<void> => {
  const playbackId = typeof req.params.id === 'string' ? req.params.id.trim() : ''
  if (!playbackId) {
    res.status(400).json({ error: 'playback id required' })
    return
  }
  const opened = await openPlaybackReadStream(playbackId)
  if (!opened) {
    res.status(404).json({ error: 'Playback not found or expired' })
    return
  }
  res.setHeader('Content-Type', 'video/mp4')
  res.setHeader('Content-Length', String(opened.size))
  res.setHeader('Accept-Ranges', 'bytes')
  opened.stream.pipe(res)
}

/** SSE: server-path streaming analysis. */
export const postAnalyzeVideoStream = async (req: Request, res: Response): Promise<void> => {
  const filePath = typeof req.body?.file_path === 'string' ? req.body.file_path.trim() : ''
  if (!filePath) {
    res.status(400).json({ error: 'file_path is required' })
    return
  }

  const input = parseAnalysisInput((req.body ?? {}) as Record<string, unknown>)
  if (!input) {
    res.status(400).json({ error: 'Invalid analysis parameters' })
    return
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')

  const body = (req.body ?? {}) as Record<string, unknown>
  const playbackId =
    typeof body.analysis_session_id === 'string' && body.analysis_session_id.trim()
      ? body.analysis_session_id.trim()
      : newPlaybackId()
  const resolvedPath = resolveAllowedVideoPath(filePath)

  try {
    const result = await streamAnalyzeVideoFile(
      filePath,
      input,
      (progress) => sseWrite(res, { type: 'progress', ...progress }),
      (partial) => sseWrite(res, { type: 'partial', result: partial }),
    )
    try {
      const previewPath = await createWebPlaybackFromSource(resolvedPath)
      registerPlayback(playbackId, previewPath)
      sseWrite(res, { type: 'complete', result: { ...result, playback_id: playbackId } })
    } catch {
      sseWrite(res, { type: 'complete', result })
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    sseWrite(res, { type: 'error', error: message })
  }
  res.end()
}

/** Progressive upload: one frame (base64 JPEG) → detect + violation ingest. */
export const postProcessVideoFrame = async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const frameB64 = typeof body.frame_b64 === 'string' ? body.frame_b64.trim() : ''
  if (!frameB64) {
    res.status(400).json({ error: 'frame_b64 is required' })
    return
  }

  const input = parseAnalysisInput(body)
  if (!input) {
    res.status(400).json({ error: 'Invalid frame parameters' })
    return
  }

  const frameIndex = Number(body.frame_index ?? 0)
  const safeIndex = Number.isFinite(frameIndex) ? Math.floor(frameIndex) : 0

  const key = sessionKey(req, body)
  let reporter = sessionReporters.get(key)
  let processed = sessionProcessed.get(key)
  if (!reporter) {
    reporter = new ViolationIngestReporter()
    processed = new Set<number>()
    sessionReporters.set(key, reporter)
    sessionProcessed.set(key, processed)
  }

  const jpeg = Buffer.from(frameB64, 'base64')
  const result = await processSingleFrame(jpeg, safeIndex, input, reporter, processed!)

  res.json({
    frame_index: result.frameIndex,
    skipped: result.skipped,
    violations_posted: result.violationsPosted,
    violations_deduped: result.violationsDeduped,
    detect: result.detect,
    totals: {
      violations_posted: reporter.violationsPosted,
      violations_deduped: reporter.violationsDeduped,
      media_patched: reporter.mediaPatched,
    },
  })
}

export const postResetVideoAnalysisSession = async (req: Request, res: Response): Promise<void> => {
  const key = sessionKey(req, (req.body ?? {}) as Record<string, unknown>)
  sessionReporters.delete(key)
  sessionProcessed.delete(key)
  res.status(204).send()
}

/** Legacy sync server-path (small clips). */
export const postAnalyzeVideoFile = async (req: Request, res: Response): Promise<void> => {
  const filePath = typeof req.body?.file_path === 'string' ? req.body.file_path.trim() : ''
  if (!filePath) {
    res.status(400).json({ error: 'file_path is required' })
    return
  }
  const input = parseAnalysisInput((req.body ?? {}) as Record<string, unknown>)
  if (!input) {
    res.status(400).json({ error: 'Invalid analysis parameters' })
    return
  }
  try {
    const result = await streamAnalyzeVideoFile(filePath, input, () => undefined)
    res.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    const status = message.includes('not found') ? 404 : message.includes('outside') ? 403 : 500
    res.status(status).json({ error: message })
  }
}

export const postEstimateVideoFrames = async (req: Request, res: Response): Promise<void> => {
  const filePath = typeof req.body?.file_path === 'string' ? req.body.file_path.trim() : ''
  const durationSec = Number(req.body?.duration_sec)
  let sampleFps = Number(req.body?.sample_fps ?? 1)
  if (!Number.isFinite(sampleFps) || sampleFps <= 0) sampleFps = 1
  sampleFps = Math.min(10, Math.max(0.25, sampleFps))

  let duration = durationSec
  if (filePath) {
    try {
      duration = await probeDurationSec(resolveAllowedVideoPath(filePath))
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
      return
    }
  }

  if (!Number.isFinite(duration) || duration <= 0) {
    res.status(400).json({ error: 'duration_sec or valid file_path required' })
    return
  }

  const maxCap = Number(process.env.VIDEO_ANALYZE_MAX_FRAMES ?? 600)
  const cap = Number.isFinite(maxCap) && maxCap > 0 ? maxCap : 600
  const estimated = Math.min(cap, Math.max(1, Math.ceil(duration * sampleFps)))
  res.json({ duration_sec: duration, estimated_frames: estimated, sample_fps: sampleFps })
}
