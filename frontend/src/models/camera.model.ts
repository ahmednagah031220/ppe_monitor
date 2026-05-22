import type { CameraDto } from '../../../shared/dto/camera.dto'

export type { CameraDto }

/** UI-only camera state (not sent over the wire). */
export interface CameraDisplayState extends CameraDto {
  isStreaming: boolean
  latencyMs: number | null
}
