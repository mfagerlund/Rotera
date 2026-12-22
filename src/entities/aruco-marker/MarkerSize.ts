import { makeObservable, observable } from 'mobx'
import type { ArucoMarker } from './ArucoMarker'

/**
 * The edge length of the black square, shared by every marker known to be printed at the same size.
 * Change it through the markers, which keep their locked corners in step with it.
 */
export class MarkerSize {
  /** In the project's world unit; null when nobody measured it, and then the solver estimates it */
  value: number | null
  readonly markers = observable.set<ArucoMarker>([], { deep: false })

  constructor(value: number | null) {
    this.value = value
    makeObservable(this, { value: observable })
  }
}
