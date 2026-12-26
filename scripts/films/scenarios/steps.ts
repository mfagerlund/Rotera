/** What the scenarios share */
import type { Locator, Page } from 'playwright'
import { boxOf, under, type Spot, type Uv } from '../../app-driver'
import type { Actor } from '../film-recorder'

export function check(claim: string, holds: boolean) {
  if (!holds) throw new Error(`Not so: ${claim}`)
}

export const tool = (page: Page, name: string): Locator => page.locator('.tool-button').filter({ hasText: name }).first()
export const closeWindow = (page: Page): Locator => page.locator('[data-floating-window="true"] .floating-window-header button').last()

/** The page position of an image position in the photo as it is drawn now */
export async function spotOf(page: Page, { u, v }: Uv): Promise<Spot> {
  const origin = await under(page, [0, 0])
  return [(u - origin.u) * origin.scale, (v - origin.v) * origin.scale]
}

/** Presses a photo's thumbnail at its left edge, clear of the points drawn on it */
export async function openPhoto(page: Page, actor: Actor, photo: string): Promise<void> {
  const index = await page.evaluate(async name => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    return Array.from(getProject().viewpoints as Set<{ name: string }>).findIndex(v => v.name === name)
  }, photo)
  const box = await boxOf(page.locator('.image-thumbnail').nth(index))
  await actor.clickAt([box.x + 40, box.y + 80])
  await page.getByText(new RegExp(`${photo} \\(\\d+ total\\)`)).waitFor()
}

/** Opens an entity list from the Entities menu */
export async function openEntities(page: Page, actor: Actor, label: string): Promise<void> {
  await actor.click(page.locator('.btn-file-menu', { hasText: 'Entities' }))
  await actor.click(page.locator('.entities-menu-dropdown .file-menu-item').filter({ has: page.getByText(label, { exact: true }) }))
}

/** Presses Optimize in the top bar and in the window it opens, and waits for a solution */
export async function solve(page: Page, actor: Actor): Promise<void> {
  await actor.click(page.getByRole('button', { name: 'Optimize' }).first())
  const panel = page.locator('[data-floating-window="true"]').last()
  await actor.click(panel.getByRole('button', { name: /Optimize/ }).first())
  await panel.getByText('Optimization converged').waitFor({ timeout: 60_000 })
}

/** Every shipped example is already solved. This takes the solution away, so that a film can solve it. */
export async function clearSolution(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { getProject } = await import(/* @vite-ignore */ '/src/store/project-store.ts')
    const reset = await import(/* @vite-ignore */ '/src/optimization/state-reset.ts')
    const project = getProject()
    for (const point of project.worldPoints as Set<{ optimizedXyz?: number[] }>) point.optimizedXyz = undefined
    reset.resetOptimizationState(project)
    reset.resetCamerasForInitialization(project)
  })
}
