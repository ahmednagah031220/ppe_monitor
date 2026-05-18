import type { CameraDisplayStatus, CameraDto } from '../types'

export function resolveDisplayStatus(camera: CameraDto): CameraDisplayStatus {
  if (camera.display_status) return camera.display_status
  if (camera.status === 'inactive') return 'inactive'
  if (camera.status === 'error') return 'error'
  if (camera.connection_status === 'connected') return 'connected'
  if (camera.connection_status === 'unreachable') return 'error'
  return 'disconnected'
}

export function displayStatusLabel(status: CameraDisplayStatus): string {
  switch (status) {
    case 'connected':
      return 'Connected'
    case 'disconnected':
      return 'Disconnected'
    case 'inactive':
      return 'Inactive'
    case 'error':
      return 'Unreachable'
    default:
      return status
  }
}

export function displayStatusColor(status: CameraDisplayStatus): string {
  switch (status) {
    case 'connected':
      return 'var(--green)'
    case 'disconnected':
      return 'var(--amber)'
    case 'inactive':
      return 'var(--text-3)'
    case 'error':
      return 'var(--red)'
    default:
      return 'var(--text-3)'
  }
}

export function mergeCameraUpdate(cameras: CameraDto[], updated: CameraDto): CameraDto[] {
  const idx = cameras.findIndex((c) => c.id === updated.id)
  if (idx < 0) return [...cameras, updated]
  const next = [...cameras]
  next[idx] = { ...next[idx], ...updated }
  return next
}
