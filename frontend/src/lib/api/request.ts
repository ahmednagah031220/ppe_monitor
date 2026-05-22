import { apiBaseUrl as API_BASE } from '../../config/runtimeEnv.js'
import { apiUrl, authHeaders, parseApiErrorMessage } from './_client.js'

export type ApiRequestOptions = {
  method?: string
  token?: string | null
  body?: unknown
}

/** Backend `/api/health` URL, or null if `VITE_API_BASE_URL` is unset. */
export function getBackendHealthUrl(): string | null {
  return API_BASE ? `${API_BASE}/health` : null
}

export async function apiRequest<T = unknown>(
  path: string,
  opts: ApiRequestOptions = {},
): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: opts.method ?? 'GET',
    headers: authHeaders(opts.token),
    credentials: 'include',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })

  if (!res.ok) {
    let message = `Request failed: ${res.status}`
    try {
      const j = (await res.json()) as Parameters<typeof parseApiErrorMessage>[0]
      message = parseApiErrorMessage(j, message)
    } catch {
      /* ignore */
    }
    throw new Error(message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const hasApiUrl = (): boolean => Boolean(API_BASE)
