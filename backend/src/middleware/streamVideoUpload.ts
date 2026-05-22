import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import type { NextFunction, Request, Response } from 'express'

export type VideoUploadRequest = Request & { videoTempPath?: string }

function uploadMaxBytes(): number {
  const raw = Number(process.env.VIDEO_UPLOAD_MAX_BYTES ?? 524_288_000)
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 524_288_000
}

/** Stream raw request body to a temp file under os.tmpdir() (allowed for ffprobe/ffmpeg). */
export async function streamVideoUploadToTemp(
  req: VideoUploadRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const maxBytes = uploadMaxBytes()
  const dir = path.join(os.tmpdir(), 'ppe-video-upload')
  try {
    await mkdir(dir, { recursive: true })
    const rawName =
      typeof req.headers['x-filename'] === 'string' ? req.headers['x-filename'].trim() : 'upload.mp4'
    const safe = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.mp4'
    const tmpPath = path.join(dir, `${randomUUID()}-${safe}`)
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        const buf = chunk as Buffer
        const total = (limiter as Transform & { _bytes?: number })._bytes ?? 0
        const nextTotal = total + buf.length
        ;(limiter as Transform & { _bytes?: number })._bytes = nextTotal
        if (nextTotal > maxBytes) {
          cb(new Error(`Video upload exceeds limit (${maxBytes} bytes)`))
          return
        }
        cb(null, buf)
      },
    })
    await pipeline(req, limiter, createWriteStream(tmpPath))
    req.videoTempPath = tmpPath
    next()
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    res.status(400).json({ error: message })
  }
}
