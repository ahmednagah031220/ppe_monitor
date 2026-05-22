import type {
  InferenceDetectionDto,
  InferenceDetectResponseDto,
  InferenceFinalizedEventDto,
  InferenceStartedEventDto,
  OfflineVideoAnalysisResultDto,
} from './types'

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

/** Merge per-frame `/detect` responses into one offline analysis payload. */
export function aggregateDetectResponses(
  frameResults: InferenceDetectResponseDto[],
  meta: {
    cameraId: string
    zoneId: string | null
    requiredPpe: string[]
  },
): OfflineVideoAnalysisResultDto {
  const detections: InferenceDetectionDto[] = []
  const started: InferenceStartedEventDto[] = []
  const finalized: InferenceFinalizedEventDto[] = []
  let modelVersion: string | null = null

  for (const frame of frameResults) {
    if (frame.model_version) modelVersion = frame.model_version
    detections.push(...frame.detections)
    started.push(...(frame.started_events ?? []))
    finalized.push(...(frame.finalized_events ?? []))
  }

  return {
    camera_id: meta.cameraId,
    zone_id: meta.zoneId,
    required_ppe: meta.requiredPpe,
    frames_analyzed: frameResults.length,
    model_version: modelVersion,
    detections,
    started_events: dedupeById(started),
    finalized_events: dedupeById(finalized),
    frame_results: frameResults,
  }
}
