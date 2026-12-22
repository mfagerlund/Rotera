/** The camera's full frame as recorded in EXIF, turned the way the image is displayed. */
export interface ExifFrame {
  frameWidth: number
  frameHeight: number
}

/** EXIF sits in the first segments of a JPEG and is at most 64 KB. */
export const EXIF_SEARCH_BYTES = 256 * 1024

const TAG_ORIENTATION = 0x0112
const TAG_EXIF_IFD = 0x8769
const TAG_PIXEL_X_DIMENSION = 0xa002
const TAG_PIXEL_Y_DIMENSION = 0xa003
const TYPE_SHORT = 3

/** Offset of the TIFF header inside the EXIF segment of a JPEG, or null when there is none. */
function findTiffHeader(view: DataView): number | null {
  if (view.getUint16(0) !== 0xffd8) return null
  let offset = 2
  while (view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1)
    if (marker === 0xda) return null // Start of the pixel data
    const isExif = marker === 0xe1
      && view.getUint32(offset + 4) === 0x45786966 // "Exif"
      && view.getUint16(offset + 8) === 0
    if (isExif) return offset + 10
    offset += 2 + view.getUint16(offset + 2)
  }
  return null
}

/** The integer tags of one image file directory. */
function readDirectory(view: DataView, tiff: number, directoryOffset: number, littleEndian: boolean): Map<number, number> {
  const start = tiff + directoryOffset
  const tags = new Map<number, number>()
  const count = view.getUint16(start, littleEndian)
  for (let i = 0; i < count; i++) {
    const entry = start + 2 + i * 12
    const isShort = view.getUint16(entry + 2, littleEndian) === TYPE_SHORT
    tags.set(
      view.getUint16(entry, littleEndian),
      isShort ? view.getUint16(entry + 8, littleEndian) : view.getUint32(entry + 8, littleEndian)
    )
  }
  return tags
}

/**
 * Reads the full frame size from the start of a JPEG file. `width` and `height` are the size the
 * browser displays, with Orientation applied. Returns null when the file does not record a frame.
 */
export function readExifFrame(fileStart: ArrayBuffer, width: number, height: number): ExifFrame | null {
  const view = new DataView(fileStart)
  try {
    const tiff = findTiffHeader(view)
    if (tiff === null) return null
    const littleEndian = view.getUint16(tiff) === 0x4949

    const main = readDirectory(view, tiff, view.getUint32(tiff + 4, littleEndian), littleEndian)
    const exifOffset = main.get(TAG_EXIF_IFD)
    if (!exifOffset) return null
    const exif = readDirectory(view, tiff, exifOffset, littleEndian)
    const x = exif.get(TAG_PIXEL_X_DIMENSION)
    const y = exif.get(TAG_PIXEL_Y_DIMENSION)
    if (!x || !y) return null

    // Some tools turn the pixels and reset Orientation but leave the recorded size as it was
    const wasTurnedByTool = width === y && height === x
    const isDisplayedAsStored = width === x && height === y
    const isTurned = wasTurnedByTool || (!isDisplayedAsStored && (main.get(TAG_ORIENTATION) ?? 1) >= 5)
    return isTurned ? { frameWidth: y, frameHeight: x } : { frameWidth: x, frameHeight: y }
  } catch (error) {
    if (error instanceof RangeError) return null // Truncated or malformed EXIF
    throw error
  }
}
