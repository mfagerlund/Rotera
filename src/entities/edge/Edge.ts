import { runInAction } from 'mobx'
import type { AxisName } from '../circle'
import type { ISelectable, SelectableType } from '../../types/selectable'
import type { ImagePoint } from '../imagePoint'
import type { Line } from '../line'
import type { Viewpoint } from '../viewpoint'
import type { WorldPoint } from '../world-point'
import { AxisStroke } from './AxisStroke'

/**
 * What an edge is stored on: a line with clicks along it, an image point placed where two strokes cross, or a stroke
 * along a world axis, which belongs to no line or point.
 */
type EdgeSource = Line | ImagePoint | AxisStroke

const edgesBySource = new WeakMap<EdgeSource, WeakMap<Viewpoint, Edge>>()

/**
 * An edge marked in one image, as the user sees and selects it. It holds no data of its own: the clicks stay on the
 * line, the two strokes of a corner on the image point and a stroke along an axis on the image. There is one Edge per
 * source and image, so it can be compared by reference.
 */
export class Edge implements ISelectable {
  private selected = false

  private constructor(private readonly source: EdgeSource, readonly viewpoint: Viewpoint) {}

  static ofLine(line: Line, viewpoint: Viewpoint): Edge {
    return Edge.of(line, viewpoint)
  }

  static ofCorner(imagePoint: ImagePoint): Edge {
    return Edge.of(imagePoint, imagePoint.viewpoint as Viewpoint)
  }

  static ofAxis(stroke: AxisStroke, viewpoint: Viewpoint): Edge {
    return Edge.of(stroke, viewpoint)
  }

  private static of(source: EdgeSource, viewpoint: Viewpoint): Edge {
    let edges = edgesBySource.get(source)
    if (!edges) edgesBySource.set(source, edges = new WeakMap())
    let edge = edges.get(viewpoint)
    if (!edge) edges.set(viewpoint, edge = new Edge(source, viewpoint))
    return edge
  }

  /** The line this edge marks; null for the other kinds. */
  get line(): Line | null {
    return 'clicks' in this.source ? this.source : null
  }

  /** The image point of a corner; null for the other kinds. */
  get imagePoint(): ImagePoint | null {
    return 'worldPoint' in this.source ? this.source : null
  }

  /** The stroke along a world axis; null for the other kinds. */
  get axisStroke(): AxisStroke | null {
    return this.source instanceof AxisStroke ? this.source : null
  }

  /** What of the model the edge marks: its line, or the corner's world point. Null for an edge along an axis. */
  get owner(): Line | WorldPoint | null {
    return this.line ?? (this.imagePoint?.worldPoint as WorldPoint | undefined) ?? null
  }

  /** The edge's own name, without the image: that of its line, its corner's point or its stroke. */
  get name(): string {
    return (this.axisStroke ?? this.owner)!.name
  }

  rename(name: string): void {
    const named = (this.axisStroke ?? this.owner)!
    runInAction(() => { named.name = name })
  }

  /** The world axis the edge runs along; null when nothing says so. */
  get axis(): AxisName | null {
    const direction = this.line?.direction
    return this.axisStroke?.axis ?? (direction === 'x' || direction === 'y' || direction === 'z' ? direction : null)
  }

  /** False once the clicks, the strokes or what they belong to are deleted. */
  get exists(): boolean {
    if ('clicks' in this.source) {
      return this.source.pointA.connectedLines.has(this.source) && this.source.clicks.in(this.viewpoint).length > 0
    }
    if (this.source instanceof AxisStroke) return this.viewpoint.axisStrokes.has(this.source)
    return this.viewpoint.imagePoints.has(this.source) && this.source.cornerEdges !== undefined
  }

  getType(): SelectableType {
    return 'edge'
  }

  getName(): string {
    return `${this.name} @ ${this.viewpoint.getName()}`
  }

  isLocked(): boolean {
    return false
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
    if (this.axisStroke) return null
    return this.line ? 'Its clicks in this image are deleted, and the line too if nothing else places it' : 'Its two strokes are deleted; the point stays where it is'
  }
}

/** The edges marked in one image. */
export function edgesIn(viewpoint: Viewpoint, lines: Iterable<Line>): Edge[] {
  return [
    ...Array.from(lines).filter(line => line.clicks.in(viewpoint).length > 0).map(line => Edge.ofLine(line, viewpoint)),
    ...Array.from(viewpoint.imagePoints).filter(({ cornerEdges }) => cornerEdges).map(Edge.ofCorner),
    ...Array.from(viewpoint.axisStrokes, stroke => Edge.ofAxis(stroke, viewpoint)),
  ]
}

/** Every edge of the project, image by image. */
export function edgesOf({ viewpoints, lines }: { viewpoints: Iterable<Viewpoint>, lines: Iterable<Line> }): Edge[] {
  return Array.from(viewpoints).flatMap(viewpoint => edgesIn(viewpoint, lines))
}
