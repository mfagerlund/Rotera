import { computed, makeObservable, observable } from 'mobx'
import type { Viewpoint } from '../viewpoint'
import type { SerializationContext } from '../serialization/SerializationContext'
import { CurveClick, type ClickableCurve } from './CurveClick'

export interface CurveClickDto {
  viewpointId: string
  u: number
  v: number
  optimizedXyz: [number, number, number] | null
}

/** The clicks that mark one curve, in every image. */
export class CurveClicks {
  private readonly clicks = observable.set<CurveClick>([], { deep: false })

  constructor(private readonly curve: ClickableCurve) {
    makeObservable(this, { viewpoints: computed, rmsPixels: computed })
  }

  [Symbol.iterator](): IterableIterator<CurveClick> {
    return this.clicks.values()
  }

  get size(): number {
    return this.clicks.size
  }

  /** The viewpoints the curve is clicked in */
  get viewpoints(): Viewpoint[] {
    return Array.from(new Set(Array.from(this.clicks, click => click.viewpoint)))
  }

  /** Distance in pixels between the clicks and the solved curve; null before a solve. */
  get rmsPixels(): number | null {
    const solved = Array.from(this.clicks).filter(click => click.lastResiduals.length > 0)
    if (solved.length === 0) return null
    const sum = solved.reduce((total, { lastResiduals: [du, dv] }) => total + du * du + dv * dv, 0)
    return Math.sqrt(sum / solved.length)
  }

  in(viewpoint: Viewpoint): CurveClick[] {
    return Array.from(this.clicks).filter(click => click.viewpoint === viewpoint)
  }

  add(viewpoint: Viewpoint, u: number, v: number): CurveClick {
    const click = new CurveClick(this.curve, viewpoint, u, v)
    this.clicks.add(click)
    return click
  }

  delete(click: CurveClick): void {
    this.clicks.delete(click)
  }

  clear(): void {
    this.clicks.clear()
  }

  serialize(context: SerializationContext): CurveClickDto[] {
    return Array.from(this.clicks, ({ viewpoint, u, v, optimizedXyz }) => {
      const viewpointId = context.getEntityId(viewpoint)
      if (!viewpointId) throw new Error(`"${this.curve.name}": image "${viewpoint.name}" must be serialized before its clicks`)
      return { viewpointId, u, v, optimizedXyz }
    })
  }

  deserialize(dtos: readonly CurveClickDto[], context: SerializationContext): void {
    for (const { viewpointId, u, v, optimizedXyz } of dtos) {
      const viewpoint = context.getEntity<Viewpoint>(viewpointId)
      if (!viewpoint) throw new Error(`"${this.curve.name}": viewpoint ${viewpointId} of a click not found`)
      this.add(viewpoint, u, v).optimizedXyz = optimizedXyz
    }
  }
}
