import { MutableRefObject, RefObject, useEffect } from 'react'

import {
  CanvasToImage,
  ImageToCanvas,
  ImageViewerRenderState,
  OnMovePoint
} from './types'
import { renderWorldPoints } from './renderers/worldPointsRenderer'
import { renderEntityOutlines } from './renderers/entityOutlineRenderer'
import { renderEdges } from './renderers/edgeRenderer'
import { renderLines } from './renderers/imagePointsRenderer'
import { renderVanishingLines } from './renderers/vanishingGeometryRenderer'
import { renderCameraVanishingGeometry } from './renderers/cameraGeometryRenderer'
import { renderWorldAxes } from './renderers/worldAxesRenderer'
import { renderConstructionPreview } from './renderers/constructionPreviewRenderer'
import { renderReprojectionErrors } from './renderers/reprojectionErrorRenderer'
import { renderSelectionOverlay } from './renderers/selectionOverlayRenderer'
import { renderPanFeedback } from './renderers/panFeedbackRenderer'
import { renderLoupeHelper } from './renderers/loupeRenderer'
import { RenderParams } from './renderers/types'

interface UseImageViewerRendererParams {
  canvasRef: RefObject<HTMLCanvasElement>
  imageRef: RefObject<HTMLImageElement>
  imageLoaded: boolean
  renderState: ImageViewerRenderState
  canvasToImageCoords: CanvasToImage
  imageToCanvasCoords: ImageToCanvas
  precisionCanvasPosRef: MutableRefObject<{ x: number; y: number } | null>
  draggedPointImageCoordsRef: MutableRefObject<{ u: number; v: number } | null>
  onMovePoint: OnMovePoint
}

export const useImageViewerRenderer = ({
  canvasRef,
  imageRef,
  imageLoaded,
  renderState,
  canvasToImageCoords,
  imageToCanvasCoords,
  precisionCanvasPosRef,
  draggedPointImageCoordsRef,
  onMovePoint
}: UseImageViewerRendererParams) => {
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    const img = imageRef.current

    if (!canvas || !ctx || !img || !imageLoaded) {
      return
    }

    const { scale, offset } = renderState
    let animationId: number | undefined

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      ctx.drawImage(
        img,
        offset.x,
        offset.y,
        img.width * scale,
        img.height * scale
      )

      const params: RenderParams = {
        ...renderState,
        ctx,
        canvasEl: canvas,
        imageEl: img,
        canvasToImageCoords,
        imageToCanvasCoords,
        precisionCanvasPosRef,
        draggedPointImageCoordsRef,
        onMovePoint: onMovePoint || null,
        canvasRef,
        imageRef
      }

      renderLines(params)
      renderVanishingLines(params)
      renderCameraVanishingGeometry(params)
      renderWorldAxes(params)
      renderEdges(params)
      renderEntityOutlines(params)
      renderWorldPoints(params)
      renderReprojectionErrors(params)
      renderConstructionPreview(params)
      renderSelectionOverlay(params)
      renderPanFeedback(params)
      renderLoupeHelper(params)

      animationId = requestAnimationFrame(render)
    }

    render()

    return () => {
      if (animationId) {
        cancelAnimationFrame(animationId)
      }
    }
  }, [
    canvasRef,
    imageRef,
    imageLoaded,
    renderState,
    renderState.viewpoint.vanishingLines.size,
    canvasToImageCoords,
    imageToCanvasCoords,
    precisionCanvasPosRef,
    draggedPointImageCoordsRef,
    onMovePoint
  ])
}
