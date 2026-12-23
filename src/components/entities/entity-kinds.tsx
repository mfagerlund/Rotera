/**
 * Every kind of entity the user works with, described once. The Entities menu, the bottom bar, the list windows, the
 * image hover and click, the Delete key and the selection summary all run on these definitions, so a kind added to
 * SelectableType has the whole set as soon as it has its entry here, and the build fails until it does.
 */
import React from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons'
import {
  faBullseye,
  faCamera,
  faCircleNotch,
  faDrawPolygon,
  faGripLines,
  faLocationDot,
  faQrcode,
  faRoad,
  faRuler,
  faSlash,
  faSquare
} from '@fortawesome/free-solid-svg-icons'
import type { ArucoMarker } from '../../entities/aruco-marker'
import type { Circle } from '../../entities/circle'
import type { Constraint } from '../../entities/constraints'
import type { CoplanarPointsConstraint } from '../../entities/constraints/coplanar-points-constraint'
import { edgesOf, type Edge } from '../../entities/edge'
import type { ImagePoint } from '../../entities/imagePoint'
import type { Line } from '../../entities/line'
import type { Project } from '../../entities/project'
import { findRectangles, type Rectangle } from '../../entities/rectangle'
import type { VanishingLine, VanishingLineAxis } from '../../entities/vanishing-line'
import type { Viewpoint } from '../../entities/viewpoint'
import type { WorldPoint } from '../../entities/world-point'
import type { DomainOperations } from '../../hooks/useDomainOperations'
import { solvedCircleShape } from '../../optimization/circle-geometry'
import { isScaleUnknown } from '../../optimization/marker-scale'
import type { ISelectable, SelectableType } from '../../types/selectable'
import { getConstraintDisplayName } from '../../utils/constraintDisplay'
import { formatXyz } from '../../utils/formatters'
import { CircleDiameterInput } from '../CircleDiameterInput'
import { MeasureInput } from '../MeasureInput'
import { describeConstraintParts, describeConstraintTarget } from './constraint-text'
import { LineEdgeButton, MarkerRedetectButton, WorldPointPlaceButtons, worldPointRowProps } from './entity-actions'
import { VanishingPointQuality } from './VanishingPointQuality'

/** An image is selectable too, but the image panel is its list. */
export type EntityKind = Exclude<SelectableType, 'viewpoint'>

interface EntityOfKind {
  point: WorldPoint
  imagePoint: ImagePoint
  line: Line
  edge: Edge
  vanishingLine: VanishingLine
  arucoMarker: ArucoMarker
  circle: Circle
  rectangle: Rectangle
  coplanarConstraint: CoplanarPointsConstraint
  constraint: Constraint
}

/** What the lists can ask of the rest of the application. */
export interface EntityListContext {
  project: Project
  currentViewpoint: Viewpoint | null
  operations: DomainOperations
  editWorldPoint: (worldPoint: WorldPoint) => void
  editLine: (line: Line) => void
  editEdge: (edge: Edge) => void
  editCircle: (circle: Circle) => void
  editCoplanarConstraint: (constraint: CoplanarPointsConstraint) => void
  markEdge: (line: Line) => void
  startPlacement: (worldPoint: WorldPoint) => void
  addImagePoint: (worldPoint: WorldPoint, viewpoint: Viewpoint, u: number, v: number) => void
}

export interface EntityActionProps<T> {
  item: T
  context: EntityListContext
  /** Shows a message under the list. */
  report: (message: string) => void
}

export interface EntityColumn<T> {
  header: string
  /** Tooltip of the header */
  title?: string
  render: (item: T, project: Project) => React.ReactNode
  className?: string
  /** Tooltip of the cell */
  describe?: (item: T) => string
}

