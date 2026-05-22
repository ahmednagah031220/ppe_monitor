import { apiRequest } from './request.js'
import type { SystemStatus } from '../systemStatus.js'

export const systemApi = {
  status: (token: string) => apiRequest<SystemStatus>('/system/status', { token }),

  confidenceMin: (token: string) =>
    apiRequest<{ value: number; updated_at: string | null; updated_by: string | null }>(
      '/system/settings/confidence-min',
      { token },
    ),

  setConfidenceMin: (token: string, value: number) =>
    apiRequest<{ value: number; updated_at: string | null }>(
      '/system/settings/confidence-min',
      { method: 'PATCH', token, body: { value } },
    ),
}
