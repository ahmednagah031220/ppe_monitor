import type { AlertWebhookDto } from '../../types'
import { apiRequest } from './request.js'

export const webhookApi = {
  list: (token: string) => apiRequest<AlertWebhookDto[]>('/webhooks', { token }),

  create: (token: string, body: unknown) =>
    apiRequest<AlertWebhookDto>('/webhooks', { method: 'POST', token, body }),

  update: (token: string, id: string, body: unknown) =>
    apiRequest<AlertWebhookDto>(`/webhooks/${id}`, { method: 'PUT', token, body }),

  patch: (token: string, id: string, body: unknown) =>
    apiRequest<AlertWebhookDto>(`/webhooks/${id}`, { method: 'PATCH', token, body }),

  remove: (token: string, id: string) =>
    apiRequest<void>(`/webhooks/${id}`, { method: 'DELETE', token }),
}
