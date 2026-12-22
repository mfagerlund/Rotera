import { action, computed, makeObservable, observable } from 'mobx'
import type { WorldPoint } from '../world-point'
import type { Line } from '../line'
import type { Viewpoint } from '../viewpoint'
import type { ISerializable } from '../serialization/ISerializable'
import type { SerializationContext } from '../serialization/SerializationContext'
import type { ISelectable, SelectableType } from '../../types/selectable'
import type { CircleDto } from './CircleDto'
import { CurveClick } from './CurveClick'

export type AxisName = 'x' | 'y' | 'z'

/** What the circle's normal is parallel to: a world axis, a line, or null when it is solved for. */
export type CircleNormal = AxisName | Line | null

type Vec3 = [number, number, number]

const AXIS_VECTORS: Record<AxisName, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

/**
 * A circle in space: the rim of a cup, a hole, a wheel. Its outline is marked with clicks anywhere along the curve.
 *
 * A cylinder is two circles whose centers are the ends of one Line, both with that line as their normal and one
 * sharing the radius of the other. With two separate radii it is a cone frustum.
 */
export class Circle implements ISerializable<CircleDto>, ISelectable {
  name: string
  readonly center: WorldPoint
  normalAlong: CircleNormal
  /** The radius when the user knows it. A circle that shares another one's radius has none of its own. */
  knownRadius: number | null = null
  sameRadiusAs: Circle | null = null
  /** Solved unit normal, null before the first solve */
  optimizedNormal: Vec3 | null = null
  /** Solved radius, null before the first solve */
  optimizedRadius: number | null = null
  readonly clicks: Set<CurveClick>
  private selected = false

  private constructor(name: string, center: WorldPoint, normalAlong: CircleNormal) {
    this.name = name
    this.center = center
    this.normalAlong = normalAlong
    this.clicks = observable.set<CurveClick>([], { deep: false })

    makeObservable<Circle, 'selected'>(this, {
      name: observable,
      normalAlong: observable.ref,
      knownRadius: observable,
      sameRadiusAs: observable.ref,
      optimizedNormal: observable.ref,
      optimizedRadius: observable,
      selected: observable,
      radius: computed,
      normal: computed,
      viewpoints: computed,
      setName: action,
      setNormalAlong: action,
      setKnownRadius: action,
      setSameRadiusAs: action,
      setOptimized: action,
      addClick: action,
      removeClick: action,
      setSelected: action,
    })
  }

  static create(name: string, center: WorldPoint, normalAlong: CircleNormal = null): Circle {
    return new Circle(name, center, normalAlong)
  }

  /** The circle whose radius this one has: itself, unless it shares the radius of another. */
  get radiusOwner(): Circle {
    return this.sameRadiusAs ?? this
  }

  get radiusIsKnown(): boolean {
    return this.radiusOwner.knownRadius !== null
  }

  /** Known or solved radius, null before the first solve of an unknown one */
  get radius(): number | null {
    return this.radiusOwner.knownRadius ?? this.radiusOwner.optimizedRadius
  }

  /** Known or solved unit normal, null before the first solve of an unknown one */
  get normal(): Vec3 | null {
    const along = this.normalAlong
    if (along === null) return this.optimizedNormal
    if (typeof along === 'string') return AXIS_VECTORS[along]
    const a = along.pointA.optimizedXyz ?? along.pointA.getEffectiveXyz()
    const b = along.pointB.optimizedXyz ?? along.pointB.getEffectiveXyz()
    const d = [0, 1, 2].map(i => (b[i] ?? NaN) - (a[i] ?? NaN))
    const length = Math.hypot(...d)
    return length > 0 ? [d[0] / length, d[1] / length, d[2] / length] : this.optimizedNormal
  }

  /** The viewpoints the outline is clicked in */
  get viewpoints(): Viewpoint[] {
    return Array.from(new Set(Array.from(this.clicks, click => click.viewpoint)))
  }

  /** Distance in pixels between the clicks and the solved outline; null before a solve. */
  get rmsPixels(): number | null {
    const solved = Array.from(this.clicks).filter(click => click.lastResiduals.length > 0)
    if (solved.length === 0) return null
    const sum = solved.reduce((total, { lastResiduals: [du, dv] }) => total + du * du + dv * dv, 0)
    return Math.sqrt(sum / solved.length)
  }

