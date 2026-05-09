import React, { useEffect, useState } from 'react'
import { Card, CardHeader, EmptyState, Tag, useToast } from '../../components/ui'
import { apiRequest, hasApiUrl } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { CameraDto } from '../../types'
import { useBreakpoint } from '../../lib/useBreakpoint'

export default function CamerasPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'
  const [cameras, setCameras] = useState<CameraDto[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      if (!hasApiUrl() || !token) {
        setLoadError('API is not configured')
        return
      }
      setLoading(true)
      try {
        const rows = await apiRequest<CameraDto[]>('/cameras', { token })
        setCameras(rows)
        setLoadError(null)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load cameras'
        setLoadError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [token, toast])

  const activeCount = cameras.filter((camera) => camera.status === 'active').length

  return (
    <div style={{ padding: isMobile ? '16px' : '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>Cameras</div>
          <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 3 }}>
            {loading ? 'Loading…' : `${activeCount}/${cameras.length} cameras online`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Tag>{activeCount} Active</Tag>
          <Tag>{cameras.length - activeCount} Inactive</Tag>
        </div>
      </div>

      {loadError && (
        <Card>
          <EmptyState icon="⚠️" title="Unable to load camera data" sub={loadError} />
        </Card>
      )}

      <Card style={{ overflow: 'hidden' }}>
        <CardHeader title="All Cameras" subtitle={`${cameras.length} registered`} />
        {cameras.length === 0 ? (
          <EmptyState icon="📷" title="No cameras available" sub="Camera rows will appear once backend data is available." />
        ) : (
          <div className="data-table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Name', 'Zone', 'RTSP URL', 'FPS', 'Status'].map((header) => (
                  <th key={header} style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-3)', textAlign: 'left', padding: '10px 22px', borderBottom: '0.5px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cameras.map((camera, index) => (
                <tr key={camera.id} style={{ borderBottom: index < cameras.length - 1 ? '0.5px solid var(--border)' : 'none' }}>
                  <td style={{ padding: '11px 22px', fontWeight: 600, fontSize: 13 }}>{camera.name}</td>
                  <td style={{ padding: '11px 22px', fontSize: 12, color: 'var(--text-2)' }}>{camera.zone_name ?? 'No zone'}</td>
                  <td style={{ padding: '11px 22px', fontSize: 10, color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>{camera.rtsp_url ?? '—'}</td>
                  <td style={{ padding: '11px 22px', fontSize: 12, color: 'var(--blue)', fontFamily: 'var(--font-mono)' }}>{camera.inference_fps}</td>
                  <td style={{ padding: '11px 22px', fontSize: 12 }}>{camera.status}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  )
}
