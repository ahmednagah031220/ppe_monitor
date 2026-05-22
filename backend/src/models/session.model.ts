/** In-memory / short-lived incident tracking during ingest. */
export interface ActiveIncident {
  sessionId: string
  cameraId: string
  type: string
  lastSeenAt: Date
  confidence: number
}
