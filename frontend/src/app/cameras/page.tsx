import React, { useState, useEffect } from 'react'
import { Card, CardHeader, Badge, Btn, Tag, StatusDot } from '../../components/ui'
import { cameras } from '../../lib/data'
import { statusColor, statusDim, statusLabel } from '../../lib/utils'

// Simulated live FPS counter
function useFPS(baseFps: number, status: string) {
  const [fps, setFps] = useState(baseFps)
  useEffect(() => {
    if (status !== 'online') return
    const t = setInterval(() => {
      setFps(Math.round(baseFps + (Math.random() - 0.5) * 4))
    }, 2000)
    return () => clearInterval(t)
  }, [baseFps, status])
  return fps
}

function CameraCard({ cam }: { cam: typeof cameras[0] }) {
  const liveFps = useFPS(cam.fps, cam.status)
  const isOnline = cam.status === 'online'
  const isOffline = cam.status === 'offline'

  return (
    <Card style={{ overflow: 'hidden' }}>
      {/* Camera preview placeholder */}
      <div style={{
        height: 160, background: isOffline ? 'var(--bg-input)' : 'var(--bg-surface)',
        position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderBottom: '0.5px solid var(--border)',
      }}>
        {isOffline ? (
          <div style={{ textAlign: 'center', color: 'var(--text-3)' }}>
            <div style={{ fontSize: 28, marginBottom: 6 }}>📷</div>
            <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}>OFFLINE</div>
          </div>
        ) : (
          <>
            {/* Simulated camera grid overlay */}
            <div style={{ position: 'absolute', inset: 0, opacity: 0.05 }}
              dangerouslySetInnerHTML={{ __html: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                <defs><pattern id="g${cam.id}" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="white" stroke-width="0.5"/>
                </pattern></defs>
                <rect width="100%" height="100%" fill="url(#g${cam.id})"/>
              </svg>` }}
            />
            {/* Simulated detection box */}
            <div style={{ position: 'absolute', width: 60, height: 90, border: `1.5px solid ${isOnline ? '#22c55e' : '#f59e0b'}`, borderRadius: 4, top: '30%', left: '35%', opacity: 0.7 }}>
              <div style={{ position: 'absolute', top: -16, left: 0, fontSize: 9, fontFamily: 'var(--font-mono)', color: isOnline ? '#22c55e' : '#f59e0b', whiteSpace: 'nowrap', background: 'var(--bg-base)', padding: '1px 4px', borderRadius: 2 }}>
                PERSON 0.94
              </div>
            </div>
            {/* Live badge */}
            <div style={{ position: 'absolute', top: 8, left: 10, display: 'flex', alignItems: 'center', gap: 5, background: 'rgba(0,0,0,0.6)', borderRadius: 5, padding: '3px 8px' }}>
              <StatusDot color={statusColor(cam.status)} pulse={isOnline} />
              <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#fff', fontWeight: 700 }}>
                {isOnline ? 'LIVE' : 'DEGRADED'}
              </span>
            </div>
            {/* FPS */}
            <div style={{ position: 'absolute', top: 8, right: 10, background: 'rgba(0,0,0,0.6)', borderRadius: 5, padding: '3px 8px', fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-2)' }}>
              {liveFps} fps
            </div>
            {/* Resolution */}
            <div style={{ position: 'absolute', bottom: 8, right: 10, background: 'rgba(0,0,0,0.6)', borderRadius: 5, padding: '3px 8px', fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--text-3)' }}>
              {cam.resolution}
            </div>
          </>
        )}
      </div>

      {/* Info */}
      <div style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{cam.name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{cam.location}</div>
          </div>
          <Badge color={statusColor(cam.status)} dimColor={statusDim(cam.status)} size="sm">{statusLabel(cam.status)}</Badge>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
          <Tag>{cam.id}</Tag>
          <Tag>{cam.zone}</Tag>
          <Tag color={isOnline ? 'var(--blue)' : 'var(--text-3)'}>{cam.resolution}</Tag>
        </div>

        <div style={{ borderTop: '0.5px solid var(--border)', paddingTop: 10, display: 'flex', gap: 8 }}>
          <div style={{ flex: 1, background: 'var(--bg-input)', borderRadius: 6, padding: '8px 10px', textAlign: 'center' }}>
            <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-mono)', color: isOffline ? 'var(--text-3)' : 'var(--green)' }}>{liveFps}</div>
            <div style={{ fontSize: 9, color: 'var(--text-3)', textTransform: 'uppercase' }}>FPS</div>
          </div>
          <div style={{ flex: 1, background: 'var(--bg-input)', borderRadius: 6, padding: '8px 10px', textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-2)' }}>{cam.lastSeen}</div>
            <div style={{ fontSize: 9, color: 'var(--text-3)', textTransform: 'uppercase' }}>Last Seen</div>
          </div>
        </div>

        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontFamily: 'var(--font-mono)', marginBottom: 4 }}>RTSP Stream</div>
          <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--blue)', background: 'var(--bg-input)', borderRadius: 6, padding: '6px 10px', wordBreak: 'break-all' }}>
            rtsp://192.168.1.{10 + parseInt(cam.id.replace('cam_', ''))}:554/stream
          </div>
        </div>
      </div>
    </Card>
  )
}

export default function CamerasPage() {
  const onlineCount = cameras.filter(c => c.status === 'online').length
  const offlineCount = cameras.filter(c => c.status === 'offline').length
  const degraded = cameras.filter(c => c.status === 'degraded').length

  return (
    <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header stats */}
      <div style={{ display: 'flex', gap: 12 }}>
        {[
          { label: 'Online', count: onlineCount, color: 'var(--green)', dim: 'var(--green-dim)' },
          { label: 'Degraded', count: degraded, color: 'var(--amber)', dim: 'var(--amber-dim)' },
          { label: 'Offline', count: offlineCount, color: 'var(--red)', dim: 'var(--red-dim)' },
          { label: 'Total', count: cameras.length, color: 'var(--text-2)', dim: 'var(--bg-card)' },
        ].map(s => (
          <Card key={s.label} style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
            <StatusDot color={s.color} pulse={s.label === 'Online'} />
            <div>
              <div style={{ fontSize: 20, fontWeight: 700, fontFamily: 'var(--font-mono)', color: s.color }}>{s.count}</div>
              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{s.label}</div>
            </div>
          </Card>
        ))}

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Btn>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
            Add Camera
          </Btn>
        </div>
      </div>

      {/* System info */}
      <Card style={{ padding: '14px 20px' }}>
        <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
          <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Ingestion Pipeline</div>
          {[
            { label: 'Protocol', val: 'RTSP / OpenCV' },
            { label: 'Frame Queue', val: 'Redis BullMQ' },
            { label: 'Inference', val: 'YOLOv8 · FastAPI' },
            { label: 'Avg Latency', val: '~180ms' },
            { label: 'Throughput', val: '6 streams' },
          ].map(i => (
            <div key={i.label} style={{ display: 'flex', flex: 1, flexDirection: 'column', gap: 2 }}>
              <div style={{ fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{i.label}</div>
              <div style={{ fontSize: 13, fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--blue)' }}>{i.val}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Camera grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 16 }}>
        {cameras.map(cam => <CameraCard key={cam.id} cam={cam} />)}
      </div>
    </div>
  )
}
