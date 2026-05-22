export type SampledFrame = {
  blob: Blob
  timestamp: string
  frameIndex: number
}

export type FrameIteratorOptions = {
  sampleFps: number
  maxFrames?: number
  onProgress?: (done: number, estimatedTotal: number) => void
}

const METADATA_TIMEOUT_MS = 30_000

function mediaErrorDetail(video: HTMLVideoElement): string {
  const code = video.error?.code
  if (code === MediaError.MEDIA_ERR_DECODE) {
    return 'codec not supported in this browser (try Server path or re-encode to H.264/AAC MP4)'
  }
  if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
    return 'format not supported in this browser'
  }
  return 'browser could not decode the file'
}

function attachHiddenVideo(video: HTMLVideoElement): () => void {
  video.muted = true
  video.playsInline = true
  video.setAttribute('playsinline', '')
  video.preload = 'metadata'
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none'
  host.appendChild(video)
  document.body.appendChild(host)
  return () => host.remove()
}

async function waitForVideoMetadata(video: HTMLVideoElement, url: string): Promise<void> {
  const detach = attachHiddenVideo(video)
  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        video.removeEventListener('loadedmetadata', onReady)
        video.removeEventListener('loadeddata', onReady)
        video.removeEventListener('error', onError)
        fn()
      }
      const onReady = () => finish(resolve)
      const onError = () =>
        finish(() => reject(new Error(`Could not read video metadata (${mediaErrorDetail(video)})`)))
      const timer = window.setTimeout(() => {
        finish(() => reject(new Error('Timed out reading video metadata')))
      }, METADATA_TIMEOUT_MS)

      video.addEventListener('loadedmetadata', onReady)
      video.addEventListener('loadeddata', onReady)
      video.addEventListener('error', onError)
      video.src = url
      video.load()
    })
  } finally {
    detach()
  }
}

/** Probe duration without loading all frames into memory. */
export async function probeVideoFileDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file)
  try {
    const video = document.createElement('video')
    await waitForVideoMetadata(video, url)
    const d = video.duration
    if (!Number.isFinite(d) || d <= 0) throw new Error('Video has no readable duration')
    return d
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function isBrowserVideoDecodeError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return (
    msg.includes('Could not read video metadata') ||
    msg.includes('Could not load video file') ||
    msg.includes('no readable duration') ||
    msg.includes('Timed out reading video metadata')
  )
}

/**
 * Progressive frame sampler — yields one frame at a time (no full-video buffer).
 */
export async function* iterateVideoFramesFromFile(
  file: File,
  options: FrameIteratorOptions,
): AsyncGenerator<SampledFrame> {
  const sampleFps = Math.max(0.25, Math.min(10, options.sampleFps))
  const maxFrames = options.maxFrames ?? 600
  const url = URL.createObjectURL(file)

  try {
    const video = document.createElement('video')
    video.preload = 'auto'
    const detach = attachHiddenVideo(video)
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false
        const finish = (fn: () => void) => {
          if (settled) return
          settled = true
          video.removeEventListener('loadedmetadata', onReady)
          video.removeEventListener('error', onError)
          fn()
        }
        const onReady = () => finish(resolve)
        const onError = () =>
          finish(() => reject(new Error(`Could not load video file (${mediaErrorDetail(video)})`)))
        video.addEventListener('loadedmetadata', onReady)
        video.addEventListener('error', onError)
        video.src = url
        video.load()
      })
    } finally {
      detach()
    }

    const duration = video.duration
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Video has no readable duration')
    }

    const interval = 1 / sampleFps
    const estimated = Math.min(maxFrames, Math.ceil(duration * sampleFps))
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not available')

    for (let i = 0; i < estimated; i++) {
      const t = Math.min(duration - 0.05, i * interval)
      await seekVideo(video, t)
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)
      const blob = await canvasToJpegBlob(canvas)
      const frame: SampledFrame = {
        blob,
        timestamp: new Date(Date.now() + i * 1000).toISOString(),
        frameIndex: i,
      }
      options.onProgress?.(i + 1, estimated)
      yield frame
      if (i + 1 >= maxFrames) break
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
      resolve()
    }
    const onError = () => {
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
      reject(new Error('Video seek failed'))
    }
    video.addEventListener('seeked', onSeeked)
    video.addEventListener('error', onError)
    video.currentTime = timeSec
  })
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG encode failed'))),
      'image/jpeg',
      quality,
    )
  })
}
