/**
 * Small centralized reads for backend process env (non-violation).
 * Keeps defaults aligned with historical inline helpers.
 */

/** Inference base URL as seen from the backend (health checks, probes). */
export function inferenceServiceUrl(): string {
  const raw = (process.env.INFERENCE_URL ?? 'http://localhost:8000').trim().replace(/\/$/, '')
  return raw || 'http://localhost:8000'
}
