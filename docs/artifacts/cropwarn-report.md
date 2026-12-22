# Crop warning

Rotera warns when an added image looks cropped. The warning appears in three places:

| Where | What |
|---|---|
| Adding images | One toast per batch, shown for 12 s. It also says when the project has cropped-looking images in several sizes. |
| Viewpoint thumbnail | A crop icon in the lower left corner, with the explanation as its tooltip |
| Optimization panel | "Possible reason: cropped images (names)" when a solve is below Excellent or did not converge |

Unticking "Image may be cropped" in Edit image hides the icon and the solve reason for that image.

## Detection

An image looks cropped when either is true:

- EXIF records a frame size, and the image is not that whole frame at some scale. Turned photos are accepted.
- Its aspect ratio is more than 1 % from 1:1, 5:4, 4:3, 3:2, 16:9, 19.5:9 and 20:9, portrait or landscape.

The aspect ratio is checked even when EXIF agrees with the size, because many editors update the recorded size
when they crop. The EXIF Software tag is not used: iPhones write their iOS version there, and an editor's name
does not mean the photo was cropped.

**EXIF is not kept in the stored image.** The app scales images to at most 1920 px and re-encodes them. The frame
size is therefore read from the original file first and saved in the viewpoint's metadata.

## Limits

- A crop with the same aspect ratio as the full frame looks like a downscale and gives no warning.
- Without EXIF, a crop to a camera ratio (such as a square) gives no warning.
- Cameras with other ratios (such as 18:9 or 21:9) give a false warning; the checkbox above turns it off.
- Images already in a project are judged by aspect ratio only, since their EXIF is gone.

## Verified

`check.sh` passes, with 30 new tests (381 in total). They include the three Battery Holder photos, which warn, and
a 1920x1080 video frame, which does not. In headless Chromium the same photos gave the toast and three icons, the
video frame gave neither, and the solve reason appeared on the Battery Holder project. Duplication is 2 % of lines.
