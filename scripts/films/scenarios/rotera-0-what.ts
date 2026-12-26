/** What Rotera is: three photos of a spray can become a model with a length to read.
 *
 *  The shipped example is already solved, so the unfilmed first step clears the solution. It also joins the centres of the
 *  can's bottom and rim with a line, without direction or length, so that the list of lines has the can's height to show. The names of the 59 points are off, since they cover the model. */
import type { Page } from 'playwright'
import {
  drag, emptySpot, hideOverlays, openExample, orbitWorldView, settle, showPhoto, showWorkspace, visibleWorldView, watchDrawing, type Spot, type Uv
} from '../../app-driver'
import type { Scenario } from '../film-recorder'
import { check, clearSolution, closeWindow, openEntities, openPhoto, solve, spotOf } from './steps'

const PHOTOS = ['20261222_154142', '20261222_154130', '20261222_154136']
const MARKER_SIZE = 30
const ABOVE_CAPTION: Spot = [0, -45]
const HEIGHT = { name: 'Can height', from: 'Can bottom center', to: 'Can rim center', length: /\b154\.\d+ mm/ }

interface PagePoint { name: string; imagePoints: Set<Uv & { viewpoint: { name: string } }> }
interface PageProject {
  worldPoints: Set<PagePoint>
  arucoMarkers: Set<{ size: number; corners: PagePoint[] }>
  circles: Set<{ name: string; clicks: Iterable<Uv & { viewpoint: { name: string } }> }>
  addLine(line: unknown): void
  showPointNames: boolean
}

/** The middle of the marker lowest in a photo, and points around the can's rim there */
function subjects(page: Page, photo: string): Promise<{ marker: Uv; rim: Uv[]; sizes: number[] }> {
  return page.evaluate(async name => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    const project = getProject() as PageProject
    const markers = Array.from(project.arucoMarkers)
    const middles = markers.map(marker => {
      const seen = marker.corners.flatMap(corner => Array.from(corner.imagePoints).filter(ip => ip.viewpoint.name === name))
      return { count: seen.length, u: seen.reduce((sum, p) => sum + p.u, 0) / seen.length, v: seen.reduce((sum, p) => sum + p.v, 0) / seen.length }
    }).filter(m => m.count === 4).sort((a, b) => b.v - a.v)
    const rim = Array.from(Array.from(project.circles).find(c => c.name === 'Can rim')!.clicks).filter(c => c.viewpoint.name === name)
    return { marker: { u: middles[0].u, v: middles[0].v }, rim: rim.map(({ u, v }) => ({ u, v })), sizes: markers.map(m => m.size) }
  }, photo)
}

const scenario: Scenario = async ({ page, actor, step }) => {
  let marker: Spot
  let rim: Spot[]

  await step('prepare', async () => {
    await watchDrawing(page)
    await openExample(page, 'Spray Can With Markers')
    await clearSolution(page)
    await page.evaluate(async ({ name, from, to }) => {
      const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
      const { Line } = await import(/* @vite-ignore */ '/src/entities/line/Line.ts')
      const project = getProject() as PageProject
      const point = (wanted: string) => Array.from(project.worldPoints).find(p => p.name === wanted)
      project.addLine(Line.create(name, point(from), point(to), { color: '#D32F2F' }))
      project.showPointNames = false
    }, { name: HEIGHT.name, from: HEIGHT.from, to: HEIGHT.to })
    await hideOverlays(page, 'vanishingPoints', 'cameraVanishingGeometry')
    await showPhoto(page, PHOTOS[0])
  })

  await step('photos', async () => {
    await actor.look(1200)
    await openPhoto(page, actor, PHOTOS[1])
    await actor.look(900)
    await openPhoto(page, actor, PHOTOS[2])
    await actor.look(900)
    await openPhoto(page, actor, PHOTOS[0])
  })

  await step('places', async () => {
    const seen = await subjects(page, PHOTOS[0])
    check(`every marker is ${MARKER_SIZE} wide`, seen.sizes.length === 14 && seen.sizes.every(size => size === MARKER_SIZE))
    marker = await spotOf(page, seen.marker)
    rim = await Promise.all(seen.rim.map(at => spotOf(page, at)))
  })

  await step('markers', async () => {
    await actor.point(marker)
    await actor.look(1500)
  })

  await step('circles', async () => {
    for (const spot of rim.filter((_, i) => i % 4 === 0)) await actor.point(spot)
    await actor.look(800)
  })

  await step('solve', async () => {
    await solve(page, actor)
    await actor.look(1500)
  })

  await step('model-view', async () => {
    await closeWindow(page).click()
    await showWorkspace(page, 'world')
    const view = await orbitWorldView(page, 1.9, [-40, 40])
    const [x, y] = await emptySpot(page, view, ABOVE_CAPTION)
    await page.keyboard.down('Control')
    await drag(page, [x, y], [x, y + ABOVE_CAPTION[1]])
    await page.keyboard.up('Control')
    await settle(page)
  })

  await step('model', async () => {
    const [x, y] = await emptySpot(page, await visibleWorldView(page), [90, 0])
    await actor.drag([x, y], [x + 90, y], 5000)
    await actor.look(1000)
  })

  await step('measure', async () => {
    await openEntities(page, actor, 'Lines')
    const height = page.locator('[data-floating-window="true"] tbody tr').filter({ hasText: `${HEIGHT.from} - ${HEIGHT.to}` })
    await actor.show(height)
    const text = await height.innerText()
    check(`the list gives the height as 154 mm, not ${text}`, HEIGHT.length.test(text))
    await settle(page)
    await actor.look(2000)
  })
}

export default scenario
