import type { LoginResponseDto } from '../../types'
import { apiRequest } from './request.js'

export const authApi = {
  login: (body: { email: string; password: string }) =>
    apiRequest<LoginResponseDto>('/auth/login', { method: 'POST', body }),

  google: (body: { id_token: string }) =>
    apiRequest<LoginResponseDto>('/auth/google', { method: 'POST', body }),

  changePassword: (token: string, body: { new_password: string }) =>
    apiRequest<LoginResponseDto>('/auth/change-password', { method: 'POST', token, body }),

  requestPasswordReset: (body: { email: string }) =>
    apiRequest<void>('/auth/request-password-reset', { method: 'POST', body }),

  resetPassword: (body: { token: string; new_password: string }) =>
    apiRequest<void>('/auth/reset-password', { method: 'POST', body }),

  setupAccount: (body: { token: string; new_password: string }) =>
    apiRequest<void>('/auth/setup-account', { method: 'POST', body }),
}
