/**
 * Small centralized reads for backend process env (non-violation).
 * Keeps defaults aligned with historical inline helpers.
 */

/** Inference base URL as seen from the backend (health checks, probes). */
export function inferenceServiceUrl(): string {
  const raw = process.env.INFERENCE_URL?.trim().replace(/\/$/, '')
  if (raw) return raw
  if (process.env.NODE_ENV === 'production') {
    throw new Error('INFERENCE_URL is required in production')
  }
  return 'http://localhost:8000'
}
