/**
 * The rectangles of known size in a project, whoever drew them. The project stores only their parts (points, lines
 * and constraints); a Rectangle is recognised from those, so it can be listed, selected and solved as one thing.
 */
import type { ISelectable, SelectableType } from '../../types/selectable'
import { round6 } from '../../utils/round6'
import { PerpendicularLinesConstraint } from '../constraints/perpendicular-lines-constraint'
import { getConstraintPoints } from '../constraints/constraint-points'
import type { Constraint } from '../constraints/base-constraint'
import type { Line } from '../line'
import type { Project } from '../project'
import type { Viewpoint } from '../viewpoint'
import type { WorldPoint } from '../world-point'

type Four<T> = readonly [T, T, T, T]

const RIGHT_ANGLE_SUFFIX = ' square corner'

/** Four points joined by four lines of known length, opposite ones equal, with a right angle between two of them. */
export class Rectangle implements ISelectable {
  private selected = false

  constructor(
    private readonly rightAngle: PerpendicularLinesConstraint,
    /** Around the outline from the right angle; the first two span the width */
    readonly corners: Four<WorldPoint>,
    /** Side i joins corner i and the next one; even sides span the width */
    readonly sides: Four<Line>
  ) {}

  /** What the right angle of a rectangle with this name is called: that is where the name is kept. */
  static rightAngleName(name: string): string {
    return `${name}${RIGHT_ANGLE_SUFFIX}`
  }

  get name(): string {
    const { name } = this.rightAngle
    return name.endsWith(RIGHT_ANGLE_SUFFIX)
      ? name.slice(0, -RIGHT_ANGLE_SUFFIX.length)
      : `${this.corners[0].name} to ${this.corners[2].name}`
  }

  get width(): number {
    return this.sideLength(0)
  }

  get height(): number {
    return this.sideLength(1)
  }

  /** The viewpoints that show at least one corner */
  get viewpoints(): Viewpoint[] {
    return Array.from(new Set(this.corners.flatMap(corner =>
      Array.from(corner.imagePoints, imagePoint => imagePoint.viewpoint as Viewpoint))))
  }

  /** Renames the rectangle, and the parts that carry its name. */
  setName(name: string): void {
    const old = this.name
    const parts = [...this.corners, ...this.sides, ...this.ownConstraints()]
    for (const part of parts) {
      if (part.name.startsWith(`${old}_`) || part.name.startsWith(`${old} `)) {
        part.name = name + part.name.slice(old.length)
      }
    }
    this.rightAngle.name = Rectangle.rightAngleName(name)
  }

  /** Changes the size. Locked corners say how large the rectangle is too, so they follow, around the last corner. */
  setSize(width: number, height: number): void {
    if (!(width > 0 && height > 0)) throw new Error(`Rectangle "${this.name}" needs a positive size, got ${width} x ${height}`)
    this.moveLocks(width / this.width, height / this.height)
    this.sides.forEach((side, i) => { side.targetLength = i % 2 === 0 ? width : height })
  }

  /** The constraints between nothing but this rectangle's corners */
  ownConstraints(): Constraint[] {
    const constraints = new Set([...this.corners, ...this.sides]
      .flatMap(part => Array.from(part.referencingConstraints) as Constraint[]))
    return Array.from(constraints).filter(constraint =>
      getConstraintPoints(constraint).every(point => this.corners.includes(point)))
  }

  getType(): SelectableType {
    return 'rectangle'
  }

  getName(): string {
    return this.name
  }

  isLocked(): boolean {
    return this.corners.every(corner => corner.isFullyConstrained())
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
    return 'Its sides, and its corners in every image, are deleted too, except those something else uses.'
  }

  private sideLength(index: 0 | 1): number {
    const length = this.sides[index].targetLength
    if (length === undefined) throw new Error(`Side "${this.sides[index].name}" of a rectangle has no length`)
    return length
  }

  private moveLocks(widthFactor: number, heightFactor: number): void {
    const locks = this.corners.map(corner => corner.lockedXyz)
    if (locks.some(lock => lock.some(value => value === null))) return
    const [first, , across, origin] = locks as [number, number, number][]
    this.corners.forEach((corner, i) => {
      const alongWidth = i === 1 || i === 2 ? widthFactor : 0
      const alongHeight = i === 0 || i === 1 ? heightFactor : 0
      const [x, y, z] = origin.map((value, axis) => round6(
        value + (across[axis] - value) * alongWidth + (first[axis] - value) * alongHeight))
      corner.lockedXyz = [x, y, z]
    })
  }
}

/** One Rectangle per right angle for as long as its parts stay the same, so that a selected one stays selected. */
const recognised = new WeakMap<PerpendicularLinesConstraint, Rectangle>()

const farEnd = (line: Line, end: WorldPoint): WorldPoint => (line.pointA === end ? line.pointB : line.pointA)

function recognise(rightAngle: PerpendicularLinesConstraint): Rectangle | null {
  const { lineA: top, lineB: left } = rightAngle
  const { targetLength: width } = top
  const { targetLength: height } = left
  if (width === undefined || height === undefined) return null
  const corner = [top.pointA, top.pointB].find(end => end === left.pointA || end === left.pointB)
  if (!corner) return null
  const beside = farEnd(top, corner)
  const above = farEnd(left, corner)

  for (const right of beside.connectedLines as Set<Line>) {
    const opposite = farEnd(right, beside)
    if (right === top || right.targetLength !== height || opposite === corner) continue
    const bottom = (Array.from(above.connectedLines) as Line[]).find(line =>
      line !== left && line.targetLength === width && farEnd(line, above) === opposite)
    if (!bottom) continue

    const corners = [corner, beside, opposite, above] as const
    const sides = [top, right, bottom, left] as const
    const known = recognised.get(rightAngle)
    if (known && known.corners.every((point, i) => point === corners[i]) &&
      known.sides.every((side, i) => side === sides[i])) return known
    const rectangle = new Rectangle(rightAngle, corners, sides)
    recognised.set(rightAngle, rectangle)
    return rectangle
  }
  return null
}

export function findRectangles(project: Project): Rectangle[] {
  const rectangles: Rectangle[] = []
  for (const constraint of project.constraints) {
    if (!(constraint instanceof PerpendicularLinesConstraint)) continue
    const rectangle = recognise(constraint)
    // A rectangle with several right angles marked is still one rectangle
    if (rectangle && !rectangles.some(other => rectangle.corners.every(point => other.corners.includes(point)))) {
      rectangles.push(rectangle)
    }
  }
  return rectangles
}

/** The rectangles none of whose corners has a locked or inferred coordinate, so that only the photos place them. */
export function findFreeRectangles(project: Project): Rectangle[] {
  return findRectangles(project).filter(({ corners }) =>
    corners.every(point => point.getEffectiveXyz().every(value => value === null)))
}
