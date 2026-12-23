/**
 * Checks in a headless browser that every kind of entity in the registry (src/components/entities/entity-kinds.tsx)
 * can be hovered, selected, renamed and deleted in the same way. Each kind gets a project with two entities of its
 * own. The first is hovered and clicked in the photo and deleted with the Delete key, the second is hovered,
 * renamed and deleted in its list. A kind without a scene here fails.
 * Prints one line per check. Takes under a minute.
 *
 * Usage: npx tsx scripts/entity-check.ts [folder for screenshots]
 */
import * as fs from 'fs'
import type { Browser, Page } from 'playwright'
import {
  boxOf, gone, hoverPixels, openExample, openList, settle, showPhoto, showWorkspace, under, watchDrawing, withBrowser,
  VIEWPORT as NARROW,
  type Spot, type Uv
} from './app-driver'

const PHOTO = 'house1'
const VIEWPORT = { width: 1800, height: 900 }
const SHOTS = process.argv[2]
/** These have no mark of their own in a photo: they are shown by highlighting their points */
const ONLY_IN_LIST = ['imagePoint', 'coplanarConstraint', 'constraint']

/** Kinds with more than one source: each gets a run of its own */
const SCENES: Record<string, string[]> = { edge: ['edge', 'axisEdge'] }

const results: { kind: string; what: string; right: boolean }[] = []

interface Kind { kind: string; label: string; canRename: boolean }

async function kindsInRegistry(browser: Browser): Promise<Kind[]> {
  const page = await browser.newPage()
  await page.goto('http://localhost:5291/')
  const kinds = await page.evaluate(async () => {
    const { ENTITY_KIND_NAMES, entityKind } = await import(/* @vite-ignore */ '/src/components/entities/entity-kinds.tsx')
    return (ENTITY_KIND_NAMES as string[]).map(kind => {
      const { label, rename } = entityKind(kind)
      return { kind, label, canRename: Boolean(rename) }
    })
  })
  await page.close()
  return kinds
}

/** Empties the project except for its photos and adds two entities of the scene. Returns where to point at the first. */
async function buildScene(page: Page, scene: string): Promise<Uv> {
  return page.evaluate(async ([wanted, photo]) => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const [{ getProject }, { WorldPoint }, { Line }, { Circle }, constraints, markers, { createRectangle }] =
      await Promise.all([
        '/src/store/project-store.ts', '/src/entities/world-point/index.ts', '/src/entities/line/index.ts',
        '/src/entities/circle/index.ts', '/src/entities/constraints/index.ts',
        '/src/calibration/apply-marker.ts', '/src/calibration/rectangle.ts'
      ].map(load))
    const project = getProject()
    for (const constraint of [...project.constraints]) project.removeConstraint(constraint)
    for (const line of [...project.lines]) project.removeLine(line)
    for (const imagePoint of [...project.imagePoints]) {
      imagePoint.viewpoint.removeImagePoint(imagePoint)
      imagePoint.worldPoint.removeImagePoint(imagePoint)
      project.removeImagePoint(imagePoint)
    }
    for (const point of [...project.worldPoints]) project.removeWorldPoint(point)
    for (const viewpoint of project.viewpoints) {
      for (const stroke of [...viewpoint.axisStrokes]) viewpoint.removeAxisStroke(stroke)
    }
    const camera = [...project.viewpoints].find(v => v.name === photo)
    const size = camera.imageWidth * 0.12

    const addPoint = (name: string, at?: { u: number; v: number }) => {
      const point = WorldPoint.create(name, { lockedXyz: [null, null, null] })
      project.addWorldPoint(point)
      if (at) markers.markPoint(project, camera, point, at)
      return point
    }
    const addLine = (name: string, a: unknown, b: unknown) => {
      const line = Line.create(name, a, b)
      project.addLine(line)
      return line
    }

    /** Adds one entity in the square whose top left corner is (u, v); returns a place on its mark */
    const add = (name: string, u: number, v: number) => {
      const at = (x: number, y: number) => ({ u: u + x * size, v: v + y * size })
      const square = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]
      const corners = () => square.map((corner, i) => addPoint(`${name}${i}`, corner))
      const scenes: Record<string, () => { u: number; v: number }> = {
        point: () => { addPoint(name, at(0, 0)); return at(0, 0) },
        imagePoint: () => { addPoint(name, at(0, 0)); return at(0, 0) },
        line: () => {
          addLine(name, addPoint(`${name}a`, at(0, 0)), addPoint(`${name}b`, at(1, 0.4)))
          return at(0.5, 0.2)
        },
        edge: () => {
          const line = addLine(name, addPoint(`${name}a`), addPoint(`${name}b`))
          for (const { u, v } of [at(0, 0), at(0.5, 0.2), at(1, 0.4)]) line.clicks.add(camera, u, v)
          return at(0.5, 0.2)
        },
        axisEdge: () => {
          camera.addAxisStroke('x', { from: at(0, 0), to: at(1, 0.4) })
          return at(0.5, 0.2)
        },
        arucoMarker: () => {
          const marker = markers.createMarker(project, 7, 0.1, 'floor')
          markers.placeMarkerCorners(project, camera, marker, square)
          return at(0.5, 0)
        },
        circle: () => {
          const circle = Circle.create(name, addPoint(`${name} centre`, at(0.5, 0.5)))
          project.addCircle(circle)
          for (const { u, v } of [at(0, 0.5), at(0.5, 0), at(1, 0.5), at(0.5, 1)]) circle.clicks.add(camera, u, v)
          return at(1, 0.5)
        },
        rectangle: () => {
          createRectangle(project, camera, square, { width: 2, height: 1 }, 'floor')
          return at(0.5, 0.5)
        },
        coplanarConstraint: () => {
          project.addConstraint(constraints.CoplanarPointsConstraint.create(name, corners()))
          return at(0, 0)
        },
        constraint: () => {
          const [a, b, c, d] = corners()
          const lines = [addLine(`${name} top`, a, b), addLine(`${name} bottom`, d, c)]
          project.addConstraint(constraints.ParallelLinesConstraint.create(name, ...lines))
          return at(0, 0)
        }
      }
      if (!scenes[wanted]) throw new Error(`No scene for ${wanted} in scripts/entity-check.ts`)
      return scenes[wanted]()
    }
    const spot = add('First', camera.imageWidth * 0.2, camera.imageHeight * 0.2)
    add('Second', camera.imageWidth * 0.2, camera.imageHeight * 0.6)
    return spot
  }, [scene, PHOTO])
}