  clicksIn(viewpoint: Viewpoint): CurveClick[] {
    return Array.from(this.clicks).filter(click => click.viewpoint === viewpoint)
  }

  addClick(viewpoint: Viewpoint, u: number, v: number): CurveClick {
    const click = new CurveClick(this, viewpoint, u, v)
    this.clicks.add(click)
    return click
  }

  removeClick(click: CurveClick): void {
    this.clicks.delete(click)
  }

  setName(name: string): void {
    this.name = name
  }

  setNormalAlong(normalAlong: CircleNormal): void {
    this.normalAlong = normalAlong
  }

  setKnownRadius(radius: number | null): void {
    if (radius !== null && !(radius > 0)) throw new Error(`Circle "${this.name}" needs a positive radius, got ${radius}`)
    this.knownRadius = radius
    if (radius !== null) this.sameRadiusAs = null
  }

  /** Shares the radius of another circle, or of the circle that one shares with; null for a radius of its own. */
  setSameRadiusAs(circle: Circle | null): void {
    const owner = circle?.radiusOwner ?? null
    if (owner === this) throw new Error(`Circle "${this.name}" cannot share its own radius`)
    this.sameRadiusAs = owner
    if (owner) this.knownRadius = null
  }

  /** The solver's result. A circle that shares a radius leaves it to the owner. */
  setOptimized(normal: Vec3 | null, radius: number | null): void {
    this.optimizedNormal = normal
    this.optimizedRadius = this.sameRadiusAs ? null : radius
  }

  getType(): SelectableType {
    return 'circle'
  }

  getName(): string {
    return this.name
  }

  isLocked(): boolean {
    return this.radiusIsKnown && this.normalAlong !== null && this.center.isFullyConstrained()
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
    return 'Deleting this circle also deletes its clicks in every image'
  }

  serialize(context: SerializationContext): CircleDto {
    const id = context.getEntityId(this) || context.registerEntity(this)
    const idOf = (entity: WorldPoint | Line | Viewpoint | Circle): string => {
      const result = context.getEntityId(entity)
      if (!result) throw new Error(`Circle "${this.name}": "${entity.name}" must be serialized before the circle`)
      return result
    }
    const along = this.normalAlong
    return {
      id,
      name: this.name,
      centerId: idOf(this.center),
      normalAxis: typeof along === 'string' ? along : null,
      normalLineId: along !== null && typeof along !== 'string' ? idOf(along) : null,
      knownRadius: this.knownRadius,
      sameRadiusAsId: this.sameRadiusAs && idOf(this.sameRadiusAs),
      optimizedNormal: this.optimizedNormal,
      optimizedRadius: this.optimizedRadius,
      clicks: Array.from(this.clicks, ({ viewpoint, u, v, optimizedXyz }) =>
        ({ viewpointId: idOf(viewpoint), u, v, optimizedXyz })),
    }
  }

  static deserialize(dto: CircleDto, context: SerializationContext): Circle {
    const find = <T>(id: string, what: string): T => {
      const entity = context.getEntity<T>(id)
      if (!entity) throw new Error(`Circle "${dto.name}": ${what} ${id} not found`)
      return entity
    }
    const circle = new Circle(
      dto.name,
      find<WorldPoint>(dto.centerId, 'center point'),
      dto.normalLineId ? find<Line>(dto.normalLineId, 'line') : dto.normalAxis)
    if (dto.sameRadiusAsId) circle.setSameRadiusAs(find<Circle>(dto.sameRadiusAsId, 'circle'))
    else circle.setKnownRadius(dto.knownRadius)
    circle.setOptimized(dto.optimizedNormal, dto.optimizedRadius)
    for (const { viewpointId, u, v, optimizedXyz } of dto.clicks) {
      circle.addClick(find<Viewpoint>(viewpointId, 'viewpoint'), u, v).optimizedXyz = optimizedXyz
    }
    context.registerEntity(circle, dto.id)
    return circle
  }

  /** The order circles are written in: a circle that shares a radius after the one it shares it with. */
  static inSerializationOrder(circles: Iterable<Circle>): Circle[] {
    const all = Array.from(circles)
    return [...all.filter(circle => !circle.sameRadiusAs), ...all.filter(circle => circle.sameRadiusAs)]
  }
}
