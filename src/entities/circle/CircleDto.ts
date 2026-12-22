import type { AxisName } from './Circle'

export interface CurveClickDto {
  viewpointId: string
  u: number
  v: number
  optimizedXyz: [number, number, number] | null
}

export interface CircleDto {
  id: string
  name: string
  centerId: string
  /** World axis the normal is parallel to, null when it is not known to be one */
  normalAxis: AxisName | null
  /** Line the normal is parallel to */
  normalLineId: string | null
  knownRadius: number | null
  /** Circle that has the same radius; it comes before this one in the file */
  sameRadiusAsId: string | null
  optimizedNormal: [number, number, number] | null
  optimizedRadius: number | null
  clicks: CurveClickDto[]
}
