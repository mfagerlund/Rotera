import type { AxisStrokeDto } from '../edge'
import type { BaseDto } from '../serialization/ISerializable'
import type { ViewpointMetadata } from './ViewpointMetadata'

export interface ViewpointDto extends BaseDto {
  id: string
  name: string
  filename: string
  /** SHA-256 of the image blob in the docstore; empty when the viewpoint has no image. */
  imageHash: string
  imageWidth: number
  imageHeight: number
  focalLength: number
  principalPointX: number
  principalPointY: number
  skewCoefficient: number
  aspectRatio: number
  useSimpleIntrinsics?: boolean  // Optional for backwards compatibility (defaults to true)
  radialDistortion: [number, number, number]
  tangentialDistortion: [number, number]
  position: [number, number, number]
  rotation: [number, number, number, number]
  calibrationAccuracy: number
  calibrationDate?: string
  calibrationNotes?: string
  isProcessed: boolean
  processingNotes?: string
  metadata?: ViewpointMetadata
  opacity: number
  color: string
  isPoseLocked?: boolean
  isPossiblyCropped?: boolean  // If true, principal point can be optimized. Defaults to false (PP locked to center)
  enabledInSolve?: boolean  // If false, this viewpoint is excluded from optimization. Defaults to true
  axisStrokes: AxisStrokeDto[]
  lastResiduals?: number[]
}
