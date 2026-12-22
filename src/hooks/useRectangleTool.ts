import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlacementMode } from '../calibration/apply-marker'
import type { MarkerCorners } from '../calibration/detect-markers'
import { createRectangle, orderCorners, presetSize, type RectanglePreset, type RectangleSize } from '../calibration/rectangle'
import type { ConstructionPreview, ImageCoords } from '../components/image-viewer/types'
import type { Project } from '../entities/project'
import type { Viewpoint } from '../entities/viewpoint'
import { GRAB_CANVAS, distanceTo, type CurveClickHandlers } from './useCurveClicks'

interface UseRectangleToolParams {
  isActive: boolean
  project: Project | null
  viewpoint: Viewpoint | null
  onCreated: () => void
}

/** A preset, or a size typed in the project's unit. */
export type RectangleSizeChoice = RectanglePreset | 'custom'

export interface RectangleTool {
  project: Project | null
  /** The corners clicked so far, the top left one first. */
  corners: ImageCoords[]
  choice: RectangleSizeChoice
  setChoice: (choice: RectangleSizeChoice) => void
  size: RectangleSize
  setCustomSize: (size: RectangleSize) => void
  placement: PlacementMode
  setPlacement: (placement: PlacementMode) => void
  message: string | null
  canConfirm: boolean
  preview: ConstructionPreview
  clickHandlers: CurveClickHandlers
  clear: () => void
  confirm: () => void
}

/** Collects the four corners and the size of a rectangle, and adds it to the project once both are settled. */
export function useRectangleTool({ isActive, project, viewpoint, onCreated }: UseRectangleToolParams): RectangleTool {
  const [corners, setCorners] = useState<ImageCoords[]>([])
  const [choice, setChoice] = useState<RectangleSizeChoice>('A4 portrait')
  const [customSize, setCustomSize] = useState<RectangleSize | null>(null)
  const [placement, setPlacement] = useState<PlacementMode>('floor')
  const held = useRef<number | null>(null)

  const clear = useCallback(() => {
    held.current = null
    setCorners([])
  }, [])

  useEffect(() => {
    clear()
  }, [isActive, viewpoint, viewpoint?.imageHash, clear])

  const unit = project?.worldUnit ?? 'm'
  // A custom size starts from A4, so that both sides always have a length
  const size = useMemo(
    () => choice === 'custom' ? customSize ?? presetSize('A4 portrait', unit) : presetSize(choice, unit),
    [choice, customSize, unit]
  )
  const outline = useMemo(() => corners.length === 4 ? orderCorners(corners as MarkerCorners) : null, [corners])

  const clickHandlers = useMemo((): CurveClickHandlers => {
    const cornerNear = (at: ImageCoords, scale: number): number | null => {
      const nearest = corners.reduce((best, corner, i) => distanceTo(corner, at) < distanceTo(corners[best], at) ? i : best, 0)
      return corners.length > 0 && distanceTo(corners[nearest], at) * scale <= GRAB_CANVAS ? nearest : null
    }
    return {
      press: (at, scale) => {
        held.current = cornerNear(at, scale)
        if (held.current !== null || corners.length === 4) return
        held.current = corners.length
        setCorners([...corners, at])
      },
      drag: (to) => {
        const index = held.current
        if (index !== null) setCorners(current => current.map((corner, i) => i === index ? to : corner))
      },
      release: () => { held.current = null },
      removeAt: (at, scale) => {
        const index = cornerNear(at, scale)
        if (index !== null) setCorners(corners.filter((_, i) => i !== index))
      },
    }
  }, [corners])

  const confirm = useCallback(() => {
    if (!outline || !viewpoint || !project) return
    createRectangle(project, viewpoint, outline, size, placement)
    clear()
    onCreated()
  }, [outline, viewpoint, project, size, placement, clear, onCreated])

  const preview = useMemo((): ConstructionPreview => ({
    type: 'rectangle',
    outline: outline ?? corners,
    sideLabels: outline ? [`${size.width} ${unit}`, `${size.height} ${unit}`] : undefined
  }), [outline, corners, size, unit])

  return {
    project, corners, choice, setChoice, size, setCustomSize, placement, setPlacement, preview, clickHandlers, clear, confirm,
    message: corners.length === 4 && !outline ? 'These corners do not outline a rectangle. Click them in order around it.' : null,
    canConfirm: outline !== null
  }
}
