/** Drives the app in a headless browser, on a dev server of its own. No window is ever opened. */
import { chromium, type Browser, type Locator, type Page } from 'playwright'
import { createServer } from 'vite'
import { HOVER_COLOR } from '../src/components/image-viewer/renderers/curveDrawing'

const EXAMPLE = 'Tower 2 With Roof'
const PORT = 5291
export const VIEWPORT = { width: 1280, height: 800 }

export type Spot = [number, number]
export interface Uv { u: number; v: number }
type Workspace = 'image' | 'world' | 'split'
export interface Rect { x: number; y: number; width: number; height: number }
/** Imports one example (its name as the import dialog shows it) into an empty profile and opens it with a narrow image list */
export async function openExample(page: Page, example = EXAMPLE): Promise<void> {
  await page.goto(`http://localhost:${PORT}/`)
  await page.getByRole('button', { name: 'Import Examples' }).click()
  await page.getByRole('button', { name: 'Select None' }).click()
  await page.locator('.examples-modal__item').filter({ has: page.getByText(example, { exact: true }) }).click()
  await page.getByRole('button', { name: /^Import 1/ }).click()
  await page.locator('.project-browser__modal-actions').getByRole('button', { name: 'Close' }).click()
  await page.getByText('Examples', { exact: true }).first().click()
  await page.locator('.project-browser__item--project').first().click()
  await page.locator('.workspace-tab').first().waitFor()

  const handle = await boxOf(page.locator('.sidebar-resize-handle').first())
  await drag(page, [handle.x + handle.width / 2, 400], [250, 400])
}

export async function showWorkspace(page: Page, workspace: Workspace): Promise<void> {
  await page.locator('.workspace-tab').nth(['image', 'world', 'split'].indexOf(workspace)).click()
  await settle(page)
}

/** Shows one photo in the image view, fitted to the panel */
export async function showPhoto(page: Page, viewpointName: string): Promise<void> {
  const thumbnail = page.locator('.image-thumbnail').nth(await photoIndex(page, viewpointName))
  await thumbnail.click({ position: { x: 12, y: 80 } }) // beside the points drawn on it
  await page.keyboard.press('0') // fits the photo to the panel's present size
  await settle(page)
}

async function photoIndex(page: Page, viewpointName: string): Promise<number> {
  return page.evaluate(async name => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    return Array.from(getProject().viewpoints as Set<{ name: string }>).findIndex(v => v.name === name)
  }, viewpointName)
}

/** Page position of a world point in the fitted photo */
export async function pointInPhoto(page: Page, viewpointName: string, pointName: string): Promise<[number, number]> {
  const point = await page.evaluate(async ([viewpoint, name]) => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    const camera = Array.from(getProject().viewpoints as Set<PagePhoto>).find(v => v.name === viewpoint)!
    const mark = Array.from(camera.imagePoints).find(ip => ip.worldPoint.getName() === name)!
    return { u: mark.u, v: mark.v, width: camera.imageWidth, height: camera.imageHeight }
  }, [viewpointName, pointName])
  const view = await boxOf(page.locator('.image-viewer'))
  const scale = Math.min(view.width / point.width, view.height / point.height, 1)
  return [
    view.x + view.width / 2 + (point.u - point.width / 2) * scale,
    view.y + view.height / 2 + (point.v - point.height / 2) * scale
  ]
}

interface PagePhoto {
  name: string
  imageWidth: number
  imageHeight: number
  imagePoints: Set<{ u: number; v: number; worldPoint: { getName(): string } }>
}

/** Zooms with the wheel, `steps` notches in (out when negative), keeping the given page position still */
export async function zoomAt(page: Page, [x, y]: [number, number], steps: number): Promise<void> {
  await page.mouse.move(x, y)
  for (let i = 0; i < Math.abs(steps); i++) {
    await page.mouse.wheel(0, steps > 0 ? -100 : 100)
    await page.waitForTimeout(60) // each step starts from the zoom drawn last
  }
  await settle(page)
}

export async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: 5 })
  await page.mouse.up()
}

/** Moves the open floating window so its top left corner is at the given page position */
export async function placeWindow(page: Page, x: number, y: number): Promise<Locator> {
  const floating = page.locator('[data-floating-window="true"]').last()
  await floating.waitFor()
  await settle(page)
  const header = await boxOf(floating.locator('.floating-window-header'))
  const box = await boxOf(floating)
  await drag(page, [header.x + 60, header.y + 10], [x + header.x - box.x + 60, y + header.y - box.y + 10])
  await settle(page)
  return floating
}

/** Opens an entity list from the Entities menu, with its top left corner at the given page position */
export async function openList(page: Page, label: string, x: number, y: number): Promise<Locator> {
  await page.locator('.btn-file-menu', { hasText: 'Entities' }).click()
  await page.locator('.entities-menu-dropdown .file-menu-item').filter({ has: page.getByText(label, { exact: true }) }).click()
  return placeWindow(page, x, y)
}

/** Notes where the photo was last drawn in the image view */
export async function watchDrawing(page: Page): Promise<void> {
  await page.addInitScript(`
    const draw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (args.length === 5 && this.canvas.closest('.image-viewer')) {
        window.__photo = { x: args[1], y: args[2], scale: args[3] / args[0].naturalWidth }
      }
      return draw.apply(this, args)
    }`)
}

