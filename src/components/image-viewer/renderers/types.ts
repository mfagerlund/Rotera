import type { MutableRefObject, RefObject } from 'react'
import type { WorldPoint } from '../../../entities/world-point'
import type { CanvasPoint, CanvasToImage, ImageCoords, ImageToCanvas, ImageViewerRenderState } from '../types'
import { AXIS_COLORS } from '../../../constants/visualLanguage'

export { AXIS_COLORS }

export interface RenderParams extends ImageViewerRenderState {
  ctx: CanvasRenderingContext2D
  canvasEl: HTMLCanvasElement
  imageEl: HTMLImageElement
  canvasToImageCoords: CanvasToImage
  imageToCanvasCoords: ImageToCanvas
  precisionCanvasPosRef: MutableRefObject<CanvasPoint | null>
  draggedPointImageCoordsRef: MutableRefObject<ImageCoords | null>
  onMovePoint: ((worldPoint: WorldPoint, u: number, v: number) => void) | null
  canvasRef: RefObject<HTMLCanvasElement>
  imageRef: RefObject<HTMLImageElement>
}
