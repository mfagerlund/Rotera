/**
 * Takes the screenshots of the help text (src/docs/about.md) and checks that the About window shows them.
 *
 * Starts its own dev server and a headless browser, opens the example project EXAMPLE in a fresh browser
 * profile per shot, sets up the view and saves the crop to public/docs/screenshots/<shot>.webp. No window
 * is ever opened. The Blender picture is rendered by a background Blender with the add-on from public/.
 *
 * Usage: npm run docs:screenshots [-- <shot> ...]   (all shots when none is named)
 *        BLENDER=<path to the executable> overrides the default Blender.
 */
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { execFile } from 'child_process'
import { chromium, type Browser, type Locator, type Page } from 'playwright'
import { createServer } from 'vite'

const EXAMPLE = 'Tower 2 With Roof'
const EXAMPLE_FILE = 'public/examples/Tower 2/Tower 2 With Roof.rotera'
const PORT = 5291
const URL = `http://localhost:${PORT}/`
const VIEWPORT = { width: 1280, height: 800 }
const OUT_DIR = 'public/docs/screenshots'
const MODAL_SHOT = 'docs/artifacts/about-modal.png'
const MAX_BYTES = 200 * 1024
const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.0/blender.exe'

interface Rect { x: number; y: number; width: number; height: number }
type Workspace = 'image' | 'world' | 'split'
type Overlay = 'vanishingLines' | 'vanishingPoints' | 'cameraVanishingGeometry' | 'planes'

// --- Driving the app -------------------------------------------------------------------------

/** Imports the example into an empty profile and opens it with a narrow image list */
async function openExample(page: Page): Promise<void> {
  await page.goto(URL)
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

async function showWorkspace(page: Page, workspace: Workspace): Promise<void> {
  await page.locator('.workspace-tab').nth(['image', 'world', 'split'].indexOf(workspace)).click()
  await settle(page)
}

/** Shows one photo in the image view, fitted to the panel */
async function showPhoto(page: Page, viewpointName: string): Promise<void> {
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

async function hideOverlays(page: Page, ...overlays: Overlay[]): Promise<void> {
  await page.evaluate(async names => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    for (const name of names) getProject().viewSettings.visibility[name] = false
  }, overlays)
  await settle(page)
}

/** Page position of a world point in the fitted photo */
async function pointInPhoto(page: Page, viewpointName: string, pointName: string): Promise<[number, number]> {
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
async function zoomAt(page: Page, [x, y]: [number, number], steps: number): Promise<void> {
  await page.mouse.move(x, y)
  for (let i = 0; i < Math.abs(steps); i++) {
    await page.mouse.wheel(0, steps > 0 ? -100 : 100)
    await page.waitForTimeout(60) // each step starts from the zoom drawn last
  }
  await settle(page)
}

/** Leaves some air around a photo that fills its view */
async function zoomOutOnce(page: Page, view: string): Promise<void> {
  const box = await boxOf(page.locator(view))
  await zoomAt(page, [box.x + box.width / 2, box.y + box.height / 2], -1)
  await page.mouse.move(5, 5)
}

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: 5 })
  await page.mouse.up()
}

/** The world view seen from an angle, zoomed in to at least `zoom` pixels per unit, with the points centred */
async function orbitWorldView(page: Page, zoom: number): Promise<Rect> {
  const canvas = await visibleWorldView(page)
  const center: [number, number] = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2]
  await page.getByRole('button', { name: 'Reset Pan' }).click()
  await page.waitForTimeout(600)
  await page.mouse.move(...center)
  while (await worldZoom(page) < zoom) {
    await page.mouse.wheel(0, -100)
    await page.waitForTimeout(60)
  }
  const scale = await worldZoom(page)

  const [turn, tilt] = [60, 30]
  const corner = await emptySpot(page, canvas)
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
  const start = await emptySpot(page, canvas)
  await page.keyboard.down('Control')
  await drag(page, start, [
    start[0] + center[0] - (whole.x + whole.width / 2) - right * scale,
    start[1] + center[1] - (whole.y + whole.height / 2) + up * scale
  ])
  await page.keyboard.up('Control')
  await page.mouse.move(5, 5)
  await settle(page)
  return canvas
}

