import type { ViolationDto } from '../../../shared/dto/violation.dto'

export type { ViolationDto }

/** UI-only violation row state. */
export interface ViolationDisplayState extends ViolationDto {
  isNew: boolean
  isSelected: boolean
}
