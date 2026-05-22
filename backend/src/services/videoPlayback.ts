import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, stat, unlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const TTL_MS = 2 * 60 * 60 * 1000

type PlaybackEntry = {
  filePath: string
  expiresAt: number
}

const playbackById = new Map<string, PlaybackEntry>()

function pruneExpired(): void {
  const now = Date.now()
  for (const [id, entry] of playbackById) {
    if (entry.expiresAt <= now) {
      playbackById.delete(id)
      void unlink(entry.filePath).catch(() => undefined)
    }
  }
}

/** H.264/AAC MP4 for in-browser `<video>` playback (auth fetched as blob). */
export async function createWebPlaybackFromSource(sourcePath: string): Promise<string> {
  const dir = path.join(os.tmpdir(), 'ppe-video-playback')
  await mkdir(dir, { recursive: true })
  const outPath = path.join(dir, `${randomUUID()}.mp4`)

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        sourcePath,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        outPath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    )
    let stderr = ''
    proc.stderr.on('data', (c: Buffer) => {
      stderr += c.toString()
    })
    proc.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(stderr.trim() || 'ffmpeg preview transcode failed'))
    })
    proc.on('error', () => reject(new Error('ffmpeg not found')))
  })

  return outPath
}

export function registerPlayback(playbackId: string, filePath: string): void {
  pruneExpired()
  playbackById.set(playbackId, {
    filePath,
    expiresAt: Date.now() + TTL_MS,
  })
}

export async function openPlaybackReadStream(
  playbackId: string,
): Promise<{ stream: ReturnType<typeof createReadStream>; size: number } | null> {
  pruneExpired()
  const entry = playbackById.get(playbackId)
  if (!entry || entry.expiresAt <= Date.now()) return null
  try {
    const st = await stat(entry.filePath)
    return { stream: createReadStream(entry.filePath), size: st.size }
  } catch {
    playbackById.delete(playbackId)
    return null
  }
}

export function releasePlayback(playbackId: string): void {
  const entry = playbackById.get(playbackId)
  if (!entry) return
  playbackById.delete(playbackId)
  void unlink(entry.filePath).catch(() => undefined)
}

export function newPlaybackId(): string {
  return randomUUID()
}