/** A place along the edge of the world view where a drag moves the view instead of selecting something */
async function emptySpot(page: Page, canvas: Rect): Promise<[number, number]> {
  for (const x of [canvas.x + 20, canvas.x + canvas.width / 2, canvas.x + canvas.width - 20]) {
    for (const y of [canvas.y + 20, canvas.y + canvas.height / 2]) {
      await page.mouse.move(x, y)
      await settle(page)
      const cursor = await page.locator('.world-view-canvas').evaluate((el: HTMLElement) => el.style.cursor)
      if (cursor !== 'pointer') return [x, y]
    }
  }
  throw new Error('No empty spot in the world view')
}

/** The world view without the strip that lies behind the status bar */
async function visibleWorldView(page: Page): Promise<Rect> {
  const canvas = await boxOf(page.locator('.world-view-canvas'))
  const statusBar = await boxOf(page.locator('.status-bar'))
  return { ...canvas, height: Math.min(canvas.height, statusBar.y - canvas.y) }
}

async function worldZoom(page: Page): Promise<number> {
  return Number((await page.locator('.world-view-info .view-state').innerText()).match(/Zoom: (\d+)/)![1])
}

/** Moves the open floating window so its top left corner is at the given page position */
async function placeWindow(page: Page, x: number, y: number): Promise<Locator> {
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
async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(250)
}

async function boxOf(locator: Locator): Promise<Rect> {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`Not visible: ${locator}`)
  return box
}

function around([x, y]: [number, number], width: number, height: number): Rect {
  return { x: x - width / 2, y: y - height / 2, width, height }
}

