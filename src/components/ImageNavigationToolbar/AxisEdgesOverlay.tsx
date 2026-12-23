// Edges along an axis, drawn over image thumbnails

import React from 'react'
import { observer } from 'mobx-react-lite'
import type { Viewpoint } from '../../entities/viewpoint'
import type { ImageBounds } from './hooks/useImageBounds'
import { AXIS_COLORS } from '../../constants/visualLanguage'

interface AxisEdgesOverlayProps {
  image: Viewpoint
  imgRef: React.RefObject<HTMLImageElement>
  imgBounds: ImageBounds
}

export const AxisEdgesOverlay: React.FC<AxisEdgesOverlayProps> = observer(({
  image,
  imgRef,
  imgBounds
}) => {
  if (imgBounds.width === 0 || imgBounds.height === 0) return null

  if (image.axisStrokes.size === 0) return null

  const imgElement = imgRef.current
  const imgWidth = imgElement?.naturalWidth || image.imageWidth
  const imgHeight = imgElement?.naturalHeight || image.imageHeight

  const toThumbnailCoords = (u: number, v: number) => ({
    x: imgBounds.offsetX + (u / imgWidth) * imgBounds.width,
    y: imgBounds.offsetY + (v / imgHeight) * imgBounds.height
  })

  return (
    <svg className="axis-edges-overlay">
      {Array.from(image.axisStrokes, (stroke, i) => {
        const from = toThumbnailCoords(stroke.segment.from.u, stroke.segment.from.v)
        const to = toThumbnailCoords(stroke.segment.to.u, stroke.segment.to.v)

        return (
          <line
            key={i}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke={AXIS_COLORS[stroke.axis]}
            strokeWidth={1}
            strokeOpacity={0.8}
            strokeDasharray="4,2,1,2"
          />
        )
      })}
    </svg>
  )
})
