/**
 * Checks in a headless browser that clicks and strokes land where the pointer is: placing a point (W), edge
 * clicks (G) and the corner tool (E), with the photo at 1x, 4x, and 4x and panned, on displays of 1 and 2
 * pixels per CSS pixel, with and without precision mode (Shift), and that wheel and pan keep working meanwhile.
 *
 * The expected place comes from where the canvas really drew the photo, not from the app's own transform.
 * Then selects and deletes the placed edges, from the photo and from the Edges list.
 * Prints one line per check and fails when any is off. Takes under a minute.
 *
 * Usage: npx tsx scripts/edge-placement-check.ts [folder for screenshots]
 */
import * as fs from 'fs'
import type { Browser, Locator, Page } from 'playwright'
import { VIEWPORT, boxOf, openExample, placeWindow, pointInPhoto, settle, showPhoto, showWorkspace, withBrowser, zoomAt } from './app-driver'
import { HOVERED_COLOR } from '../src/components/image-viewer/renderers/curveDrawing'

type Spot = [number, number]
interface Uv { u: number; v: number }

const PHOTO = 'house1'
const CORNER = 'O'
const EDGE_ENDS = ['Y', 'WP1'] as const
const PRECISION = 0.12
const SHOTS = process.argv[2]
const VIEWS = { '1x': [0, false], '4x': [16, false], '4x panned': [16, true] } as const

const results: { where: string; what: string; off: number; limit: number }[] = []

/** Notes where the photo was last drawn in the image view */
async function watchDrawing(page: Page): Promise<void> {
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
async function under(page: Page, [x, y]: Spot): Promise<Uv & { scale: number }> {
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

interface PageProject {
  worldPoints: Set<{ imagePoints: Set<Uv & { cornerEdges?: { from: Uv; to: Uv }[] }> }>
  lines: Set<{ clicks: { size: number } & Iterable<Uv> }>
}

/** Everything placed so far: the newest point, its corner edges, and the newest line's clicks */
async function placed(page: Page): Promise<{ point: Uv; edges: { from: Uv; to: Uv }[]; clicks: Uv[] }> {
  return page.evaluate(async () => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    const project = getProject() as PageProject
    const marks = [...project.worldPoints].flatMap(p => [...p.imagePoints])
    const mark = marks[marks.length - 1]
    const lines = [...project.lines].filter(line => line.clicks.size > 0)
    return {
      point: { u: mark.u, v: mark.v },
      edges: (mark.cornerEdges ?? []).map(({ from, to }) => ({ from: { u: from.u, v: from.v }, to: { u: to.u, v: to.v } })),
      clicks: lines.length ? [...lines[lines.length - 1].clicks].map(({ u, v }) => ({ u, v })) : []
    }
  })
}

/** Waits until nothing matches, for at most three seconds; the check that follows counts what is left */
async function gone(locator: Locator): Promise<void> {
  await locator.first().waitFor({ state: 'detached', timeout: 3000 }).catch(() => undefined)
}

/** How many pixels of the image view have the colour of what is under the pointer */
async function hoverPixels(page: Page): Promise<number> {
  return page.evaluate(color => {
    const canvas = document.querySelector<HTMLCanvasElement>('.image-viewer canvas')!
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16))
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) count++
    return count
  }, HOVERED_COLOR)
}

const apart = (a: Uv | undefined, b: Uv) => a ? Math.hypot(a.u - b.u, a.v - b.v) : Infinity
const shifted = ([x, y]: Spot, dx: number, dy: number): Spot => [x + dx, y + dy]

