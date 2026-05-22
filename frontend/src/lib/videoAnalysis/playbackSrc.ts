import { apiBaseUrl } from '../../config/runtimeEnv.js'

/** Load H.264 preview from backend (video tag cannot send Authorization). */
export async function fetchAuthedPlaybackBlobUrl(
  playbackId: string,
  token: string,
): Promise<string> {
  if (!apiBaseUrl) throw new Error('VITE_API_BASE_URL is not configured')
  const res = await fetch(`${apiBaseUrl}/video/playback/${encodeURIComponent(playbackId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    throw new Error(`Playback failed: ${res.status}`)
  }
  const blob = await res.blob()
  return URL.createObjectURL(blob)
}
