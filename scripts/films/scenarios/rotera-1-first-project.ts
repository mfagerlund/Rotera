/** Your first project: one corner in two photos, one axis line with a known length, a solve and a read measurement.
 *
 *  Every shipped example is already solved, so the unfilmed first step takes one corner (Y) with its lines out of Tower 2,
 *  and with them the project's only known length, and clears the solution. The film puts them back. */
import type { Locator, Page } from 'playwright'
import {
  emptySpot, hideOverlays, openExample, openList, orbitWorldView, placeWindow, settle, showPhoto, showWorkspace, visibleWorldView,
  watchDrawing, type Uv
} from '../../app-driver'
import type { Scenario } from '../film-recorder'
import { check, clearSolution, closeWindow, openEntities, openPhoto, solve, spotOf, tool } from './steps'

const CORNER = 'Y'
const NEW_CORNER = 'WP13'
const HEIGHT = 20
const WALL = { ends: 'WP7 - WP8', length: '8.00 m' }
const PHOTOS = ['house1', 'house2']

interface PagePoint { name: string }
interface PageLine { name: string; pointA: PagePoint; pointB: PagePoint; targetLength?: number; direction: string }
interface PageProject {
  worldPoints: Set<PagePoint>
  lines: Set<PageLine>
  viewpoints: Set<{ name: string; imagePoints: Set<Uv & { worldPoint: PagePoint }> }>
}

/** Where a point is marked in a photo, in image pixels */
function marked(page: Page, photo: string, point: string): Promise<Uv | null> {
  return page.evaluate(async ([photoName, pointName]) => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    const project = getProject() as PageProject
    const view = Array.from(project.viewpoints).find(v => v.name === photoName)!
    const mark = Array.from(view.imagePoints).find(ip => ip.worldPoint.name === pointName)
    return mark ? { u: mark.u, v: mark.v } : null
  }, [photo, point])
}

async function checkMarked(page: Page, photo: string, at: Uv) {
  const mark = await marked(page, photo, NEW_CORNER)
  check(`${NEW_CORNER} is on the corner in ${photo}`, !!mark && Math.hypot(mark.u - at.u, mark.v - at.v) < 2)
}

const row = (list: Locator, name: string) => list.locator('tbody tr').filter({ has: list.page().locator(`.name-input[value="${name}"]`) })

const scenario: Scenario = async ({ page, actor, step }) => {
  const corner: Record<string, Uv> = {}

  await step('prepare', async () => {
    await watchDrawing(page)
    await openExample(page, 'Tower 2')
    for (const photo of PHOTOS) corner[photo] = (await marked(page, photo, CORNER))!

    const list = await openList(page, 'World Points', 300, 100)
    await row(list, CORNER).getByRole('button').last().click()
    await page.locator('.confirm-popover .btn-confirm').click()
    await settle(page)
    await closeWindow(page).click()

    await clearSolution(page)
    const left = await page.evaluate(async () => {
      const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
      const project = getProject() as PageProject
      return { points: project.worldPoints.size, lengths: Array.from(project.lines).filter(line => line.targetLength).length }
    })
    check('the corner and every known length are gone', left.points === 11 && left.lengths === 0)
    // A window opens where it was last left: the line window beside the photo
    await tool(page, 'Line').click()
    await placeWindow(page, 885, 60)
    await page.locator('[data-floating-window="true"]').getByRole('button', { name: 'Cancel' }).click()
    await hideOverlays(page, 'vanishingPoints', 'cameraVanishingGeometry')
    await showPhoto(page, PHOTOS[0])
  })

  await step('photos', async () => {
    await actor.look(1500)
    await openPhoto(page, actor, 'house2')
    await actor.look(1200)
    await openPhoto(page, actor, 'house1')
  })

  await step('first-photo', async () => {
    await actor.click(tool(page, 'Point'))
    await actor.clickAt(await spotOf(page, corner.house1))
    await settle(page)
    await checkMarked(page, 'house1', corner.house1)
  })

  await step('second-photo', async () => {
    await openPhoto(page, actor, 'house2')
    await openEntities(page, actor, 'World Points')
    await actor.click(row(page.locator('[data-floating-window="true"]').last(), NEW_CORNER).locator('.btn-place'))
    await actor.click(closeWindow(page))
    await actor.clickAt(await spotOf(page, corner.house2))
    await settle(page)
    await checkMarked(page, 'house2', corner.house2)
  })

  await step('zoom-out', async () => {
    await page.keyboard.press('Escape')
    await actor.wheel([700, 70], -2) // the foot of the tower clear of the caption
    await settle(page)
  })

  await step('axis-line', async () => {
    await actor.click(tool(page, 'Line'))
    await actor.clickAt(await spotOf(page, (await marked(page, 'house2', 'O'))!))
    await actor.clickAt(await spotOf(page, corner.house2))
    await actor.click(page.locator('[data-floating-window="true"]').getByRole('button', { name: 'Y', exact: true }))
  })

  await step('distance', async () => {
    const panel = page.locator('[data-floating-window="true"]').last()
    await actor.type(panel.getByPlaceholder('Optional'), String(HEIGHT))
    await actor.click(panel.getByRole('button', { name: 'Create' }))
    await settle(page)
    const made = await page.evaluate(async () => {
      const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
      const line = Array.from((getProject() as PageProject).lines).find(l => l.targetLength)
      return line && { ends: [line.pointA.name, line.pointB.name].sort().join(), length: line.targetLength, direction: line.direction }
    })
    check('the new line runs from O to the corner along Y and is 20 long',
      made?.ends === ['O', NEW_CORNER].sort().join() && made.length === HEIGHT && made.direction === 'y')
  })

  await step('solve', async () => {
    await solve(page, actor)
    await actor.look(1500)
  })

  await step('model-view', async () => {
    await closeWindow(page).click()
    await showWorkspace(page, 'world')
    // The solve makes Y point down here, and nothing in the project says which way is up: half a turn (314 pixels) stands the tower on its foot
    await orbitWorldView(page, 12, [45, 314 + 20])
  })

  await step('model', async () => {
    const [x, y] = await emptySpot(page, await visibleWorldView(page), [90, 0])
    await actor.drag([x + 90, y], [x, y], 3500)
    await actor.look(1000)
  })

  await step('measure', async () => {
    await openEntities(page, actor, 'Lines')
    const wall = page.locator('[data-floating-window="true"] tbody tr').filter({ hasText: WALL.ends })
    await actor.show(wall)
    check(`the list gives ${WALL.length} for ${WALL.ends}`, (await wall.innerText()).includes(WALL.length))
    await actor.look(2000)
  })
}

export default scenario