export interface EntityKindDefinition<T extends ISelectable> {
  label: string
  /** Shorter label for the bottom bar */
  statusBarLabel: string
  icon: IconDefinition
  noun: string
  plural: string
  items: (project: Project) => T[]
  /** What the Entities menu adds to the count */
  detail?: (items: T[], project: Project) => string
  color?: (item: T) => string
  /** Absent for a kind whose name follows from what it is, which the list then shows as text. */
  rename?: (item: T, name: string) => void
  /** What rename changes, when the entity's name says more than that */
  givenName?: (item: T) => string
  /** The columns after the name */
  columns: EntityColumn<T>[]
  remove: (item: T, operations: DomainOperations) => void
  /** What else a delete takes away, as in "with their clicks in every image" */
  deletionNote?: string
  emptyMessage: string
  width: number
  edit?: (item: T, context: EntityListContext) => void
  Actions?: React.ComponentType<EntityActionProps<T>>
  rowProps?: (item: T, context: EntityListContext) => React.HTMLAttributes<HTMLTableRowElement>
  /** Shown above the list */
  Header?: React.ComponentType<{ currentViewpoint: Viewpoint | null }>
}

const countOf = <T,>(items: T[], test: (item: T) => boolean): number => items.filter(test).length

const inImages = (count: number): string => `in ${count} ${count === 1 ? 'image' : 'images'}`

const imageCount = (count: number): React.ReactNode => (
  <>
    <FontAwesomeIcon icon={faCamera} style={{ opacity: 0.5, marginRight: 4 }} />
    {count}
  </>
)

const rmsResidual = (item: { getOptimizationInfo(): { residuals: number[]; rmsResidual: number } }, digits: number, unit = ''): string => {
  const info = item.getOptimizationInfo()
  return info.residuals.length === 0 ? '-' : `${info.rmsResidual.toFixed(digits)}${unit}`
}

const clickCount = ({ clicks }: Line | Circle): string => `${clicks.size} in ${clicks.viewpoints.length}`

const lineLength = (line: Line, { worldUnit }: Project): string => {
  const length = line.length()
  if (length === null) return '-'
  const target = line.targetLength ? ` (${line.targetLength} ${worldUnit})` : ''
  return `${length.toFixed(2)} ${worldUnit}${target}`
}

const imagePointResidual = ({ u, v, reprojectedU, reprojectedV }: ImagePoint): string =>
  reprojectedU === undefined || reprojectedV === undefined
    ? '-'
    : `${Math.hypot(reprojectedU - u, reprojectedV - v).toFixed(1)}px`

const circleAxis = ({ normalAlong }: Circle): string => {
  if (normalAlong === null) return 'Solved'
  return typeof normalAlong === 'string' ? normalAlong.toUpperCase() : normalAlong.getName()
}

const markerPosition = (marker: ArucoMarker, project: Project): string => {
  if (!marker.isAnchored) return 'Solved'
  return marker.size === null && isScaleUnknown(project) ? 'Anchor, scale unknown' : 'Anchor'
}

const VanishingLineAxisSelect: React.FC<{ line: VanishingLine }> = observer(({ line }) => (
  <select
    aria-label={`Axis of ${line.getName()}`}
    value={line.axis}
    onClick={(e) => e.stopPropagation()}
    onChange={(e) => line.setAxis(e.target.value as VanishingLineAxis)}
  >
    <option value="x">X</option>
    <option value="y">Y</option>
    <option value="z">Z</option>
  </select>
))

const rectangleSide = (side: 'width' | 'height'): EntityColumn<Rectangle> => ({
  header: side === 'width' ? 'Width' : 'Height',
  className: 'length-cell',
  render: (rectangle, project) => (
    <MeasureInput
      project={project}
      value={rectangle[side]}
      label={`${side === 'width' ? 'Width' : 'Height'} of ${rectangle.name}`}
      title={`Measured ${side}. Optimize again after a change.`}
      onCommit={(value) => {
        if (value === null) return
        rectangle.setSize(side === 'width' ? value : rectangle.width, side === 'height' ? value : rectangle.height)
      }}
    />
  )
})

