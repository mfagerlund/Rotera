import { action, computed, makeObservable, observable } from 'mobx'
import type { WorldPoint } from '../world-point'
import type { Viewpoint } from '../viewpoint'
import type { ISerializable } from '../serialization/ISerializable'
import type { SerializationContext } from '../serialization/SerializationContext'
import type { ISelectable, SelectableType } from '../../types/selectable'
import type { ArucoMarkerDto } from './ArucoMarkerDto'
import { MarkerSize } from './MarkerSize'
import { round6 } from '../../utils/round6'

/** Corner order everywhere: clockwise from the top left, as printed. */
export const MARKER_CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'] as const

export type MarkerCornerPoints = readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint]

export function isValidMarkerSize(size: number): boolean {
  return size > 0 && Number.isFinite(size)
}

function assertValidSize(name: string, size: number | null): void {
  if (size !== null && !isValidMarkerSize(size)) throw new Error(`Marker "${name}" needs a positive size, got ${size}`)
}

/**
 * One printed ArUco marker in one fixed placement relative to the subject: a rigid square.
 * Its size may be unknown; markers printed at the same size share it (see MarkerSize).
 * The same printed marker put somewhere else is another ArucoMarker with the same markerId.
 *
 * The corner WorldPoints hold the solved positions; the solver moves them together as a rigid body
 * unless they are locked, which makes the marker the world anchor.
 */
export class ArucoMarker implements ISerializable<ArucoMarkerDto>, ISelectable {
  name: string
  /** The number encoded in the printed pattern */
  readonly markerId: number
  readonly corners: MarkerCornerPoints
  private sharedSize: MarkerSize
  private selected = false

  private constructor(name: string, markerId: number, sharedSize: MarkerSize, corners: MarkerCornerPoints) {
    assertValidSize(name, sharedSize.value)
    if (new Set(corners).size !== 4) throw new Error(`Marker "${name}" needs four different corner points`)

    this.name = name
    this.markerId = markerId
    this.corners = corners
    this.sharedSize = sharedSize
    sharedSize.markers.add(this)

    makeObservable<ArucoMarker, 'selected' | 'sharedSize'>(this, {
      name: observable,
      sharedSize: observable.ref,
      selected: observable,
      viewpoints: computed,
      isAnchored: computed,
      setName: action,
      setSize: action,
      setSameSizeAs: action,
      scaleLockedCorners: action,
      setSelected: action,
    })
  }

  static create(name: string, markerId: number, size: number | null, corners: MarkerCornerPoints): ArucoMarker {
    return new ArucoMarker(name, markerId, new MarkerSize(size), corners)
  }

  /** Edge length of the black square as measured on the print, in the project's world unit; null when unknown */
  get size(): number | null {
    return this.sharedSize.value
  }

  /** The other markers printed at the same size as this one */
  get sameSizeMarkers(): ArucoMarker[] {
    return Array.from(this.sharedSize.markers).filter(marker => marker !== this)
  }

  /**
   * The edge length the solver must respect: the measured size, or else the edge of a world anchor printed at
   * the same size. Null when the solver has to estimate it.
   */
  get fixedEdge(): number | null {
    if (this.size !== null) return this.size
    for (const marker of this.sharedSize.markers) {
      if (marker.isAnchored) return marker.lockedEdge
    }
    return null
  }

  /** The viewpoints where all four corners are marked */
  get viewpoints(): Viewpoint[] {
    const [first, ...others] = this.corners
    const candidates = new Set(Array.from(first.imagePoints, ip => ip.viewpoint as Viewpoint))
    return Array.from(candidates).filter(viewpoint =>
      others.every(corner => viewpoint.getImagePointsForWorldPoint(corner).length > 0))
  }

  /** All corners have known coordinates, so the marker fixes the world instead of being solved for */
  get isAnchored(): boolean {
    return this.corners.every(corner => corner.isFullyConstrained())
  }

  /** What the UI calls the printed pattern, whatever the user named the marker */
  get label(): string {
    return `ArUco ${this.markerId}`
  }

  setName(name: string): void {
    this.name = name
  }

  /**
   * Sets the measured edge length, or null when it is unknown, for this marker and all printed at the same size.
   * Locked corners say how large the square is too, so they follow a new size.
   */
  setSize(size: number | null): void {
    assertValidSize(this.name, size)
    const wasKnown = this.size !== null
    this.sharedSize.value = size
    for (const marker of this.sharedSize.markers) marker.fitLockedCorners(wasKnown)
  }

