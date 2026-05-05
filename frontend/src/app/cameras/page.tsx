import React, { useState, useEffect } from 'react'
import { Card, CardHeader, Badge, Btn, Tag, StatusDot, EmptyState, TextInput, SelectInput, useToast } from '../../components/ui'
import { cameras as mockCameras } from '../../lib/data'
import { statusColor, statusDim, statusLabel } from '../../lib/utils'
import { apiRequest, hasApiUrl } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { CameraDto, ZoneDto } from '../../types'
import { useBreakpoint } from '../../lib/useBreakpoint'

function useFPS(baseFps: number, status: string) {
  const [fps, setFps] = useState(baseFps)
  useEffect(() => {
    if (status !== 'online' && status !== 'active') return
    const t = setInterval(() => setFps(Math.round(baseFps + (Math.random() - 0.5) * 4)), 2000)
    return () => clearInterval(t)
  }, [baseFps, status])
  return fps
}

// Adapter: show both mock and API cameras with unified props
interface DisplayCamera {
  id: string; name: string; status: string; fps: number; zone: string | null
  rtsp_url?: string | null; location?: string; resolution?: string; lastSeen?: string
}

function CameraRow({ cam, isAdmin, onToggle, onRemove, onEdit }: {
  cam: DisplayCamera; isAdmin: boolean
  onToggle?: (id: string, s: string) => void; onRemove?: (id: string) => void; onEdit?: (id: string) => void
}) {
  const liveFps = useFPS(cam.fps, cam.status)
  const sc = statusColor(cam.status as any)
  const sd = statusDim(cam.status as any)
  return (
    <tr
      onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'}
      onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
      style={{ borderBottom: '0.5px solid var(--border)' }}
    >
      <td style={{ padding: '13px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: sd, border: `0.5px solid ${sc}44`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={sc} strokeWidth="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{cam.name}</div>
            {cam.rtsp_url && <div style={{ fontSize: 10, color: 'var(--text-3)', fontFamily: 'var(--font-mono)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cam.rtsp_url}</div>}
            {cam.location && <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{cam.location}{cam.resolution ? ` · ${cam.resolution}` : ''}</div>}
          </div>
        </div>
      </td>
      <td style={{ padding: '13px 22px' }}><Tag>{cam.zone ?? 'No zone'}</Tag></td>
      <td style={{ padding: '13px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StatusDot color={sc} pulse={cam.status === 'online' || cam.status === 'active'} />
          <Badge color={sc} dimColor={sd} size="sm">{statusLabel(cam.status as any)}</Badge>
        </div>
      </td>
      <td style={{ padding: '13px 22px', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--blue)' }}>
        {liveFps} fps
      </td>
      {cam.lastSeen && <td style={{ padding: '13px 22px', fontSize: 11, color: 'var(--text-3)' }}>{cam.lastSeen}</td>}
      {isAdmin && (
        <td style={{ padding: '13px 22px' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {onEdit && <Btn size="sm" onClick={() => onEdit(cam.id)}>Edit</Btn>}
            {onToggle && (
              <Btn size="sm" variant={cam.status === 'active' ? 'danger' : 'success'} onClick={() => onToggle(cam.id, cam.status)}>
                {cam.status === 'active' ? 'Disable' : 'Enable'}
              </Btn>
            )}
            {onRemove && <Btn size="sm" variant="danger" onClick={() => onRemove(cam.id)}>Remove</Btn>}
          </div>
        </td>
      )}
    </tr>
  )
}

export default function CamerasPage() {
  const { token, user } = useAuth()
  const { toast } = useToast()
  const isAdmin = user?.role === 'admin' || !hasApiUrl()

  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'
  const [apiCams, setApiCams] = useState<CameraDto[] | null>(null)
  const [zones, setZones] = useState<ZoneDto[]>([])
  const [loading, setLoading] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  // Form state
  const [camName, setCamName] = useState('')
  const [camRtsp, setCamRtsp] = useState('')
  const [camZone, setCamZone] = useState('')
  const [camFps, setCamFps]   = useState('1')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!hasApiUrl() || !token) return
    setLoading(true)
    Promise.all([
      apiRequest<CameraDto[]>('/cameras', { token }),
      apiRequest<ZoneDto[]>('/zones', { token }),
    ]).then(([cams, zs]) => { setApiCams(cams); setZones(zs) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [token])

  const displayCams: DisplayCamera[] = apiCams
    ? apiCams.map(c => ({ id: c.id, name: c.name, status: c.status, fps: c.inference_fps, zone: c.zone_name, rtsp_url: c.rtsp_url }))
    : mockCameras.map(c => ({ id: c.id, name: c.name, status: c.status, fps: c.fps, zone: c.zone, location: c.location, resolution: c.resolution, lastSeen: c.lastSeen }))

  const activeCnt = displayCams.filter(c => c.status === 'online' || c.status === 'active').length

  function beginCreate() { setEditingId(null); setCamName(''); setCamRtsp(''); setCamZone(''); setCamFps('1'); setShowForm(true) }
  function beginEdit(id: string) {
    const c = apiCams?.find(x => x.id === id)
    if (!c) return
    setEditingId(id); setCamName(c.name); setCamRtsp(c.rtsp_url ?? ''); setCamZone(c.zone_id ?? ''); setCamFps(String(c.inference_fps)); setShowForm(true)
  }

  async function save() {
    if (!camName.trim()) { toast.error('Camera name required'); return }
    setSaving(true)
    const body = { name: camName.trim(), rtsp_url: camRtsp || null, zone_id: camZone || null, inference_fps: parseInt(camFps) || 1 }
    try {
      if (hasApiUrl() && token) {
        if (editingId) {
          const updated = await apiRequest<CameraDto>(`/cameras/${editingId}`, { method: 'PUT', token, body })
          setApiCams(cs => cs?.map(c => c.id === editingId ? updated : c) ?? [])
        } else {
          const created = await apiRequest<CameraDto>('/cameras', { method: 'POST', token, body })
          setApiCams(cs => [created, ...(cs ?? [])])
        }
      }
      toast.success(editingId ? 'Camera updated' : 'Camera added'); setShowForm(false)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed')
    } finally { setSaving(false) }
  }

  async function toggleStatus(id: string, currentStatus: string) {
    if (!token || !apiCams) return
    const nextStatus = currentStatus === 'active' ? 'inactive' : 'active'
    try {
      const updated = await apiRequest<CameraDto>(`/cameras/${id}`, { method: 'PUT', token, body: { status: nextStatus } })
      setApiCams(cs => cs?.map(c => c.id === id ? updated : c) ?? [])
      toast.success(`Camera ${nextStatus}`)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed') }
  }

  async function remove(id: string) {
    try {
      if (hasApiUrl() && token) await apiRequest(`/cameras/${id}`, { method: 'DELETE', token })
      setApiCams(cs => cs?.filter(c => c.id !== id) ?? []); toast.success('Camera removed')
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed') }
  }

  return (
    <div style={{ padding: isMobile ? '16px' : '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>Cameras</div>
          <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 3 }}>
            {loading ? 'Loading…' : `${activeCnt}/${displayCams.length} cameras online`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Tag>{activeCnt} Active</Tag>
          <Tag>{displayCams.length - activeCnt} Offline</Tag>
          {isAdmin && <Btn variant="primary" onClick={beginCreate}>+ Add Camera</Btn>}
        </div>
      </div>

      {/* Supervisor notice */}
      {!isAdmin && (
        <div style={{ padding: '12px 16px', background: 'var(--blue-dim)', border: '0.5px solid var(--blue)33', borderRadius: 'var(--r)', fontSize: 13, color: 'var(--blue)' }}>
          🔍 View-only access. Contact an administrator to add, edit, or remove cameras.
        </div>
      )}

      {/* Add/Edit form */}
      {showForm && isAdmin && (
        <Card>
          <CardHeader title={editingId ? 'Edit Camera' : 'Add Camera'} subtitle="Configure camera name, RTSP stream and zone assignment" />
          <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: 12 }}>
              <TextInput label="Camera Name" value={camName} onChange={setCamName} placeholder="e.g. Welding Bay A" />
              <TextInput label="RTSP URL (optional)" value={camRtsp} onChange={setCamRtsp} placeholder="rtsp://192.168.1.x:554/stream" />
              <SelectInput label="Zone" value={camZone} onChange={setCamZone}
                options={[{ value: '', label: 'No zone assigned' }, ...zones.map(z => ({ value: z.id, label: z.name }))]}
              />
              <SelectInput label="Inference FPS" value={camFps} onChange={setCamFps}
                options={[1,2,3,4,5].map(n => ({ value: String(n), label: `${n} FPS` }))}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn variant="primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : editingId ? 'Update Camera' : 'Add Camera'}</Btn>
              <Btn onClick={() => setShowForm(false)}>Cancel</Btn>
            </div>
          </div>
        </Card>
      )}

      {/* Camera table */}
      <Card style={{ overflow: 'hidden' }}>
        <CardHeader title="All Cameras" subtitle={`${displayCams.length} registered`} />
        {displayCams.length === 0 ? (
          <EmptyState icon="📷" title="No cameras" sub="Add your first camera above" />
        ) : (
          <div className="data-table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Camera', 'Zone', 'Status', 'Inference', ...(!apiCams ? ['Last Seen'] : []), ...(isAdmin ? ['Actions'] : [])].map(h => (
                  <th key={h} style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-3)', textAlign: 'left', padding: '10px 22px', borderBottom: '0.5px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayCams.map(cam => (
                <CameraRow key={cam.id} cam={cam} isAdmin={isAdmin}
                  onToggle={apiCams ? toggleStatus : undefined}
                  onRemove={apiCams ? remove : undefined}
                  onEdit={apiCams ? beginEdit : undefined}
                />
              ))}
            </tbody>
          </table></div>
        )}
      </Card>

      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: 14 }}>
        {[
          { label: 'Active', count: displayCams.filter(c => c.status === 'online' || c.status === 'active').length, color: 'var(--green)', dim: 'var(--green-dim)', icon: '🟢' },
          { label: 'Inactive / Offline', count: displayCams.filter(c => c.status === 'inactive' || c.status === 'offline').length, color: 'var(--text-3)', dim: 'var(--bg-input)', icon: '⚫' },
          { label: 'Error / Degraded', count: displayCams.filter(c => c.status === 'error' || c.status === 'degraded').length, color: 'var(--red)', dim: 'var(--red-dim)', icon: '🔴' },
        ].map(s => (
          <Card key={s.label} style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: s.dim, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>{s.icon}</div>
            <div>
              <div style={{ fontSize: 26, fontWeight: 800, fontFamily: 'var(--font-mono)', color: s.color }}>{s.count}</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{s.label}</div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
