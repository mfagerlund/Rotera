import { action, makeObservable, observable } from 'mobx'
import type { AxisName } from '../circle'
import type { EdgeSegment } from '../imagePoint/CornerEdges'

export interface AxisStrokeDto extends EdgeSegment {
  name: string
  axis: AxisName
}

/**
 * The stroke drawn along something in the image that runs along a world axis; together the strokes of an axis place its
 * vanishing point. It is what the `Edge` over it stores, as the clicks of a line are. No line or point of the model owns it,
 * so the image does.
 */
export class AxisStroke {
  constructor(public name: string, public axis: AxisName, public segment: EdgeSegment) {
    makeObservable(this, {
      name: observable,
      axis: observable,
      segment: observable,
      setSegment: action,
    })
  }

  setSegment({ from, to }: EdgeSegment): void {
    this.segment = { from: { u: from.u, v: from.v }, to: { u: to.u, v: to.v } }
  }

  serialize(): AxisStrokeDto {
    const { name, axis, segment: { from, to } } = this
    return { name, axis, from: { u: from.u, v: from.v }, to: { u: to.u, v: to.v } }
  }

  static deserialize({ name, axis, from, to }: AxisStrokeDto): AxisStroke {
    return new AxisStroke(name, axis, { from, to })
  }
}

/** The first free name for a stroke along `axis`: X1, X2, ... */
export function nextStrokeName(axis: AxisName, strokes: Iterable<AxisStroke>): string {
  const taken = new Set(Array.from(strokes, stroke => stroke.name))
  let n = 1
  while (taken.has(`${axis.toUpperCase()}${n}`)) n++
  return `${axis.toUpperCase()}${n}`
}

/** Whether a stroke still has the name it was given when drawn, so that the name follows its axis. */
export function hasAutomaticName({ name, axis }: AxisStroke): boolean {
  return new RegExp(`^${axis.toUpperCase()}\\d+$`).test(name)
}
