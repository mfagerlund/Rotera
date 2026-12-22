// Image processing utilities for adding images to a project

import { EXIF_SEARCH_BYTES, readExifFrame, type ExifFrame } from './exif'

export interface ImageLoadResult {
  name: string
  /** The image, downscaled to at most 1920 px and re-encoded as JPEG. */
  blob: Blob
  imageWidth: number
  imageHeight: number
  /** From the original file: re-encoding drops the EXIF data. */
  exifFrame: ExifFrame | null
}

const MAX_IMAGE_SIZE = 1920
const JPEG_QUALITY = 0.8

export class ImageUtils {
  static async loadImageFile(file: File): Promise<ImageLoadResult> {
    const sourceUrl = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('Failed to load image'))
        image.src = sourceUrl
      })

      let { width, height } = img
      const exifFrame = readExifFrame(await file.slice(0, EXIF_SEARCH_BYTES).arrayBuffer(), width, height)

      if (width > MAX_IMAGE_SIZE || height > MAX_IMAGE_SIZE) {
        const scale = MAX_IMAGE_SIZE / Math.max(width, height)
        width = Math.round(width * scale)
        height = Math.round(height * scale)
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(b => b ? resolve(b) : reject(new Error('Failed to encode image')), 'image/jpeg', JPEG_QUALITY)
      })

      return {
        name: file.name.replace(/\.[^/.]+$/, ''), // Remove file extension
        blob,
        imageWidth: width,
        imageHeight: height,
        exifFrame
      }
    } finally {
      URL.revokeObjectURL(sourceUrl)
    }
  }

  static validateImageFile(file: File): { valid: boolean, error?: string } {
    if (!file.type.startsWith('image/')) {
      return { valid: false, error: 'File must be an image' }
    }

    // Check file size (50MB limit)
    const maxSize = 50 * 1024 * 1024
    if (file.size > maxSize) {
      return { valid: false, error: 'Image file too large (max 50MB)' }
    }

    return { valid: true }
  }
}
