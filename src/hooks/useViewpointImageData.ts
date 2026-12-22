import { useEffect, useState } from 'react'
import type { Viewpoint } from '../entities/viewpoint'
import { getImageDataFromViewpoint } from '../calibration/detect-markers'

export interface ViewpointImageData {
  /** Null while loading, and when the image could not be read */
  imageData: ImageData | null
  isUnreadable: boolean
}

const LOADING: ViewpointImageData = { imageData: null, isUnreadable: false }

/** The pixels of a viewpoint's image, read while `isActive`. */
export function useViewpointImageData(isActive: boolean, viewpoint: Viewpoint | null): ViewpointImageData {
  const [state, setState] = useState(LOADING)

  useEffect(() => {
    setState(LOADING)
    if (!isActive || !viewpoint) return

    let cancelled = false
    void getImageDataFromViewpoint(viewpoint).then(imageData => {
      if (!cancelled) setState({ imageData, isUnreadable: !imageData })
    })
    return () => { cancelled = true }
  }, [isActive, viewpoint, viewpoint?.imageHash])

  return state
}
