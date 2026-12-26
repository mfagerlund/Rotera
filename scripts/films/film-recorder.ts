/** Records the filmed steps of a scenario as frames (docs/films.md). While a filmed step runs, a drawn pointer glides to
 *  each target, a control is outlined just before it is pressed, a ring marks each press, and text is typed at a person's
 *  pace. Steps the script does not name are not filmed and run at full speed. */
import fs from 'node:fs'
import path from 'node:path'
import type { CDPSession, Locator, Page } from 'playwright'
import { boxOf, type Rect, type Spot } from '../app-driver'
import { FILM_SIZE, recordingFile, type FilmScript, type RecordedStep, type Recording, workDir } from './film-script'

const KEY_MS = [125, 200]
const OUTLINE_MS = 300
const RING_MS = 400
const MOVE_MS = 16

interface Pointer {
  clicks: number
  outline(box: Rect): void
}
type PageWithPointer = Window & { filmPointer: Pointer }

/** Runs in the page. A headless browser draws no pointer, so this draws one where the mouse is. */
function drawPointer() {
  const add = (css: string, html = '') => {
    const element = document.createElement('div')
    element.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;${css}`
    element.innerHTML = html
    document.documentElement.appendChild(element)
    return element
  }
  const pointer: Pointer = {
    clicks: 0,
    outline: box => {
      const outline = add(`left:${box.x - 4}px;top:${box.y - 4}px;width:${box.width + 8}px;height:${box.height + 8}px;`
        + 'box-sizing:border-box;border:3px solid #ff7a1a;border-radius:6px;transition:opacity .3s')
      setTimeout(() => { outline.style.opacity = '0' }, 700)
      setTimeout(() => outline.remove(), 1050)
    }
  }
  ;(window as unknown as PageWithPointer).filmPointer = pointer
  let arrow: HTMLElement | null = null
  addEventListener('mousemove', e => {
    arrow ??= add('left:-3px;top:-2px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))',
      '<svg width="32" height="32" viewBox="0 0 32 32" style="display:block"><path d="M3 2 L3 26 L9.5 20 L14 30 L18.5 28 L14 18.5 L23 18.5 Z" '
      + 'fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg>')
    arrow.style.transform = `translate(${e.clientX}px,${e.clientY}px)`
  }, true)
  addEventListener('mousedown', e => {
    pointer.clicks++
    const ring = add(`left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;box-sizing:border-box;`
      + 'border:3px solid #ff7a1a;border-radius:50%;transition:transform .4s ease-out,opacity .4s ease-out;transform:scale(.4)')
    requestAnimationFrame(() => {
      ring.style.transform = 'scale(1.6)'
      ring.style.opacity = '0'
    })
    setTimeout(() => ring.remove(), 450)
  }, true)
}

export class FilmRecorder {
  filming = false
  private readonly steps: RecordedStep[] = []
  private readonly folder: string
  private startedAt = 0
  private count = 0
  private cdp!: CDPSession

  constructor(private readonly page: Page, readonly script: FilmScript) {
    this.folder = workDir(script.film)
    fs.rmSync(this.folder, { recursive: true, force: true })
    fs.mkdirSync(this.folder, { recursive: true })
  }

  /** Call before the page is opened */
  async start(): Promise<void> {
    // tsx names the functions inside it with a helper, __name, that the page does not have
    await this.page.addInitScript(`globalThis.__name = f => f; (${drawPointer.toString()})()`)
    this.cdp = await this.page.context().newCDPSession(this.page)
    this.cdp.on('Page.screencastFrame', e => {
      void this.cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => undefined)
      if (this.filming) this.keep(e.data, e.metadata.timestamp ? e.metadata.timestamp * 1000 : Date.now())
    })
  }

  private keep(jpeg: string, at: number) {
    const file = `f${String(++this.count).padStart(6, '0')}.jpg`
    fs.writeFileSync(path.join(this.folder, file), Buffer.from(jpeg, 'base64'))
    this.steps[this.steps.length - 1].frames.push({ file, t: Math.max(0, Math.round(at - this.startedAt)) })
  }

  private async still() {
    this.keep((await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data, Date.now())
  }

  private clicks = () => this.page.evaluate(() => (window as unknown as PageWithPointer).filmPointer.clicks)

  async film(step: string, run: () => Promise<void>): Promise<void> {
    if (!this.script.shots.some(shot => shot.step === step)) return run()
    const clicksBefore = await this.clicks()
    const recorded: RecordedStep = { step, ms: 0, clicks: 0, typedGaps: [], frames: [] }
    this.steps.push(recorded)
    this.startedAt = Date.now()
    this.filming = true
    await this.still()
    await this.cdp.send('Page.startScreencast', {
      format: 'jpeg', quality: 90, maxWidth: FILM_SIZE[0], maxHeight: FILM_SIZE[1], everyNthFrame: 1
    })
    try {
      await run()
      await this.still() // a step that ends without a repaint still ends on its result
    } finally {
      this.filming = false
      await this.cdp.send('Page.stopScreencast')
    }
    recorded.ms = Date.now() - this.startedAt
    recorded.clicks = await this.clicks() - clicksBefore
    recorded.frames.sort((a, b) => a.t - b.t)
  }

  typed(gapS: number) {
    this.steps[this.steps.length - 1].typedGaps.push(gapS)
  }

  finish() {
    const recording: Recording = { film: this.script.film, steps: this.steps }
    fs.writeFileSync(recordingFile(this.script.film), JSON.stringify(recording))
  }
}

/** What a scenario does in the app */
export class Actor {
  private at: Spot = [640, 360]

  constructor(readonly page: Page, private readonly recorder: FilmRecorder) {}

  private wait = (ms: number) => (this.recorder.filming ? this.page.waitForTimeout(ms) : Promise.resolve())

  /** Moves the mouse from where it is, eased, `ms` long while filmed */
  private async glide([x, y]: Spot, ms: number) {
    const [x0, y0] = this.at
    const start = Date.now()
    for (let t = 0; this.recorder.filming && t < 1; ) {
      t = Math.min(1, (Date.now() - start) / ms)
      const eased = t * t * (3 - 2 * t)
      await this.page.mouse.move(x0 + (x - x0) * eased, y0 + (y - y0) * eased)
      await this.page.waitForTimeout(MOVE_MS)
    }
    await this.page.mouse.move(x, y)
    this.at = [x, y]
  }

  /** Moves the pointer to a page position */
  async point(to: Spot): Promise<void> {
    const distance = Math.hypot(to[0] - this.at[0], to[1] - this.at[1])
    await this.glide(to, 400 + 600 * Math.min(1, distance / 900))
  }

  private async press() {
    await this.page.mouse.down()
    await this.wait(60)
    await this.page.mouse.up()
    await this.wait(RING_MS + this.recorder.script.paceMs)
  }

  /** Clicks a page position */
  async clickAt(spot: Spot): Promise<void> {
    await this.point(spot)
    await this.wait(200)
    await this.press()
  }

  private async reach(control: Locator) {
    await control.waitFor()
    await control.scrollIntoViewIfNeeded()
    const box = await boxOf(control)
    await this.point([box.x + box.width / 2, box.y + box.height / 2])
    if (this.recorder.filming) await this.page.evaluate(b => (window as unknown as PageWithPointer).filmPointer.outline(b), box)
    await this.wait(OUTLINE_MS)
    // Playwright's own check that a press here reaches the control
    await control.click({ trial: true, position: { x: box.width / 2, y: box.height / 2 } })
  }

  async click(control: Locator): Promise<void> {
    await this.reach(control)
    await this.press()
  }

  /** Points at something without pressing it */
  async show(target: Locator): Promise<void> {
    await this.reach(target)
    await this.wait(this.recorder.script.paceMs)
  }

  /** Replaces a field's text */
  async type(field: Locator, text: string): Promise<void> {
    await this.click(field)
    await field.press('Control+a')
    for (const character of text) {
      const ms = KEY_MS[0] + Math.random() * (KEY_MS[1] - KEY_MS[0])
      await this.page.keyboard.type(character)
      await this.wait(ms)
      if (this.recorder.filming) this.recorder.typed(ms / 1000)
    }
    await this.wait(this.recorder.script.paceMs)
  }

  /** Presses at one position and lets go at another */
  async drag(from: Spot, to: Spot, ms = 1500, button: 'left' | 'middle' = 'left'): Promise<void> {
    await this.point(from)
    await this.page.mouse.down({ button })
    if (this.recorder.filming) await this.glide(to, ms)
    else {
      await this.page.mouse.move(to[0], to[1], { steps: 8 })
      this.at = to
    }
    await this.page.mouse.up({ button })
    await this.wait(RING_MS)
  }

  /** Turns the wheel over a position, `notches` in (out when negative) */
  async wheel(spot: Spot, notches: number): Promise<void> {
    await this.point(spot)
    for (let i = 0; i < Math.abs(notches); i++) {
      await this.page.mouse.wheel(0, -100 * Math.sign(notches))
      await this.page.waitForTimeout(this.recorder.filming ? 120 : 30)
    }
    await this.wait(this.recorder.script.paceMs)
  }

  /** A pause on something to look at, while filmed */
  look = (ms: number) => this.wait(ms)
}

export interface Scene {
  page: Page
  actor: Actor
  /** Runs a step, filmed when the script has a shot for it */
  step(name: string, run: () => Promise<void>): Promise<void>
}
export type Scenario = (scene: Scene) => Promise<void>
