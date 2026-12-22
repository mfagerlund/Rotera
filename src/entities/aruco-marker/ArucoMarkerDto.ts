export interface ArucoMarkerDto {
  id: string
  name: string
  markerId: number
  /** Edge of the black square, in the project's world unit */
  size: number
  /** World point IDs in the order TL, TR, BR, BL */
  cornerIds: [string, string, string, string]
}
