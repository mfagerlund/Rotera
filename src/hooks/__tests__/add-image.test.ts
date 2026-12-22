import { Project } from '../../entities/project'
import { ImageUtils } from '../../utils/imageUtils'
import type { ExifFrame } from '../../utils/exif'
import { useDomainOperations } from '../useDomainOperations'

jest.mock('../../services/storage/images', () => ({ storeImage: async () => 'hash' }))

const phoneFrame: ExifFrame = { frameWidth: 4000, frameHeight: 3000 }

describe('"Image may be cropped" on an added image', () => {
  afterEach(() => jest.restoreAllMocks())

  test.each([
    ['a full phone frame, downscaled', 1920, 1440, phoneFrame, false],
    ['a camera shape without EXIF', 1920, 1080, null, false],
    ['a part of the frame in EXIF', 1920, 1080, phoneFrame, true],
    ['a shape no camera produces', 1000, 700, null, true]
  ])('%s', async (_, imageWidth, imageHeight, exifFrame, expected) => {
    jest.spyOn(ImageUtils, 'loadImageFile').mockResolvedValue({
      name: 'photo', blob: new Blob(), imageWidth, imageHeight, exifFrame
    })
    const project = Project.create('Test')

    const viewpoint = await useDomainOperations(project, () => {}).addImage(new File([], 'photo.jpg'))

    expect(viewpoint?.isPossiblyCropped).toBe(expected)
    expect(viewpoint?.metadata?.exif?.frame).toEqual(exifFrame ?? undefined)
  })
})
