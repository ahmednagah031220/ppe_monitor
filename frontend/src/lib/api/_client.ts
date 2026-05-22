import { apiBaseUrl as API_BASE } from '../../config/runtimeEnv.js'

export type ApiErrorBody = {
  error?: string | { message?: string }
  code?: string
  message?: string
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${normalizedPath}`
}

export function authHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

export function parseApiErrorMessage(j: ApiErrorBody, fallback: string): string {
  const errField = j.error
  if (typeof errField === 'string') return errField
  if (errField && typeof errField === 'object' && errField.message) {
    return String(errField.message)
  }
  return (j.message ?? fallback) as string
}