/** The image position under a page position, from where the photo was drawn */
export async function under(page: Page, [x, y]: Spot): Promise<Uv & { scale: number }> {
  return page.evaluate(([px, py]) => {
    const photo = (window as unknown as { __photo: { x: number; y: number; scale: number } }).__photo
    const canvas = document.querySelector<HTMLCanvasElement>('.image-viewer canvas')!
    const box = canvas.getBoundingClientRect()
    const perCss = canvas.width / box.width
    return {
      u: ((px - box.left) * perCss - photo.x) / photo.scale,
      v: ((py - box.top) * perCss - photo.y) / photo.scale,
      scale: photo.scale
    }
  }, [x, y])
}

/** Waits until nothing matches, for at most three seconds; the check that follows counts what is left */
export async function gone(locator: Locator): Promise<void> {
  await locator.first().waitFor({ state: 'detached', timeout: 3000 }).catch(() => undefined)
}

/** How many pixels of the image view have the colour of what is under the pointer */
export async function hoverPixels(page: Page): Promise<number> {
  return page.evaluate(color => {
    const canvas = document.querySelector<HTMLCanvasElement>('.image-viewer canvas')!
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16))
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) count++
    return count
  }, HOVER_COLOR)
}

type Overlay = 'edges' | 'vanishingPoints' | 'cameraVanishingGeometry' | 'planes'

/** Turns off things drawn over the photo */
export async function hideOverlays(page: Page, ...overlays: Overlay[]): Promise<void> {
  await page.evaluate(async names => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    for (const name of names) getProject().viewSettings.visibility[name] = false
  }, overlays)
  await settle(page)
}

/** The world view turned and tilted by a drag of that many pixels, zoomed to the first wheel step at or above `zoom` pixels per unit, with the points centred */
export async function orbitWorldView(page: Page, zoom: number, [turn, tilt]: Spot = [60, 30]): Promise<Rect> {
  const canvas = await visibleWorldView(page)
  const center: [number, number] = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2]
  await page.getByRole('button', { name: 'Reset Pan' }).click()
  await page.waitForTimeout(600)
  await page.mouse.move(...center)
  for (const [wheel, wanted] of [[100, (now: number) => now <= zoom], [-100, (now: number) => now >= zoom]] as const) {
    while (!wanted(await worldZoom(page))) {
      await page.mouse.wheel(0, wheel)
      await page.waitForTimeout(60)
    }
  }
  const scale = await worldZoom(page)

  const corner = await emptySpot(page, canvas, [turn, tilt])
  await drag(page, corner, [corner[0] + turn, corner[1] + tilt])

  const [x, y, z] = await page.evaluate(async () => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    const points = Array.from(getProject().worldPoints as Set<{ optimizedXyz: number[] }>, p => p.optimizedXyz)
    return [0, 1, 2].map(axis => {
      const values = points.map(p => p[axis])
      return (Math.min(...values) + Math.max(...values)) / 2
    })
  })
  const [aroundX, aroundY] = [tilt * 0.01, turn * 0.01] // the view turns 0.01 rad per pixel
  const up = y * Math.cos(aroundX) - z * Math.sin(aroundX)
  const depth = y * Math.sin(aroundX) + z * Math.cos(aroundX)
  const right = x * Math.cos(aroundY) + depth * Math.sin(aroundY)
  const whole = await boxOf(page.locator('.world-view-canvas'))
  const by: Spot = [
    center[0] - (whole.x + whole.width / 2) - right * scale,
    center[1] - (whole.y + whole.height / 2) + up * scale
  ]
  const start = await emptySpot(page, canvas, by)
  await page.keyboard.down('Control')
  await drag(page, start, [start[0] + by[0], start[1] + by[1]])
  await page.keyboard.up('Control')
  await page.mouse.move(5, 5)
  await settle(page)
  return canvas
}

/** A place in the world view where a drag of that many pixels moves the view instead of selecting something, and stays in the view */
export async function emptySpot(page: Page, canvas: Rect, by: Spot = [0, 0]): Promise<[number, number]> {
  const places = (from: number, size: number, move: number) =>
    [from + 20, from + size / 2, from + size - 20].filter(at => at + move > from && at + move < from + size)
  for (const x of places(canvas.x, canvas.width, by[0])) {
    for (const y of places(canvas.y, canvas.height, by[1])) {
      await page.mouse.move(x, y)
      await settle(page)
      const cursor = await page.locator('.world-view-canvas').evaluate((el: HTMLElement) => el.style.cursor)
      if (cursor !== 'pointer') return [x, y]
    }
  }
  throw new Error('No empty spot in the world view')
}

/** The world view without the strip that lies behind the status bar */
export async function visibleWorldView(page: Page): Promise<Rect> {
  const canvas = await boxOf(page.locator('.world-view-canvas'))
  const statusBar = await boxOf(page.locator('.status-bar'))
  return { ...canvas, height: Math.min(canvas.height, statusBar.y - canvas.y) }
}

async function worldZoom(page: Page): Promise<number> {
  return Number((await page.locator('.world-view-info .view-state').innerText()).match(/Zoom: ([\d.]+)/)![1])
}

/** Lets animations and canvas redraws finish */
export async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(250)
}

export async function boxOf(locator: Locator): Promise<Rect> {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`Not visible: ${locator}`)
  return box
}

/** Starts the dev server and the browser, and stops both when `run` is done */
export async function withBrowser(run: (browser: Browser) => Promise<void>, browserArgs: string[] = []): Promise<void> {
  const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' })
  await server.listen()
  const browser = await chromium.launch({ args: browserArgs })
  try {
    await run(browser)
  } finally {
    await browser.close()
    await server.close()
  }
}
