import type { BaseDto } from '../serialization/ISerializable'
import type { CornerEdges } from './CornerEdges'

export interface ImagePointDto extends BaseDto {
  id: string
  worldPointId: string
  viewpointId: string
  u: number
  v: number
  confidence: number
  lastResiduals?: number[]
  cornerEdges?: CornerEdges
}
