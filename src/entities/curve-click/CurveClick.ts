import { action, makeObservable, observable } from 'mobx'
import type { Viewpoint } from '../viewpoint'
import type { Circle } from '../circle'
import type { Line } from '../line'

/** The curves an image click can lie on. */
export type ClickableCurve = Circle | Line

/**
 * An image click somewhere on a curve in space, rather than on a point that can be recognised in other images.
 * It stands for a hidden world point with one degree of freedom, its place along the curve, which the solver
 * finds together with everything else.
 */
export class CurveClick {
  readonly curve: ClickableCurve
  readonly viewpoint: Viewpoint
  u: number
  v: number
  /** The solved position of the hidden point, null before the first solve */
  optimizedXyz: [number, number, number] | null = null
  /** Reprojection error of the hidden point in pixels [u, v], set after a solve */
  lastResiduals: number[] = []

  constructor(curve: ClickableCurve, viewpoint: Viewpoint, u: number, v: number) {
    this.curve = curve
    this.viewpoint = viewpoint
    this.u = u
    this.v = v

    makeObservable(this, {
      u: observable,
      v: observable,
      optimizedXyz: observable.ref,
      lastResiduals: observable.ref,
      setPosition: action,
    })
  }

  setPosition(u: number, v: number): void {
    this.u = u
    this.v = v
  }
}
