import type { WorldUnit } from './ArucoMarker'

export interface ArucoMarkerDto {
  id: string
  name: string
  markerId: number
  size: number
  unit: WorldUnit
  /** World point IDs in the order TL, TR, BR, BL */
  cornerIds: [string, string, string, string]
}
