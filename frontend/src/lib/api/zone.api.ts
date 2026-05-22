import type { ZoneDto } from '../../types'
import { apiRequest } from './request.js'

export const zoneApi = {
  list: (token: string) => apiRequest<ZoneDto[]>('/zones', { token }),

  create: (token: string, body: unknown) =>
    apiRequest<ZoneDto>('/zones', { method: 'POST', token, body }),

  update: (token: string, id: string, body: unknown) =>
    apiRequest<ZoneDto>(`/zones/${id}`, { method: 'PUT', token, body }),

  remove: (token: string, id: string) =>
    apiRequest<void>(`/zones/${id}`, { method: 'DELETE', token }),
}
