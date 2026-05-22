import { spawn } from 'node:child_process'
import { once } from 'node:events'

const SOI = Buffer.from([0xff, 0xd8])
const EOI = Buffer.from([0xff, 0xd9])

/**
 * Stream JPEG frames from ffmpeg image2pipe (no full-disk extraction batch).
 */
export async function* streamMjpegFramesFromFile(
  videoPath: string,
  sampleFps: number,
): AsyncGenerator<Buffer> {
  const fps = Math.max(0.25, Math.min(10, sampleFps))
  const proc = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      videoPath,
      '-vf',
      `fps=${fps}`,
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )

  let stderr = ''
  proc.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString()
  })

  let carry = Buffer.alloc(0)

  const frameQueue: Buffer[] = []
  let done = false
  let failed: Error | null = null

  const onData = (chunk: Buffer) => {
    carry = Buffer.concat([carry, chunk])
    for (;;) {
      const start = carry.indexOf(SOI)
      if (start < 0) {
        carry = carry.subarray(Math.max(0, carry.length - 1))
        break
      }
      const end = carry.indexOf(EOI, start + 2)
      if (end < 0) break
      const frame = carry.subarray(start, end + 2)
      carry = carry.subarray(end + 2)
      frameQueue.push(frame)
    }
  }

  proc.stdout.on('data', onData)

  proc.on('close', (code) => {
    done = true
    if (code !== 0 && frameQueue.length === 0) {
      failed = new Error(stderr.trim() || `ffmpeg exited ${code}`)
    }
  })

  while (!done || frameQueue.length > 0) {
    if (failed) throw failed
    if (frameQueue.length > 0) {
      yield frameQueue.shift()!
      continue
    }
    await Promise.race([
      once(proc.stdout, 'data').then(() => undefined),
      once(proc, 'close').then(() => undefined),
      sleep(50),
    ])
  }

  if (failed) throw failed
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
