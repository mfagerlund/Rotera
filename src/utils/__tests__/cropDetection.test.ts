import { readFileSync } from 'fs'
import { Viewpoint } from '../../entities/viewpoint'
import { describeCrop, describeCropInSolve, isProbablyCropped, looksCropped } from '../cropDetection'
import { readExifFrame } from '../exif'

/** The start of a JPEG whose EXIF records the frame size and orientation. */
function jpegWithExif(pixelX: number, pixelY: number, orientation: number, littleEndian: boolean): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(80))
  view.setUint16(0, 0xffd8)
  view.setUint16(2, 0xffe1)
  view.setUint16(4, 74)
  view.setUint32(6, 0x45786966)
  const tiff = 12
  const u16 = (offset: number, value: number) => view.setUint16(tiff + offset, value, littleEndian)
  const u32 = (offset: number, value: number) => view.setUint32(tiff + offset, value, littleEndian)
  const entry = (offset: number, tag: number, type: number, value: number) => {
    u16(offset, tag)
    u16(offset + 2, type)
    u32(offset + 4, 1)
    if (type === 3) u16(offset + 8, value)
    else u32(offset + 8, value)
  }
  u16(0, littleEndian ? 0x4949 : 0x4d4d)
  u16(2, 42)
  u32(4, 8)
  u16(8, 2)
  entry(10, 0x0112, 3, orientation)
  entry(22, 0x8769, 4, 38)
  u16(38, 2)
  entry(40, 0xa002, 4, pixelX)
  entry(52, 0xa003, 3, pixelY)
  return view.buffer as ArrayBuffer
}

function isCroppedWithExif(width: number, height: number, pixelX: number, pixelY: number, orientation = 1): boolean {
  return [true, false].map(littleEndian => {
    const frame = readExifFrame(jpegWithExif(pixelX, pixelY, orientation, littleEndian), width, height)
    expect(frame).not.toBeNull()
    return isProbablyCropped(width, height, frame!)
  }).reduce((a, b) => {
    expect(a).toBe(b)
    return a
  })
}

const BATTERY_HOLDER: [number, number][] = [[1150, 1239], [1093, 1326], [1653, 845]]

const viewpointOfSize = (name: string, width: number, height: number) =>
  Viewpoint.create(name, `${name}.jpg`, '', width, height)

describe('without EXIF', () => {
  it.each([
    [4032, 3024], [3024, 4032], [6000, 4000], [4000, 6000], [1920, 1080], [1080, 1920], [1366, 768],
    [3000, 3000], [2560, 2048], [2340, 1080], [1080, 2400], [1600, 1066], [1920, 1440], [853, 640]
  ])('%d x %d is not cropped', (width, height) => {
    expect(isProbablyCropped(width, height)).toBe(false)
  })

  it.each([...BATTERY_HOLDER, [3900, 3024], [1474, 868]])('%d x %d is cropped', (width, height) => {
    expect(isProbablyCropped(width, height)).toBe(true)
  })
})

describe('with EXIF', () => {
  it('accepts the whole frame, at full size and downscaled', () => {
    expect(isCroppedWithExif(4032, 3024, 4032, 3024)).toBe(false)
    expect(isCroppedWithExif(1920, 1440, 4032, 3024)).toBe(false)
    expect(isCroppedWithExif(1600, 1066, 6000, 4000)).toBe(false)
  })

  it('accepts a portrait photo stored as a turned landscape frame', () => {
    expect(isCroppedWithExif(3024, 4032, 4032, 3024, 6)).toBe(false)
    expect(isCroppedWithExif(1440, 1920, 4032, 3024, 8)).toBe(false)
  })

  it('accepts a photo whose pixels were turned by a tool that kept the recorded size', () => {
    expect(isCroppedWithExif(3024, 4032, 4032, 3024, 1)).toBe(false)
    expect(isCroppedWithExif(3024, 4032, 3024, 4032, 6)).toBe(false)
  })

  it('finds a crop to a shape that cameras also produce', () => {
    expect(isCroppedWithExif(3024, 3024, 4032, 3024)).toBe(true)
    expect(isCroppedWithExif(4032, 2268, 4032, 3024)).toBe(true)
    expect(isCroppedWithExif(2268, 3024, 4032, 3024)).toBe(true)
  })

  it('finds a crop when the editor updated the recorded size', () => {
    expect(isCroppedWithExif(1150, 1239, 1150, 1239)).toBe(true)
  })

  it('ignores missing and truncated EXIF', () => {
    const jpeg = jpegWithExif(4032, 3024, 1, true)
    expect(readExifFrame(new ArrayBuffer(0), 100, 100)).toBeNull()
    expect(readExifFrame(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, 100, 100)).toBeNull()
    expect(readExifFrame(jpeg.slice(0, 40), 100, 100)).toBeNull()
  })
})

it('finds the crop in the real Battery Holder photos', () => {
  BATTERY_HOLDER.forEach(([width, height], i) => {
    const file = readFileSync(`Examples/BatteryHolder/BattryHolder (${i + 1}).jpg`)
    const frame = readExifFrame(new Uint8Array(file).buffer, width, height)
    expect(isProbablyCropped(width, height, frame ?? undefined)).toBe(true)
  })
})

describe('messages', () => {
  const [first, second, third] = BATTERY_HOLDER.map(([w, h], i) => viewpointOfSize(`B${i + 1}`, w, h))
  const whole = viewpointOfSize('Whole', 4032, 3024)

  it('warns only about cropped images', () => {
    expect(describeCrop([whole], [whole, first])).toBeNull()
    expect(describeCrop([first, whole], [first, whole])).toMatch(/^"B1" looks cropped\. Cropping moves/)
  })

  it('mentions that the project has cropped images of several sizes', () => {
    expect(describeCrop([second, third], [first, second, third]))
      .toMatch(/^2 of the added images look cropped\. The project has cropped-looking images in 3 different sizes\./)
  })

  it('names the cropped images used in a solve', () => {
    const disabled = viewpointOfSize('Off', 1150, 1239)
    disabled.enabledInSolve = false
    expect(describeCropInSolve([whole, disabled])).toBeNull()
    expect(describeCropInSolve([whole, first, second, disabled])).toContain('(B1, B2)')
  })

  it('stays quiet once the user says the image is not cropped', () => {
    const overruled = viewpointOfSize('Odd camera', 1150, 1239)
    expect(looksCropped(overruled)).toBe(true)
    overruled.isPossiblyCropped = false
    expect(looksCropped(overruled)).toBe(false)
  })
})
