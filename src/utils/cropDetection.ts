import type { Viewpoint } from '../entities/viewpoint'
import type { ExifFrame } from './exif'

/** Long side / short side of the frames that cameras, phones and video produce. */
const CAMERA_ASPECT_RATIOS = [1, 5 / 4, 4 / 3, 3 / 2, 16 / 9, 18 / 9, 19.5 / 9, 20 / 9, 21 / 9]
const ASPECT_TOLERANCE = 0.01

const CROP_EFFECT = 'Cropping moves the lens centre off the image centre, which makes the camera harder to solve.'
const CROP_ADVICE = 'If you have the original photo, use it uncropped, even if it is larger than you need.'

function hasCameraAspectRatio(width: number, height: number): boolean {
  const ratio = Math.max(width, height) / Math.min(width, height)
  return CAMERA_ASPECT_RATIOS.some(camera => Math.abs(ratio / camera - 1) <= ASPECT_TOLERANCE)
}

/** True when width x height is the whole frame at some scale, each side rounded by at most one pixel. */
function isWholeFrame(width: number, height: number, { frameWidth, frameHeight }: ExifFrame): boolean {
  return Math.abs(width * frameHeight - height * frameWidth) <= frameWidth + frameHeight
}

/**
 * True when the size does not match the frame in EXIF, or is not a shape a camera produces. The shape
 * is checked even when EXIF agrees, since many editors update the recorded size when they crop.
 */
export function isProbablyCropped(width: number, height: number, frame?: ExifFrame): boolean {
  if (frame && !isWholeFrame(width, height, frame)) return true
  return !hasCameraAspectRatio(width, height)
}

/** The user overrules the detection by unticking "Image may be cropped" in the image editor. */
export function looksCropped(viewpoint: Viewpoint): boolean {
  return viewpoint.isPossiblyCropped
    && isProbablyCropped(viewpoint.imageWidth, viewpoint.imageHeight, viewpoint.metadata?.exif?.frame)
}

/**
 * The warning for the images just added, or null when none looks cropped. `projectImages` are all images
 * in the project: several cropped ones of different sizes make the crop more certain.
 */
export function describeCrop(added: Viewpoint[], projectImages: Iterable<Viewpoint>): string | null {
  const cropped = added.filter(looksCropped)
  if (cropped.length === 0) return null

  const allCropped = Array.from(projectImages).filter(looksCropped)
  const sizes = new Set(allCropped.map(viewpoint => `${viewpoint.imageWidth}x${viewpoint.imageHeight}`))
  const subject = cropped.length === 1
    ? `"${cropped[0].getName()}" looks cropped.`
    : `${cropped.length} of the added images look cropped.`
  const pattern = sizes.size > 1 ? ` The project has cropped-looking images in ${sizes.size} different sizes.` : ''
  return `${subject}${pattern} ${CROP_EFFECT} ${CROP_ADVICE}`
}

export const CROPPED_IMAGE_HINT =
  `This image looks cropped. ${CROP_EFFECT} ${CROP_ADVICE} If it is not cropped, untick "Image may be cropped" in Edit image.`

/** Explains a poor solve, or null when no image used in it looks cropped. */
export function describeCropInSolve(viewpoints: Iterable<Viewpoint>): string | null {
  const names = Array.from(viewpoints)
    .filter(viewpoint => viewpoint.enabledInSolve && looksCropped(viewpoint))
    .map(viewpoint => viewpoint.getName())
  if (names.length === 0) return null
  return `Possible reason: cropped images (${names.join(', ')}). ${CROP_EFFECT} ${CROP_ADVICE}`
}