/** What the image view shows, to compare */
async function drawing(page: Page): Promise<string> {
  return page.evaluate(() => document.querySelector<HTMLCanvasElement>('.image-viewer canvas')!.toDataURL())
}

/** Page position of a place in the photo */
async function onPage(page: Page, { u, v }: Uv): Promise<Spot> {
  const [a, b] = [await under(page, [0, 0]), await under(page, [100, 100])]
  return [100 * (u - a.u) / (b.u - a.u), 100 * (v - a.v) / (b.v - a.v)]
}

async function checkKind(browser: Browser, { kind, label, canRename }: Kind, scene: string): Promise<void> {
  const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: 'dark' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const note = (what: string, right: boolean) => results.push({ kind: scene, what, right })
  const shot = async (name: string) => {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${scene}-${name}.png` })
  }
  try {
    await page.addInitScript('globalThis.__name = value => value') // esbuild wraps named functions in it
    await watchDrawing(page)
    await openExample(page)
    await showWorkspace(page, 'image')
    await showPhoto(page, PHOTO)
    const spot = await onPage(page, await buildScene(page, scene))
    await settle(page)

    const list = await openList(page, label, 1150, 60)
    const rows = list.locator('.entity-table tbody tr')
    const barItem = page.locator('.entity-status-item').and(page.getByTitle(`Manage ${label.toLowerCase()}`))
    const barSays = async (count: number, selected: number) =>
      await barItem.locator('.entity-status-count').innerText() === String(count) &&
      (await barItem.locator('.entity-status-selected').allInnerTexts()).join() === (selected ? `(${selected})` : '')
    const isSelected = async (index: number) =>
      await list.locator('tr.selected').count() === 1 && /\bselected\b/.test(await rows.nth(index).getAttribute('class') ?? '')
    const away: Spot = [spot[0] + 300, spot[1] + 20]

    note('both are in the list and counted in the bottom bar', await rows.count() === 2 && await barSays(2, 0))

    if (!ONLY_IN_LIST.includes(kind)) {
      await page.mouse.move(...away)
      await settle(page)
      const plain = await hoverPixels(page)
      await page.mouse.move(...spot, { steps: 4 })
      await settle(page)
      note('hover in the photo highlights it there', await hoverPixels(page) > plain)
      note('hover in the photo highlights its row', /\bhovered\b/.test(await rows.nth(0).getAttribute('class') ?? ''))
      await page.mouse.click(...spot)
      await settle(page)
      await shot('selected')
      note('click in the photo selects it', await isSelected(0) && await barSays(2, 1))
    } else {
      await rows.nth(0).click({ position: { x: 3, y: 3 } })
      await settle(page)
      await shot('selected')
      note('click in the list selects it', await isSelected(0) && await barSays(2, 1))
    }

    await page.keyboard.press('Delete')
    await page.locator('.confirm-popover').getByTitle('Delete').click()
    await gone(rows.nth(1))
    note('Delete key deletes it and nothing stays selected', await rows.count() === 1 && await barSays(1, 0))

    await list.locator('.floating-window-header').hover()
    await settle(page)
    const plain = await drawing(page)
    await rows.nth(0).hover({ position: { x: 3, y: 3 } })
    await settle(page)
    await shot('list-hover')
    note('hover in the list highlights it in the photo', await drawing(page) !== plain)
    if (canRename) {
      const name = rows.nth(0).locator('.name-input')
      await name.fill('Renamed')
      note('renamed in the list', await name.inputValue() === 'Renamed')
    }
    await rows.nth(0).click({ position: { x: 3, y: 3 } })
    await settle(page)
    note('click in the list selects the other', await isSelected(0) && await barSays(1, 1))
    await rows.nth(0).getByTitle('Delete', { exact: true }).click()
    await page.locator('.confirm-popover').getByTitle('Yes').click()
    await gone(rows)
    note('deleted from the list and nothing stays selected', await rows.count() === 0 && await barSays(0, 0))
  } catch (error) {
    note(error instanceof Error ? error.message.split('\n')[0] : String(error), false)
    await shot('failed')
  } finally {
    await context.close()
  }
}

/** The bottom bar, at its fullest with the pointer in the photo, and the toolbar menus stay inside a narrow window. */
async function checkNarrowWindow(browser: Browser): Promise<void> {
  const page = await browser.newPage({ viewport: NARROW })
  await openExample(page)
  await showWorkspace(page, 'image')
  await showPhoto(page, PHOTO)
  await page.locator('.image-viewer canvas').first().hover()
  await page.locator('.mouse-position').waitFor()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/bottom-bar.png` })
  const { ends, name } = await page.evaluate(() => ({
    ends: document.querySelector('.visibility-panel')!.getBoundingClientRect().right,
    name: document.querySelector('.image-status .status-value')!.getBoundingClientRect().width
  }))
  console.log(`bottom bar ends at ${ends.toFixed(0)} of ${NARROW.width}, image name ${name.toFixed(0)} wide`)
  results.push({ kind: 'bottom bar', what: 'fits a narrow window with the image name readable', right: ends <= NARROW.width && name >= 40 })
  for (const menu of ['Entities', 'File']) {
    await page.getByRole('button', { name: menu, exact: true }).click()
    const { x, width } = await boxOf(page.locator('.file-menu-dropdown'))
    results.push({ kind: `${menu} menu`, what: 'fits a narrow window', right: x >= 0 && x + width <= NARROW.width })
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${menu}-menu.png`, clip: { x: 640, y: 0, width: 640, height: 480 } })
    await page.keyboard.press('Escape')
    await gone(page.locator('.file-menu-dropdown'))
  }
  await page.close()
}

if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
await withBrowser(async browser => {
  await Promise.all([checkNarrowWindow(browser), ...(await kindsInRegistry(browser)).flatMap(kind =>
    (SCENES[kind.kind] ?? [kind.kind]).map(scene => checkKind(browser, kind, scene)))])
})
for (const { kind, what, right } of results.sort((a, b) => a.kind.localeCompare(b.kind))) {
  console.log(`${right ? 'ok  ' : 'FAIL'} ${kind.padEnd(19)} ${what}`)
}
const failed = results.filter(({ right }) => !right).length
console.log(`${results.length - failed} of ${results.length} right`)
if (failed) process.exitCode = 1
