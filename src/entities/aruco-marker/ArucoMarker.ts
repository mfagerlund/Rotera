import { action, computed, makeObservable, observable } from 'mobx'
import type { WorldPoint } from '../world-point'
import type { Viewpoint } from '../viewpoint'
import type { ISerializable } from '../serialization/ISerializable'
import type { SerializationContext } from '../serialization/SerializationContext'
import type { ISelectable, SelectableType } from '../../types/selectable'
import type { ArucoMarkerDto } from './ArucoMarkerDto'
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

/** The edge the world anchor gets while nothing says how large it is */
export const PROVISIONAL_EDGE = 1

/**
 * One printed ArUco marker in one fixed placement relative to the subject: a rigid square.
 * The same printed marker put somewhere else is another ArucoMarker with the same markerId.
 *
 * The corner WorldPoints hold the solved positions; the solver moves them together as a rigid body
 * unless they are locked, which makes the marker the world anchor.
 *
 * An anchor of unknown size still fixes the origin and the axes. Its locks then stand at a provisional edge,
 * which the solver replaces when something else in the project sets the scale.
 */
export class ArucoMarker implements ISerializable<ArucoMarkerDto>, ISelectable {
  name: string
  /** The number encoded in the printed pattern */
  readonly markerId: number
  /** Edge length of the black square as measured on the print, in the project's world unit; null when unknown */
  size: number | null
  readonly corners: MarkerCornerPoints
  private selected = false

  private constructor(name: string, markerId: number, size: number | null, corners: MarkerCornerPoints) {
    assertValidSize(name, size)
    if (new Set(corners).size !== 4) throw new Error(`Marker "${name}" needs four different corner points`)

    this.name = name
    this.markerId = markerId
    this.size = size
    this.corners = corners

    makeObservable<ArucoMarker, 'selected'>(this, {
      name: observable,
      size: observable,
      selected: observable,
      viewpoints: computed,
      isAnchored: computed,
      setName: action,
      setSize: action,
      setProvisionalEdge: action,
      setSelected: action,
    })
  }

  static create(name: string, markerId: number, size: number | null, corners: MarkerCornerPoints): ArucoMarker {
    return new ArucoMarker(name, markerId, size, corners)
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

  /** Corrects the measured edge length, or forgets it. Locked corners say how large the square is too, so they follow. */
  setSize(size: number | null): void {
    assertValidSize(this.name, size)
    this.size = size
    this.moveLocksToEdge(size ?? PROVISIONAL_EDGE)
  }

  /** Stands the locked corners of a marker of unknown size at another edge length. */
  setProvisionalEdge(edge: number): void {
    assertValidSize(this.name, edge)
    if (this.size !== null) throw new Error(`Marker "${this.name}" has a measured size`)
    this.moveLocksToEdge(edge)
  }

  /** Moves fully locked corners to an edge length, around the bottom right corner, the reference point. */
  private moveLocksToEdge(edge: number): void {
    const locks = this.corners.map(corner => corner.lockedXyz)
    if (locks.some(lock => lock.some(value => value === null))) return
    const [, , reference, bottomLeft] = locks as [number, number, number][]
    const lockedEdge = Math.hypot(...reference.map((value, axis) => value - bottomLeft[axis]))
    if (lockedEdge === 0) return
    this.corners.forEach((corner, i) => {
      const [x, y, z] = (locks[i] as [number, number, number]).map((value, axis) =>
        round6(reference[axis] + (value - reference[axis]) * edge / lockedEdge))
      corner.lockedXyz = [x, y, z]
    })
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
    return {
      id,
      name: this.name,
      markerId: this.markerId,
      size: this.size,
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
    const marker = new ArucoMarker(
      dto.name, dto.markerId, dto.size, [corner(tl), corner(tr), corner(br), corner(bl)])
    context.registerEntity(marker, dto.id)
    return marker
  }
}
