# About window screenshots

The About window shows 12 real images (4 to 88 KB each, WebP) from `public/docs/screenshots/`. The open window
is in `about-modal.png`.

`npm run docs:screenshots` remakes all of them, headless, and `npm run docs:screenshots -- lines` remakes one.
Every run ends by opening the About window and failing if any image is missing or broken.

| Image | Source |
|---|---|
| Ten app views | The dev build with the example "Tower 2 With Roof" |
| `fspy-comparison` | A diagram drawn by `scripts/docs-screenshots.ts` |
| `blender-export` | Blender 5 with the add-on in `public/rotera_importer.py` (`scripts/docs-blender-scene.py`) |

## Found along the way

- Fixed: the +X, +Y and +Z arrows in the image view pointed backwards when the axis's vanishing point was behind
  the camera.
- Fixed: the help text named Space for panning and S for optimizing. Neither key does anything; Ctrl + drag or
  the middle mouse button pans. The text now lists the tool keys too.
- Not fixed: the toolbar shows C on Circle and P on Coplanar, but no code handles those keys.
- Not fixed: the photo stays off-centre after the sidebar is resized, until the `0` key fits it again. The script
  presses `0`.