async function checkView(browser: Browser, view: keyof typeof VIEWS, deviceScaleFactor: number): Promise<void> {
  const where = `${view}, ${deviceScaleFactor} px/px`
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'dark', deviceScaleFactor })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const note = (what: string, off: number, limit: number) => results.push({ where, what, off, limit })
  const shot = async (name: string) => {
    if (SHOTS && deviceScaleFactor === 1) await page.screenshot({ path: `${SHOTS}/${view.replace(' ', '-')}-${name}.png` })
  }
  const moveMouse = (at: Spot) => page.mouse.move(...at, { steps: 8 })
  const pan = async (from: Spot, dx: number, dy: number) => {
    await moveMouse(from)
    await page.mouse.down({ button: 'middle' })
    await moveMouse(shifted(from, dx, dy))
    await page.mouse.up({ button: 'middle' })
    await settle(page)
  }
  /** Holds Shift at `at`, moves on by (dx, dy), and returns where the precise pointer then is */
  const precise = async (at: Spot, dx: number, dy: number): Promise<Uv> => {
    await moveMouse(at)
    await page.keyboard.down('Shift')
    // The first move with Shift down is where the slow movement starts
    const from = shifted(at, 1, 0)
    await page.mouse.move(...from)
    const start = await under(page, from)
    await moveMouse(shifted(from, dx, dy))
    return { u: start.u + dx * PRECISION / start.scale, v: start.v + dy * PRECISION / start.scale }
  }

  try {
    await watchDrawing(page)
    await openExample(page)
    await showWorkspace(page, 'image')
    await showPhoto(page, PHOTO)
    const fitted = await pointInPhoto(page, PHOTO, CORNER)
    const directions = await Promise.all(EDGE_ENDS.map(async name => {
      const end = await pointInPhoto(page, PHOTO, name)
      const length = Math.hypot(end[0] - fitted[0], end[1] - fitted[1])
      return [(end[0] - fitted[0]) / length, (end[1] - fitted[1]) / length]
    }))
    const [steps, panned] = VIEWS[view]
    await zoomAt(page, fitted, steps)
    if (panned) await pan(fitted, 60, -70)
    const corner = panned ? shifted(fitted, 60, -70) : fitted
    const along = (edge: 0 | 1, distance: number): Spot =>
      shifted(corner, directions[edge][0] * distance, directions[edge][1] * distance)
    const { scale } = await under(page, corner)

    // W: the reference
    const free = shifted(corner, 90, -60)
    await page.keyboard.press('w')
    await page.mouse.click(...free)
    note('W click', apart((await placed(page)).point, await under(page, free)), 0.6 / scale)
    await page.keyboard.press('w')
    await moveMouse(shifted(corner, 70, -90))
    let expected = await precise(shifted(corner, 70, -90), 60, 40)
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.up('Shift')
    note('W click, precise', apart((await placed(page)).point, expected), 0.6 / scale)
    await page.keyboard.press('Escape')

    // G: a click, a precise click, and a short stroke
    await page.keyboard.press('g')
    await placeWindow(page, 960, 90)
    await page.mouse.click(...along(0, 120))
    note('G click', apart((await placed(page)).clicks[0], await under(page, along(0, 120))), 0.6 / scale)
    expected = await precise(along(0, 60), 60, 40)
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.up('Shift')
    note('G click, precise', apart((await placed(page)).clicks[1], expected), 0.6 / scale)
    await shot('G-precise')
    let before = (await placed(page)).clicks.length
    await pan(along(0, 90), 0, 20)
    note('G clicks added by a pan', (await placed(page)).clicks.length - before, 0)
    await pan(shifted(along(0, 90), 0, 20), 0, -20)
    before = (await placed(page)).clicks.length
    await moveMouse(along(0, 150))
    await page.mouse.down()
    await moveMouse(along(0, 168))
    await page.mouse.up()
    note('G short stroke, clicks missing', before + 2 - (await placed(page)).clicks.length, 0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    // E: a precise stroke, then one drawn with two clicks and a pan between them; wheel steps before placing
    await page.keyboard.press('e')
    const tool = await placeWindow(page, 960, 90)
    const edgeCount = async () => await tool.getByText(/^Edge \d:/).count()
    await moveMouse(along(0, 50))
    await page.mouse.down()
    const strokeEnd = await precise(along(0, 50), directions[0][0] * 300, directions[0][1] * 300)
    await shot('E-stroke')
    await page.mouse.up()
    await page.keyboard.up('Shift')
    note('E first stroke, edges missing', 1 - await edgeCount(), 0)

    await page.mouse.click(...along(1, 40)) // the start of a stroke drawn with two clicks
    await page.keyboard.down('Control')
    await moveMouse(along(1, 60))
    await page.mouse.down()
    await moveMouse(shifted(along(1, 60), 0, 25))
    await page.mouse.up()
    await page.keyboard.up('Control')
    await moveMouse(shifted(along(1, 100), 0, 25))
    note('E stroke ended by a ctrl pan', await edgeCount() - 1, 0)
    await page.mouse.click(...shifted(along(1, 100), 0, 25))
    note('E stroke across a pan, edges missing', 2 - await edgeCount(), 0)
    await moveMouse(shifted(corner, 0, 25))
    await page.mouse.wheel(0, -100)
    await settle(page)
    await page.mouse.wheel(0, 100)
    await settle(page)
    await shot('E-corner')
    await page.keyboard.press('Enter')
    await settle(page)
    const done = await placed(page)
    note('E edges stored missing', 2 - done.edges.length, 0)
    note('E precise stroke end', apart(done.edges[0]?.to, strokeEnd), 6)
    note('E corner', apart(done.point, await under(page, shifted(corner, 0, 25))), 6)
    note('wheel and pan while E is active', Math.abs((await under(page, corner)).scale / scale - 0.99), 0.02)
    await shot('E-placed')

    // Both edges are selected and deleted like any other entity, from the photo and from their list
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.locator('.btn-file-menu', { hasText: 'Entities' }).click()
    await page.locator('.entities-menu-dropdown .file-menu-item', { hasText: 'Edges' }).click()
    const list = await placeWindow(page, 690, 90)
    const rows = list.locator('.entity-table tbody tr')
    const isOnlySelected = async (kind: string) => {
      const selected = await list.locator('tr.selected').allTextContents()
      return selected.length === 1 && selected[0].includes(kind)
    }
    const onLine = shifted(along(0, 120), 0, 25)
    const onStroke = shifted(along(1, 70), 0, 25)
    await moveMouse(shifted(corner, -60, -120))
    await settle(page)
    const plain = await hoverPixels(page)
    await moveMouse(onLine)
    await settle(page)
    await shot('edge-hover')
    note('edge not highlighted under the pointer', Number(await hoverPixels(page) <= plain), 0)
    await page.mouse.click(...onLine)
    await settle(page)
    await shot('edge-selected')
    note('line edge not selected by a click', Number(!await isOnlySelected('Line edge')), 0)
    await page.mouse.click(...onStroke)
    await settle(page)
    note('corner not selected by a click', Number(!await isOnlySelected('Corner')), 0)
    await rows.filter({ hasText: 'Line edge' }).getByText('Line edge').click()
    await settle(page)
    note('line edge not selected in the list', Number(!await isOnlySelected('Line edge')), 0)
    await page.keyboard.press('Delete')
    await page.locator('.confirm-popover').getByTitle('Delete').click()
    await gone(rows.filter({ hasText: 'Line edge' }))
    note('line edges left after the Delete key', await rows.filter({ hasText: 'Line edge' }).count(), 0)
    await rows.filter({ hasText: 'Corner' }).getByTitle('Delete').click()
    await page.locator('.confirm-popover').getByTitle('Yes').click()
    await gone(rows.filter({ hasText: 'Corner' }))
    note('corners left after delete in the list', await rows.count(), 0)
  } catch (error) {
    note(error instanceof Error ? error.message.split('\n')[0] : String(error), Infinity, 0)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${view.replace(' ', '-')}-failed.png` })
  } finally {
    await context.close()
  }
}

if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
await withBrowser(async browser => {
  await Promise.all((Object.keys(VIEWS) as (keyof typeof VIEWS)[]).flatMap(view => [1, 2].map(dpr => checkView(browser, view, dpr))))
})
for (const { where, what, off, limit } of results.sort((a, b) => a.where.localeCompare(b.where))) {
  console.log(`${off <= limit ? 'ok  ' : 'FAIL'} ${where.padEnd(18)} ${what.padEnd(38)} ${off.toFixed(2)}`)
}
const failed = results.filter(({ off, limit }) => !(off <= limit)).length
console.log(`${results.length - failed} of ${results.length} right`)
if (failed) process.exitCode = 1