/** The smallest rectangle around all given ones, with a margin */
function union(margin: number, ...rects: Rect[]): Rect {
  const left = Math.min(...rects.map(r => r.x)) - margin
  const top = Math.min(...rects.map(r => r.y)) - margin
  const right = Math.max(...rects.map(r => r.x + r.width)) + margin
  const bottom = Math.max(...rects.map(r => r.y + r.height)) + margin
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// --- The shots: each starts from the freshly opened example and returns what to crop to --------

const WHOLE_WINDOW: Rect = { x: 0, y: 0, ...VIEWPORT }

const SHOTS: Record<string, (page: Page) => Promise<Rect>> = {
  'overview': async page => {
    await showWorkspace(page, 'image')
    await showPhoto(page, 'house1')
    await hideOverlays(page, 'vanishingPoints')
    await zoomOutOnce(page, '.image-viewer')
    await page.getByText('Saved', { exact: true }).waitFor()
    return WHOLE_WINDOW
  },

  'interface-views': async page => {
    await showWorkspace(page, 'split')
    await hideOverlays(page, 'vanishingPoints', 'cameraVanishingGeometry')
    await zoomOutOnce(page, '.image-viewer')
    await orbitWorldView(page, 15)
    await page.getByText('Saved', { exact: true }).waitFor()
    return WHOLE_WINDOW
  },

  'world-point': async page => {
    const corner = await openPhoto(page, 'house1', 'Y')
    await zoomAt(page, corner, 8)
    await page.mouse.move(5, 5)
    return around(corner, 560, 340)
  },

  'viewpoint': async page => {
    await showWorkspace(page, 'world')
    await page.locator('.world-view select').selectOption({ label: 'house1' })
    await page.waitForTimeout(700)
    await zoomOutOnce(page, '.world-view-canvas')
    return visibleWorldView(page)
  },

  'image-point': async page => {
    const corner = await openPhoto(page, 'house1', 'Y')
    await zoomAt(page, corner, 4)
    await page.mouse.click(...corner, { button: 'right' })
    const editor = await placeWindow(page, corner[0] + 90, 90)
    return union(8, around(corner, 300, 300), await boxOf(editor))
  },

  'lines': async page => {
    await showWorkspace(page, 'world')
    return orbitWorldView(page, 18)
  },

  'edge': async page => {
    const bottom = await openPhoto(page, 'house1', 'O')
    const top = await pointInPhoto(page, 'house1', 'Y')
    const between = (t: number): [number, number] => [0, 1].map(i => bottom[i] + (top[i] - bottom[i]) * t) as [number, number]
    await page.mouse.click(...between(0.4)) // selects the line
    await page.keyboard.press('g')
    const tool = await placeWindow(page, bottom[0] + 90, top[1])
    await drag(page, between(0.25), between(0.75))
    await tool.getByText('2 clicks in this image').waitFor()
    await page.mouse.move(5, 5)
    await settle(page)
    return union(8, around(bottom, 160, 120), around(top, 160, 120), await boxOf(tool))
  },

  'rectangle': async page => {
    const corners: [number, number][] = [await openPhoto(page, 'house1', 'Y')]
    for (const name of ['WP4', 'WP1', 'O']) corners.push(await pointInPhoto(page, 'house1', name))
    await page.keyboard.press('r')
    const tool = await placeWindow(page, corners[1][0] + 90, corners[0][1])
    await tool.getByLabel('Size').selectOption('custom')
    for (const [label, size] of [['Width', '10'], ['Height', '20']]) {
      await tool.getByLabel(label).fill(size)
      await tool.getByLabel(label).press('Tab')
    }
    for (const corner of corners) await page.mouse.click(...corner)
    await page.mouse.move(5, 5)
    await settle(page)
    return union(8, ...corners.map(corner => around(corner, 100, 80)), await boxOf(tool))
  },

  'constraint-coordinate': async page => {
    const origin = await openPhoto(page, 'house1', 'O')
    await page.mouse.click(...origin, { button: 'right' })
    const editor = await placeWindow(page, 700, 90)
    return union(8, await boxOf(editor))
  },

  'constraint-distance': async page => {
    const editor = await openLineEditor(page)
    const [bottom, top] = [await pointInPhoto(page, 'house1', 'O'), await pointInPhoto(page, 'house1', 'Y')]
    return union(8, around(bottom, 160, 40), around(top, 160, 60), await boxOf(editor))
  },

  'constraint-axis': async page => {
    const editor = await boxOf(await openLineEditor(page))
    const floating = page.locator('[data-floating-window="true"]').last()
    const points = await boxOf(floating.getByText('Point 1', { exact: true }))
    const buttons = await boxOf(floating.getByRole('button', { name: 'YZ', exact: true }))
    return { x: editor.x, width: editor.width, y: points.y - 12, height: buttons.y + buttons.height - points.y + 18 }
  },

  'constraint-coplanar': async page => {
    await openPhoto(page, 'house1', 'Y')
    await page.locator('.entity-status-item[title*="coplanar" i]').click()
    await page.locator('[data-floating-window="true"]').getByTitle('Edit').first().click()
    const editor = await placeWindow(page, 860, 90)
    return union(8, await boxOf(editor))
  }
}

/** Shows a photo without helper overlays; returns the page position of one of its points */
async function openPhoto(page: Page, viewpointName: string, pointName: string): Promise<[number, number]> {
  await showWorkspace(page, 'image')
  await showPhoto(page, viewpointName)
  await hideOverlays(page, 'vanishingPoints', 'cameraVanishingGeometry', 'vanishingLines')
  return pointInPhoto(page, viewpointName, pointName)
}

/** Opens the editor of the 20 units long vertical line O-Y */
async function openLineEditor(page: Page): Promise<Locator> {
  const from = await openPhoto(page, 'house1', 'O')
  const to = await pointInPhoto(page, 'house1', 'Y')
  await page.mouse.click((from[0] * 0.6 + to[0] * 0.4), (from[1] * 0.6 + to[1] * 0.4), { button: 'right' })
  return placeWindow(page, from[0] + 90, 350)
}

// --- Pictures that are not screenshots ----------------------------------------------------------

/** One camera sees the direction only; several cameras that share points give positions */
function comparisonDiagram(): string {
  type Vec = [number, number]
  const box = (x: number, y: number, color: string) => {
    const front: Vec[] = [[x - 45, y - 20], [x + 15, y], [x + 15, y + 70], [x - 45, y + 50]]
    const side: Vec[] = [[x + 15, y], [x + 55, y - 25], [x + 55, y + 45], [x + 15, y + 70]]
    const top: Vec[] = [[x - 45, y - 20], [x - 5, y - 45], [x + 55, y - 25], [x + 15, y]]
    const face = (points: Vec[], opacity: number) =>
      `<polygon points="${points.map(p => p.join()).join(' ')}" fill="${color}" fill-opacity="${opacity}" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`
    return face(front, 0.18) + face(side, 0.3) + face(top, 0.1)
  }
  const camera = ([x, y]: Vec, degrees: number, color: string) =>
    `<g transform="translate(${x} ${y}) rotate(${degrees})" fill="#252a33" stroke="${color}" stroke-width="2.5" stroke-linejoin="round">
      <rect x="-34" y="-13" width="32" height="26" rx="4"/><path d="M-2 -5 L14 -13 V13 L-2 5 Z"/></g>`
  const ray = ([x1, y1]: Vec, [x2, y2]: Vec, color: string, dash = '') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.5" stroke-dasharray="${dash}" opacity="0.8"/>`
  const text = (x: number, y: number, size: number, color: string, value: string, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="middle">${value}</text>`
  const dot = ([x, y]: Vec) => `<circle cx="${x}" cy="${y}" r="5" fill="#ffd54a" stroke="#15181d" stroke-width="1.5"/>`

  const [single, orange, green, violet] = ['#5aa9ff', '#ff9d5c', '#58d08b', '#b58cff']
  const panel = (x: number) => `<rect x="${x}" y="12" width="376" height="336" rx="10" fill="#1d2129" stroke="#343b47"/>`

  const vanishing: Vec = [352, 118]
  const oneCamera: Vec = [88, 250]
  const shared: Vec[] = [[555, 150], [615, 170], [655, 145], [615, 240]]
  const cameras: [Vec, number, string][] = [[[450, 270], -28, orange], [[600, 296], -90, green], [[752, 250], 205, violet]]

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="360" font-family="Segoe UI, Arial, sans-serif">
    <rect width="800" height="360" fill="#15181d"/>${panel(12)}${panel(412)}
    ${text(200, 44, 18, '#fff', 'One image', 600)}${text(600, 44, 18, '#fff', 'Several linked images', 600)}
    ${box(210, 160, '#8b95a5')}
    ${([[165, 140], [225, 160], [225, 230], [165, 210]] as Vec[]).slice(1, 3).map(p => ray(p, vanishing, single, '5 5')).join('')}
    ${camera(oneCamera, -30, single)}
    ${text(330, 104, 13, single, 'vanishing point')}<circle cx="${vanishing[0]}" cy="${vanishing[1]}" r="4" fill="${single}"/>
    ${text(200, 308, 14, '#c3cad5', 'Vanishing lines give the camera')}
    ${text(200, 330, 14, '#c3cad5', 'direction and focal length')}
    ${box(600, 170, '#8b95a5')}
    ${cameras.map(([at, , color]) => shared.map(p => ray(at, p, color)).join('')).join('')}
    ${cameras.map(c => camera(...c)).join('')}${shared.map(dot).join('')}
    ${text(600, 74, 14, '#c3cad5', 'Shared points give every camera and')}
    ${text(600, 94, 14, '#c3cad5', 'the 3D position of each point')}
  </svg>`
}

async function drawComparison(page: Page): Promise<Buffer> {
  await page.setContent(`<body style="margin:0">${comparisonDiagram()}</body>`)
  return page.locator('svg').screenshot()
}

async function renderBlender(): Promise<Buffer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotera-docs-'))
  try {
    const out = path.join(dir, 'render.png')
    const args = [
      '--background', '--factory-startup', '--python-exit-code', '1', '--python', 'scripts/docs-blender-scene.py',
      '--', path.resolve(EXAMPLE_FILE), path.resolve('public/rotera_importer.py'), out
    ]
    await new Promise<void>((resolve, reject) => {
      execFile(BLENDER, args, { windowsHide: true }, (error, stdout, stderr) =>
        error || !fs.existsSync(out) ? reject(new Error(`Blender rendered nothing:\n${stdout}\n${stderr}`)) : resolve())
    })
    return fs.readFileSync(out)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// --- Running --------------------------------------------------------------------------------------

/** Saves a PNG as WebP, encoded by the browser */
async function saveWebp(page: Page, name: string, png: Buffer): Promise<void> {
  const webp = await page.evaluate(async source => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    return canvas.toDataURL('image/webp', 0.9).split(',')[1]
  }, `data:image/png;base64,${png.toString('base64')}`)
  const bytes = Buffer.from(webp, 'base64')
  if (bytes.length > MAX_BYTES) throw new Error(`${name} is ${bytes.length} bytes, the limit is ${MAX_BYTES}`)
  fs.writeFileSync(path.join(OUT_DIR, `${name}.webp`), bytes)
  console.log(`${name.padEnd(24)} ${(bytes.length / 1024).toFixed(0)} KB`)
}

async function take(browser: Browser, name: string): Promise<void> {
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'dark' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    if (name === 'fspy-comparison') return await saveWebp(page, name, await drawComparison(page))
    if (name === 'blender-export') return await saveWebp(page, name, await renderBlender())
    await openExample(page)
    const clip = await SHOTS[name](page)
    await saveWebp(page, name, await page.screenshot({ clip }))
  } catch (error) {
    await page.screenshot({ path: path.join(os.tmpdir(), `rotera-docs-${name}-failed.png`) })
    throw new Error(`${name}: ${error instanceof Error ? error.message : error}`)
  } finally {
    await context.close()
  }
}

/** Opens the About window and fails on any picture that does not load */
async function checkModal(browser: Browser): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
  await openExample(page)
  await page.locator('.btn-help').click()
  const images = page.locator('.about-modal__content img')
  const count = await images.count()
  const referenced = fs.readFileSync('src/docs/about.md', 'utf8').match(/!\[/g)?.length ?? 0
  if (count !== referenced) throw new Error(`The About window has ${count} images, about.md has ${referenced}`)
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded()
    const loaded = await image.evaluate((el: HTMLImageElement) => el.decode().then(() => el.naturalWidth > 0, () => false))
    if (!loaded) throw new Error(`Broken image in the About window: ${await image.getAttribute('src')}`)
  }
  await page.locator('.about-modal__content').evaluate(el => { el.scrollTop = 0 })
  await settle(page)
  await page.screenshot({ path: MODAL_SHOT })
  console.log(`About window: ${count} images, all loaded`)
}

const ALL = [...Object.keys(SHOTS), 'fspy-comparison', 'blender-export']
const wanted = process.argv.length > 2 ? process.argv.slice(2) : ALL
const unknown = wanted.filter(name => !ALL.includes(name))
if (unknown.length) throw new Error(`Unknown shot: ${unknown.join(', ')}. Shots: ${ALL.join(', ')}`)

fs.mkdirSync(OUT_DIR, { recursive: true })
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
try {
  const failures = (await Promise.allSettled(wanted.map(name => take(browser, name))))
    .flatMap(result => result.status === 'rejected' ? [String(result.reason)] : [])
  if (failures.length) throw new Error(failures.join('\n'))
  await checkModal(browser)
} finally {
  await browser.close()
  await server.close()
}
