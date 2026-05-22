/** WebSocket violation events (extend with new types; do not change existing shapes). */

export interface ViolationCreatedEvent {
  event: 'violation:created'
  payload: {
    sessionId: string
    cameraId: string
    type: string
    startedAt: string
    snapshotUrl: string | null
  }
}

export interface ViolationResolvedEvent {
  event: 'violation:resolved'
  payload: {
    sessionId: string
    resolvedAt: string
    resolvedBy: string
  }
}

export type ViolationWebSocketEvent = ViolationCreatedEvent | ViolationResolvedEvent
