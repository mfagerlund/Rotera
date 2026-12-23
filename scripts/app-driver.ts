/** Drives the app in a headless browser, on a dev server of its own. No window is ever opened. */
import { chromium, type Browser, type Locator, type Page } from 'playwright'
import { createServer } from 'vite'

const EXAMPLE = 'Tower 2 With Roof'
const PORT = 5291
export const VIEWPORT = { width: 1280, height: 800 }

type Workspace = 'image' | 'world' | 'split'
export interface Rect { x: number; y: number; width: number; height: number }
/** Imports the example into an empty profile and opens it with a narrow image list */
export async function openExample(page: Page): Promise<void> {
  await page.goto(`http://localhost:${PORT}/`)
  await page.getByRole('button', { name: 'Import Examples' }).click()
  await page.getByRole('button', { name: 'Select None' }).click()
  await page.locator('.examples-modal__item').filter({ has: page.getByText(EXAMPLE, { exact: true }) }).click()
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
export async function withBrowser(run: (browser: Browser) => Promise<void>): Promise<void> {
  const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' })
  await server.listen()
  const browser = await chromium.launch()
  try {
    await run(browser)
  } finally {
    await browser.close()
    await server.close()
  }
}