  /** Shares the size of another marker from now on, or with null gets a size of its own, starting at the same value. */
  setSameSizeAs(other: ArucoMarker | null): void {
    if (other === this || (other && other.sharedSize === this.sharedSize)) return
    const wasKnown = this.size !== null
    this.sharedSize.markers.delete(this)
    this.sharedSize = other ? other.sharedSize : new MarkerSize(this.size)
    this.sharedSize.markers.add(this)
    this.fitLockedCorners(wasKnown)
  }

  /** Edge length given by the locked corner coordinates, or null while any is unlocked */
  private get lockedEdge(): number | null {
    const [, , reference, bottomLeft] = this.corners.map(corner => corner.getEffectiveXyz())
    const edge = Math.hypot(...reference.map((value, axis) => (value ?? NaN) - (bottomLeft[axis] ?? NaN)))
    return edge > 0 ? edge : null
  }

  /**
   * Moves locked corners to the known size. A measured size that is corrected leaves the bottom right corner, the
   * reference point, where it was; a size that was unknown had an arbitrary scale, so the distance to the origin
   * is scaled along with it.
   */
  private fitLockedCorners(wasKnown: boolean): void {
    const edge = this.lockedEdge
    const [x, y, z] = this.corners[2].lockedXyz
    if (this.size === null || edge === null || x === null || y === null || z === null) return
    this.scaleLockedCorners(this.size / edge, wasKnown ? [x, y, z] : [0, 0, 0])
  }

  /** Scales the locked corner coordinates about a point. */
  scaleLockedCorners(factor: number, about: readonly [number, number, number] = [0, 0, 0]): void {
    if (this.corners.some(corner => corner.lockedXyz.includes(null))) return
    for (const corner of this.corners) {
      const [x, y, z] = corner.lockedXyz.map((value, axis) =>
        round6(about[axis] + ((value ?? 0) - about[axis]) * factor))
      corner.lockedXyz = [x, y, z]
    }
  }

  getType(): SelectableType {
    return 'arucoMarker'
  }

  getName(): string {
    return this.name
  }

  isLocked(): boolean {
    return this.isAnchored
  }

  isSelected(): boolean {
    return this.selected
  }

  setSelected(selected: boolean): void {
    this.selected = selected
  }

  canDelete(): boolean {
    return true
  }

  getDeleteWarning(): string | null {
    return 'Deleting this marker also deletes its corner points in every image'
  }

  serialize(context: SerializationContext): ArucoMarkerDto {
    const id = context.getEntityId(this) || context.registerEntity(this)
    const cornerId = (corner: WorldPoint): string => {
      const result = context.getEntityId(corner)
      if (!result) throw new Error(`ArucoMarker "${this.name}": corner "${corner.name}" must be serialized before the marker`)
      return result
    }
    const [tl, tr, br, bl] = this.corners
    const serialized = this.sameSizeMarkers.find(marker => context.getEntityId(marker))
    return {
      id,
      name: this.name,
      markerId: this.markerId,
      size: this.size,
      sameSizeAsId: (serialized && context.getEntityId(serialized)) ?? null,
      cornerIds: [cornerId(tl), cornerId(tr), cornerId(br), cornerId(bl)],
    }
  }

  static deserialize(dto: ArucoMarkerDto, context: SerializationContext): ArucoMarker {
    const corner = (id: string): WorldPoint => {
      const point = context.getEntity<WorldPoint>(id)
      if (!point) throw new Error(`ArucoMarker "${dto.name}": corner point ${id} not found`)
      return point
    }
    const [tl, tr, br, bl] = dto.cornerIds
    const sameSizeAs = dto.sameSizeAsId === null ? null : context.getEntity<ArucoMarker>(dto.sameSizeAsId)
    if (sameSizeAs === undefined) throw new Error(`ArucoMarker "${dto.name}": marker ${dto.sameSizeAsId} not found`)
    const marker = new ArucoMarker(
      dto.name, dto.markerId, sameSizeAs?.sharedSize ?? new MarkerSize(dto.size), [corner(tl), corner(tr), corner(br), corner(bl)])
    context.registerEntity(marker, dto.id)
    return marker
  }
}
