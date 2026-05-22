import React, { useEffect, useMemo, useState } from 'react'
import { Btn, Card, CardHeader, EmptyState, Tag, useToast } from '../../components/ui'
import { AnnotatedVideoPlayer } from '../../components/videoAnalysis/AnnotatedVideoPlayer'
import { InferenceResultsView } from '../../components/videoAnalysis/InferenceResultsView'
import { OfflinePipelineDiagram } from '../../components/videoAnalysis/OfflinePipelineDiagram'
import { hasApiUrl, zoneApi } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { OfflineVideoAnalysisResultDto } from '../../lib/inference/types'
import { fetchAuthedPlaybackBlobUrl } from '../../lib/videoAnalysis/playbackSrc'
import {
  analyzeUploadedVideoFile,
  analyzeVideoByServerPathStream,
  type OfflineAnalysisProgress,
} from '../../lib/videoAnalysis/runOfflineAnalysis'
import type { ZoneDto } from '../../types'
import { useBreakpoint } from '../../lib/useBreakpoint'

const OFFLINE_CAMERA_ID = '00000000-0000-4000-8003-000000000003'

type InputMode = 'upload' | 'path'

export default function VideoAnalysisPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'

  const [mode, setMode] = useState<InputMode>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [filePath, setFilePath] = useState('')
  const [zones, setZones] = useState<ZoneDto[]>([])
  const [zoneId, setZoneId] = useState('')
  const [sampleFps, setSampleFps] = useState('1')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<OfflineAnalysisProgress | null>(null)
  const [result, setResult] = useState<OfflineVideoAnalysisResultDto | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [playbackSrc, setPlaybackSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => {
    let activeBlob: string | null = null
    let cancelled = false

    async function resolve() {
      if (result?.playback_id && token) {
        try {
          const url = await fetchAuthedPlaybackBlobUrl(result.playback_id, token)
          if (cancelled) {
            URL.revokeObjectURL(url)
            return
          }
          activeBlob = url
          setPlaybackSrc(url)
          return
        } catch {
          /* fall through to local file */
        }
      }
      if (!cancelled) setPlaybackSrc(previewUrl)
    }

    void resolve()
    return () => {
      cancelled = true
      if (activeBlob) URL.revokeObjectURL(activeBlob)
    }
  }, [result?.playback_id, previewUrl, token])

  useEffect(() => {
    if (!hasApiUrl() || !token) return
    void zoneApi.list(token)
      .then((rows) => {
        setZones(rows)
        const active = rows.find((z) => z.is_active)
        if (active) setZoneId(active.id)
      })
      .catch(() => undefined)
  }, [token])

  const selectedZone = zones.find((z) => z.id === zoneId)
  const requiredPpe = selectedZone?.required_ppe?.length
    ? selectedZone.required_ppe
    : ['helmet', 'vest']

  const pct = useMemo(() => {
    if (!progress || progress.estimatedTotal <= 0) return 0
    return Math.min(100, Math.round((progress.framesProcessed / progress.estimatedTotal) * 100))
  }, [progress])

  const sampleFpsNum = Math.max(0.25, Math.min(10, parseFloat(sampleFps) || 1))
  const showAnnotatedPlayer =
    (mode === 'upload' || result?.playback_id) &&
    playbackSrc &&
    result &&
    result.frame_results.length > 0

  async function runAnalysis() {
    if (!token) {
      toast.error('Sign in required')
      return
    }
    const fps = Math.max(0.25, Math.min(10, parseFloat(sampleFps) || 1))
    setRunning(true)
    setResult(null)
    setProgress({
      phase: 'probing',
      framesProcessed: 0,
      estimatedTotal: 1,
      violationsPosted: 0,
      violationsDeduped: 0,
      skippedFrames: 0,
    })

    const input = {
      cameraId: OFFLINE_CAMERA_ID,
      zoneId: zoneId || null,
      requiredPpe,
      sampleFps: fps,
      reportViolations: true,
    }

    try {
      if (mode === 'upload') {
        if (!file) {
          toast.error('Choose a video file first')
          return
        }
        const analysis = await analyzeUploadedVideoFile(
          file,
          input,
          token,
          setProgress,
          (partial) => setResult(partial),
        )
        setResult(analysis)
        toast.success(
          `Done — ${analysis.frames_analyzed} frames. Open Violations to review logged events.`,
        )
      } else {
        if (!filePath.trim()) {
          toast.error('Enter a server file path')
          return
        }
        const analysis = await analyzeVideoByServerPathStream(
          filePath.trim(),
          input,
          token,
          (ev) => {
            if (ev.type === 'progress') {
              setProgress({
                phase: ev.phase as OfflineAnalysisProgress['phase'],
                framesProcessed: ev.framesProcessed,
                estimatedTotal: ev.estimatedTotal,
                violationsPosted: ev.violationsPosted,
                violationsDeduped: ev.violationsDeduped,
                skippedFrames: ev.skippedFrames,
              })
            } else if (ev.type === 'partial') {
              setResult(ev.result)
            } else if (ev.type === 'error') {
              throw new Error(ev.error)
            }
          },
        )
        setResult(analysis)
        toast.success(
          `Done — ${analysis.frames_analyzed} frames. Check Violations on the dashboard.`,
        )
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed'
      toast.error(message)
    } finally {
      setRunning(false)
    }
  }

  const progressLabel = progress
    ? `${progress.phase}: ${progress.framesProcessed}/${progress.estimatedTotal} frames · ${progress.violationsPosted} violations logged · ${progress.skippedFrames} skipped`
    : null

  return (
    <div
      className="page-inner-responsive"
      style={{
        padding: isMobile ? 16 : '24px 28px',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        maxWidth: '100%',
        overflowX: 'hidden',
      }}
    >
      <div>
        <div style={{ fontSize: isMobile ? 20 : 22, fontWeight: 800, letterSpacing: '-0.02em' }}>
          Video file analysis
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 4, maxWidth: 720 }}>
          Offline scan (separate from live CCTV). H.264 MP4 works in-browser; other formats
          (HEVC, MKV, etc.) are analyzed on the server via ffmpeg automatically. Violations use
          the same ingest rules as the ingestion worker.
        </div>
      </div>

      <OfflinePipelineDiagram />

      <Card>
        <CardHeader title="Input" subtitle="Upload or server path — streaming inference" />
        <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn
              size="sm"
              onClick={() => setMode('upload')}
              style={
                mode === 'upload'
                  ? { background: 'var(--blue-dim)', color: 'var(--blue)' }
                  : undefined
              }
            >
              Upload file
            </Btn>
            <Btn
              size="sm"
              onClick={() => setMode('path')}
              style={
                mode === 'path'
                  ? { background: 'var(--blue-dim)', color: 'var(--blue)' }
                  : undefined
              }
            >
              Server path
            </Btn>
          </div>

          {mode === 'upload' ? (
            <div>
              <input
                type="file"
                accept="video/*,.mp4,.mov,.avi,.mkv,.webm"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                style={{ fontSize: 13, maxWidth: '100%' }}
              />
              {file && (
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>
                  {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
                </div>
              )}
            </div>
          ) : (
            <div>
              <input
                type="text"
                value={filePath}
                onChange={(e) => setFilePath(e.target.value)}
                placeholder="/path/on/server/video.mp4"
                style={{
                  width: '100%',
                  maxWidth: 480,
                  padding: '10px 12px',
                  borderRadius: 'var(--r-sm)',
                  border: '0.5px solid var(--border)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-1)',
                  fontSize: 13,
                  fontFamily: 'var(--font-mono)',
                }}
              />
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
              gap: 12,
            }}
          >
            <label style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ color: 'var(--text-3)' }}>Zone (required PPE)</span>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--r-sm)',
                  border: '0.5px solid var(--border)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-1)',
                }}
              >
                <option value="">Default (helmet, vest)</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ color: 'var(--text-3)' }}>Sample FPS (max 10)</span>
              <input
                type="number"
                min={0.25}
                max={10}
                step={0.25}
                value={sampleFps}
                onChange={(e) => setSampleFps(e.target.value)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--r-sm)',
                  border: '0.5px solid var(--border)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-1)',
                }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Btn onClick={() => void runAnalysis()} disabled={running}>
              {running ? 'Analyzing…' : 'Run analysis'}
            </Btn>
            {running && progress && (
              <Tag color="var(--blue)">{pct}%</Tag>
            )}
          </div>

          {running && progress && (
            <div>
              <div
                style={{
                  height: 6,
                  borderRadius: 99,
                  background: 'var(--bg-hover)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    background: 'var(--blue)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 8 }}>{progressLabel}</div>
            </div>
          )}
        </div>
      </Card>

      {showAnnotatedPlayer && (
        <AnnotatedVideoPlayer
          videoSrc={playbackSrc}
          frameResults={result.frame_results}
          requiredPpe={result.required_ppe}
          sampleFps={sampleFpsNum}
        />
      )}

      {result && <InferenceResultsView result={result} />}

      {!result && !running && (
        <Card>
          <EmptyState
            icon="🎬"
            title="No results yet"
            sub="Results and violations update incrementally while the video is processed."
          />
        </Card>
      )}
    </div>
  )
}
