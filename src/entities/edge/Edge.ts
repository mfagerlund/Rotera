import type { ISelectable, SelectableType } from '../../types/selectable'
import type { ImagePoint } from '../imagePoint'
import type { Line } from '../line'
import type { Viewpoint } from '../viewpoint'
import type { WorldPoint } from '../world-point'

/** What an edge is stored on: a line with clicks along it, or an image point placed where two strokes cross. */
type EdgeSource = Line | ImagePoint

const edgesBySource = new WeakMap<EdgeSource, WeakMap<Viewpoint, Edge>>()

/**
 * An edge marked in one image, as the user sees and selects it. It holds no data of its own: the clicks stay on the
 * line and the two strokes of a corner stay on the image point. There is one Edge per source and image, so it can be
 * compared by reference.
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

  private static of(source: EdgeSource, viewpoint: Viewpoint): Edge {
    let edges = edgesBySource.get(source)
    if (!edges) edgesBySource.set(source, edges = new WeakMap())
    let edge = edges.get(viewpoint)
    if (!edge) edges.set(viewpoint, edge = new Edge(source, viewpoint))
    return edge
  }

  /** The line this edge marks; null for the two edges of a corner. */
  get line(): Line | null {
    return 'clicks' in this.source ? this.source : null
  }

  /** The corner's image point; null for an edge along a line. */
  get imagePoint(): ImagePoint | null {
    return 'clicks' in this.source ? null : this.source
  }

  /** What the edge is named after: its line, or the corner's world point. */
  get owner(): Line | WorldPoint {
    return 'clicks' in this.source ? this.source : this.source.worldPoint as WorldPoint
  }

  /** False once the clicks, the strokes or what they belong to are deleted. */
  get exists(): boolean {
    if ('clicks' in this.source) {
      return this.source.pointA.connectedLines.has(this.source) && this.source.clicks.in(this.viewpoint).length > 0
    }
    return this.viewpoint.imagePoints.has(this.source) && this.source.cornerEdges !== undefined
  }

  getType(): SelectableType {
    return 'edge'
  }

  getName(): string {
    return `${this.owner.getName()} @ ${this.viewpoint.getName()}`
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
    return this.line ? 'Its clicks in this image are deleted, and the line too if nothing else places it' : 'Its two strokes are deleted; the point stays where it is'
  }
}

/** The edges marked in one image. */
export function edgesIn(viewpoint: Viewpoint, lines: Iterable<Line>): Edge[] {
  return [
    ...Array.from(lines).filter(line => line.clicks.in(viewpoint).length > 0).map(line => Edge.ofLine(line, viewpoint)),
    ...Array.from(viewpoint.imagePoints).filter(({ cornerEdges }) => cornerEdges).map(Edge.ofCorner),
  ]
}

/** Every edge of the project, image by image. */
export function edgesOf({ viewpoints, lines }: { viewpoints: Iterable<Viewpoint>, lines: Iterable<Line> }): Edge[] {
  return Array.from(viewpoints).flatMap(viewpoint => edgesIn(viewpoint, lines))
}
