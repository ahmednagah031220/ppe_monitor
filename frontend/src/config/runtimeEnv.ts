/**
 * Central place for Vite `import.meta.env` reads so URLs stay consistent
 * (`api.ts`, `realtime.ts`, health checks).
 */
function trimTrailingSlash(s: string): string {
  return s.replace(/\/$/, '')
}

const rawApiBase = trimTrailingSlash((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '')

/** Backend REST prefix including `/api`, or empty string if unset. */
export const apiBaseUrl: string = rawApiBase
  ? rawApiBase.endsWith('/api')
    ? rawApiBase
    : `${rawApiBase}/api`
  : ''

/** WebSocket base (no path); empty if neither WS nor API base is configured. */
export function websocketBaseUrl(): string {
  const configured = trimTrailingSlash((import.meta.env.VITE_WS_URL as string | undefined) ?? '')
  if (configured) return configured

  if (!rawApiBase) return ''

  const origin = rawApiBase.endsWith('/api') ? rawApiBase.slice(0, -4) : rawApiBase
  if (origin.startsWith('https://')) return `wss://${origin.slice('https://'.length)}`
  if (origin.startsWith('http://')) return `ws://${origin.slice('http://'.length)}`
  return origin
}

/** Collect likely misconfigurations (dev-oriented; no secrets). */
export function collectDevEnvIssues(): string[] {
  const issues: string[] = []
  if (!apiBaseUrl) {
    issues.push('VITE_API_BASE_URL is unset — API calls and dashboard health checks will fail.')
  }
  const wsDirect = trimTrailingSlash((import.meta.env.VITE_WS_URL as string | undefined) ?? '')
  if (!rawApiBase && !wsDirect) {
    issues.push('Neither VITE_API_BASE_URL nor VITE_WS_URL is set — realtime WebSocket is disabled.')
  }
  return issues
}

let _devHintsLogged = false

/** Log `collectDevEnvIssues()` once per page load in development. */
export function logDevEnvHintsOnce(): void {
  if (!import.meta.env.DEV || _devHintsLogged) return
  _devHintsLogged = true
  for (const msg of collectDevEnvIssues()) {
    // eslint-disable-next-line no-console -- intentional dev-only operator hint
    console.warn(`[ppe-frontend] ${msg}`)
  }
}
