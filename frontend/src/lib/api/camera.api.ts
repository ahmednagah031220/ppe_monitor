import type { CameraDto } from '../../types'
import { apiRequest } from './request.js'

export const cameraApi = {
  list: (token: string, status?: string) => {
    const q = status ? `?status=${encodeURIComponent(status)}` : ''
    return apiRequest<CameraDto[]>(`/cameras${q}`, { token })
  },

  create: (token: string, body: unknown) =>
    apiRequest<CameraDto>('/cameras', { method: 'POST', token, body }),

  update: (token: string, id: string, body: unknown) =>
    apiRequest<CameraDto>(`/cameras/${id}`, { method: 'PUT', token, body }),

  remove: (token: string, id: string) =>
    apiRequest<void>(`/cameras/${id}`, { method: 'DELETE', token }),
}
