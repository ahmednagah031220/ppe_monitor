import type { ViolationAnalytics, PaginatedResponse, ViolationDto } from '../../types'
import { apiRequest } from './request.js'

export const violationApi = {
  list: (token: string, query = 'limit=50&page=1') =>
    apiRequest<PaginatedResponse<ViolationDto>>(`/violations?${query}`, { token }),

  getById: (token: string, id: string) =>
    apiRequest<ViolationDto>(`/violations/${id}`, { token }),

  analytics: (token: string, days: number) =>
    apiRequest<ViolationAnalytics>(`/violations/analytics?days=${days}`, { token }),

  review: (token: string, id: string, body: { status: string }) =>
    apiRequest<void>(`/violations/${id}/review`, { method: 'PATCH', token, body }),

  setSnapshotLock: (token: string, id: string, locked: boolean) =>
    apiRequest<ViolationDto>(`/violations/${id}/snapshot-lock`, {
      method: 'PATCH',
      token,
      body: { snapshot_locked: locked },
    }),

  resolve: (token: string, id: string, body?: { note?: string }) =>
    apiRequest<ViolationDto>(`/violations/${id}/resolve`, { method: 'PATCH', token, body }),
}
