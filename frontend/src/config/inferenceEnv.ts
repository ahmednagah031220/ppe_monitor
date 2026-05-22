function trimTrailingSlash(s: string): string {
  return s.replace(/\/$/, '')
}

/** Inference service base URL (no path). Set VITE_INFERENCE_URL in frontend/.env. */
export function inferenceBaseUrl(): string {
  const configured = trimTrailingSlash(
    (import.meta.env.VITE_INFERENCE_URL as string | undefined) ?? '',
  )
  if (configured) return configured
  if (import.meta.env.DEV) return 'http://localhost:8000'
  return ''
}

export function inferenceDetectUrl(): string {
  return `${inferenceBaseUrl()}/detect`
}