/** In display order. */
export const ENTITY_KINDS: { readonly [K in EntityKind]: EntityKindDefinition<EntityOfKind[K]> } = {
  point: {
    label: 'World Points',
    statusBarLabel: 'WP',
    icon: faLocationDot,
    noun: 'world point',
    plural: 'world points',
    items: (project) => Array.from(project.worldPoints),
    detail: (points) => `${countOf(points, point => point.isFullyLocked())} locked, ` +
      `${countOf(points, point => point.isFullyConstrained())} fully constrained`,
    color: (point) => point.color,
    rename: (point, name) => { point.name = name },
    columns: [
      { header: 'Images', className: 'dir-cell', render: (point) => imageCount(new Set(Array.from(point.imagePoints, click => click.viewpoint)).size) },
      { header: 'Locked', className: 'length-cell', render: (point) => formatXyz(point.lockedXyz) },
      { header: 'Inferred', className: 'length-cell', render: (point) => formatXyz(point.inferredXyz) },
      { header: 'Optimized', className: 'length-cell', render: (point) => formatXyz(point.optimizedXyz) },
      { header: 'Residual', className: 'residual-cell', render: (point) => rmsResidual(point, 1, 'px') }
    ],
    remove: (point, operations) => operations.deleteWorldPoint(point),
    emptyMessage: 'No world points created yet',
    width: 730,
    edit: (point, context) => context.editWorldPoint(point),
    Actions: WorldPointPlaceButtons,
    rowProps: worldPointRowProps
  },
  imagePoint: {
    label: 'Image Points',
    statusBarLabel: 'IP',
    icon: faBullseye,
    noun: 'image point',
    plural: 'image points',
    items: (project) => Array.from(project.imagePoints) as ImagePoint[],
    detail: (_, project) => inImages(project.viewpoints.size),
    color: (point) => (point.worldPoint as WorldPoint).color,
    columns: [
      { header: 'Image', render: (point) => point.viewpoint.getName() },
      { header: 'Position', className: 'length-cell', render: (point) => `(${point.u.toFixed(0)}, ${point.v.toFixed(0)})` },
      { header: 'Residual', className: 'residual-cell', render: imagePointResidual }
    ],
    remove: (point, operations) =>
      operations.deleteImagePointFromViewpoint(point.worldPoint as WorldPoint, point.viewpoint as Viewpoint),
    deletionNote: 'with the world points no other image shows',
    emptyMessage: 'No image points found',
    width: 480,
    edit: (point, context) => context.editWorldPoint(point.worldPoint as WorldPoint)
  },
  line: {
    label: 'Lines',
    statusBarLabel: 'Lines',
    icon: faSlash,
    noun: 'line',
    plural: 'lines',
    items: (project) => Array.from(project.lines),
    detail: (lines) => `${countOf(lines, line => line.isDirectionConstrained())} with direction, ` +
      `${countOf(lines, line => line.isDistanceConstrained())} with length`,
    color: (line) => line.color,
    rename: (line, name) => { line.name = name },
    columns: [
      { header: 'Points', className: 'points-cell', render: (line) => `${line.pointA.getName()} - ${line.pointB.getName()}` },
      { header: 'Dir', className: 'dir-cell', render: (line) => line.direction ? line.direction.toUpperCase() : '-' },
      { header: 'Length', className: 'length-cell', render: lineLength },
      {
        header: 'Edge',
        title: 'Clicks along the edge, and the images they are in',
        render: (line) => line.clicks.size === 0 ? '-' : clickCount(line),
        describe: ({ clicks }) => clicks.size === 0
          ? 'No clicks along the edge'
          : clicks.viewpoints.map(viewpoint => `${viewpoint.getName()}: ${clicks.in(viewpoint).length}`).join('\n')
      },
      { header: 'Residual', className: 'residual-cell', render: (line) => rmsResidual(line, 2) }
    ],
    remove: (line, operations) => operations.deleteLine(line),
    emptyMessage: 'No lines created yet',
    width: 580,
    edit: (line, context) => context.editLine(line),
    Actions: LineEdgeButton
  },
  edge: {
    label: 'Edges',
    statusBarLabel: 'Edges',
    icon: faGripLines,
    noun: 'edge',
    plural: 'edges',
    items: edgesOf,
    detail: (edges) => `${countOf(edges, edge => edge.line !== null)} along lines, ` +
      `${countOf(edges, edge => edge.line === null)} at corners`,
    // An edge goes by the name of the line or point it marks
    rename: (edge, name) => { edge.owner.name = name },
    givenName: (edge) => edge.owner.getName(),
    columns: [
      { header: 'Kind', render: (edge) => edge.line ? 'Line edge' : 'Corner' },
      { header: 'Image', render: (edge) => edge.viewpoint.getName() },
      {
        header: 'Marks',
        className: 'dir-cell',
        render: ({ line, viewpoint }) => line ? `${line.clicks.in(viewpoint).length} clicks` : '2 strokes'
      }
    ],
    remove: (edge, operations) => operations.deleteEdge(edge),
    emptyMessage: 'No edges yet. Press G and click along an edge, or press E and stroke the two edges of a corner.',
    width: 580,
    edit: (edge, context) => context.editEdge(edge)
  },
  vanishingLine: {
    label: 'Vanishing Lines',
    statusBarLabel: 'VL',
    icon: faRoad,
    noun: 'vanishing line',
    plural: 'vanishing lines',
    items: (project) => Array.from(project.viewpoints).flatMap(viewpoint => Array.from(viewpoint.vanishingLines)),
    detail: (lines) => (['x', 'y', 'z'] as const)
      .map(axis => `${axis.toUpperCase()} ${countOf(lines, line => line.axis === axis)}`).join(', '),
    color: (line) => line.getColor(),
    columns: [
      { header: 'Axis', render: (line) => <VanishingLineAxisSelect line={line} /> },
      { header: 'Image', render: (line) => line.viewpoint.getName() }
    ],
    remove: (line, operations) => operations.deleteVanishingLine(line),
    emptyMessage: 'No vanishing lines yet. Press V and draw along edges that run along an axis.',
    width: 360,
    Header: VanishingPointQuality
  },
  arucoMarker: {
    label: 'Markers',
    statusBarLabel: 'Markers',
    icon: faQrcode,
    noun: 'marker',
    plural: 'markers',
    items: (project) => Array.from(project.arucoMarkers),
    detail: (markers) => `${countOf(markers, marker => marker.isAnchored)} anchored`,
    rename: (marker, name) => marker.setName(name),
    columns: [
      { header: 'ArUco', className: 'dir-cell', render: (marker) => marker.markerId },
      {
        header: 'Size',
        className: 'length-cell',
        render: (marker, project) => (
          <MeasureInput
            project={project}
            value={marker.size}
            label={`Size of ${marker.label}`}
            title="The black square's edge, measured on the print. Leave empty if you can't measure it: the marker still fixes shape and orientation, but not scale. Optimize again after a change."
            placeholder="unknown"
            onCommit={(size) => marker.setSize(size)}
            optional
          />
        )
      },
      { header: 'Images', className: 'dir-cell', render: (marker) => marker.viewpoints.length },
      { header: 'Position', render: markerPosition }
    ],
    remove: (marker, operations) => operations.deleteArucoMarker(marker),
    deletionNote: 'with the corner points in every image',
    emptyMessage: 'No markers yet. Use the marker button on an image to detect them.',
    width: 500,
    Actions: MarkerRedetectButton
  },
  circle: {
    label: 'Circles',
    statusBarLabel: 'Circles',
    icon: faCircleNotch,
    noun: 'circle',
    plural: 'circles',
    items: (project) => Array.from(project.circles),
    detail: (circles) => `${countOf(circles, circle => circle.radiusIsKnown)} with known diameter`,
    rename: (circle, name) => circle.setName(name),
    columns: [
      { header: 'Diameter', className: 'length-cell', render: (circle, project) => <CircleDiameterInput circle={circle} project={project} /> },
      { header: 'Axis', render: circleAxis },
      { header: 'Clicks', className: 'dir-cell', render: clickCount },
      { header: 'Position', render: (circle) => solvedCircleShape(circle) ? 'Known' : 'Unsolved' }
    ],
    remove: (circle, operations) => operations.deleteCircle(circle),
    deletionNote: 'with the clicks in every image',
    emptyMessage: 'No circles yet. Press C and click along the outline of something round.',
    width: 580,
    edit: (circle, context) => context.editCircle(circle)
  },
  rectangle: {
    label: 'Rectangles',
    statusBarLabel: 'Rects',
    icon: faSquare,
    noun: 'rectangle',
    plural: 'rectangles',
    items: findRectangles,
    rename: (rectangle, name) => rectangle.setName(name),
    columns: [
      rectangleSide('width'),
      rectangleSide('height'),
      { header: 'Images', className: 'dir-cell', render: (rectangle) => rectangle.viewpoints.length }
    ],
    remove: (rectangle, operations) => operations.deleteRectangle(rectangle),
    deletionNote: 'with the sides and corners nothing else uses',
    emptyMessage: 'No rectangles yet. Press R and click the four corners of something with a known size.',
    width: 480
  },
  coplanarConstraint: {
    label: 'Coplanar Constraints',
    statusBarLabel: 'Coplanar',
    icon: faDrawPolygon,
    noun: 'coplanar constraint',
    plural: 'coplanar constraints',
    items: (project) => project.coplanarConstraints,
    rename: (constraint, name) => { constraint.name = name },
    columns: [
      { header: 'Points', className: 'dir-cell', render: (constraint) => constraint.points.length },
      { header: 'Residual', className: 'residual-cell', render: (constraint) => rmsResidual(constraint, 4) }
    ],
    remove: (constraint, operations) => operations.deleteConstraint(constraint),
    emptyMessage: 'No coplanar constraints created yet',
    width: 450,
    edit: (constraint, context) => context.editCoplanarConstraint(constraint)
  },
  constraint: {
    label: 'Constraints',
    statusBarLabel: 'Constraints',
    icon: faRuler,
    noun: 'constraint',
    plural: 'constraints',
    items: (project) => project.nonCoplanarConstraints,
    rename: (constraint, name) => { constraint.name = name },
    columns: [
      { header: 'Type', render: (constraint) => getConstraintDisplayName(constraint.getConstraintType()) },
      { header: 'Entities', className: 'points-cell', render: describeConstraintParts },
      { header: 'Value', className: 'length-cell', render: describeConstraintTarget }
    ],
    remove: (constraint, operations) => operations.deleteConstraint(constraint),
    emptyMessage: 'No constraints created yet',
    width: 600
  }
}

export const ENTITY_KIND_NAMES = Object.keys(ENTITY_KINDS) as EntityKind[]

/** The definition of a kind for code that handles all kinds alike. Items only ever come from the same definition. */
export function entityKind(kind: EntityKind): EntityKindDefinition<ISelectable> {
  return ENTITY_KINDS[kind] as unknown as EntityKindDefinition<ISelectable>
}

/** Whether the entity is still in the project. */
export function isInProject(entity: ISelectable, project: Project): boolean {
  const kind = entity.getType()
  return kind === 'viewpoint'
    ? Array.from<ISelectable>(project.viewpoints).includes(entity)
    : entityKind(kind).items(project).includes(entity)
}

/** "2 lines, 1 marker" */
export function countByKind(entities: ISelectable[]): string {
  return ENTITY_KIND_NAMES
    .map(kind => ({ kind, count: countOf(entities, entity => entity.getType() === kind) }))
    .filter(({ count }) => count > 0)
    .map(({ kind, count }) => `${count} ${count === 1 ? entityKind(kind).noun : entityKind(kind).plural}`)
    .join(', ')
}
