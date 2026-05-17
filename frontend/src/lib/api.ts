import { apiBaseUrl as API_BASE } from '../config/runtimeEnv.js'

/** Backend `/api/health` URL, or null if `VITE_API_BASE_URL` is unset. */
export function getBackendHealthUrl(): string | null {
  return API_BASE ? `${API_BASE}/health` : null
}

interface RequestOptions {
  method?: string
  token?: string | null
  body?: unknown
}

export async function apiRequest<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const url = `${API_BASE}${normalizedPath}`
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`

  const res = await fetch(url, {
    method: opts.method ?? 'GET',
    headers,
    credentials: 'include',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })

  if (!res.ok) {
    let message = `Request failed: ${res.status}`
    try {
      const j = await res.json() as Record<string, unknown>
      message = (j.error ?? j.message ?? message) as string
    } catch { /* ignore */ }
    throw new Error(message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const hasApiUrl = () => Boolean(API_BASE)
