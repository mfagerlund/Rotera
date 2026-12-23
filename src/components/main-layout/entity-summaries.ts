import type { IconDefinition } from '@fortawesome/free-solid-svg-icons'
import {
  faBullseye,
  faCircleNotch,
  faDrawPolygon,
  faGripLines,
  faLocationDot,
  faQrcode,
  faRoad,
  faRuler,
  faSlash
} from '@fortawesome/free-solid-svg-icons'
import type { Project } from '../../entities/project'
import { edgesOf } from '../../entities/edge'
import type { EntityPopupKey } from '../../hooks/useMainLayoutState'

export interface EntitySummary {
  /** The list or window this entity type opens. */
  popup: EntityPopupKey
  label: string
  /** Label in the bottom status bar; entity types without one are only in the toolbar menu. */
  statusBarLabel?: string
  icon: IconDefinition
  count: number
  detail?: string
  disabled?: boolean
}

/**
 * Counts per entity type, in display order. Shared by the toolbar menu and the bottom status bar.
 * A new entity type is one more row here plus its popup key in useMainLayoutState.
 */
export function getEntitySummaries(project: Project): EntitySummary[] {
  const worldPoints = Array.from(project.worldPoints)
  const viewpoints = Array.from(project.viewpoints)
  const lines = Array.from(project.lines)
  const edges = edgesOf(project)
  const vanishingLines = viewpoints.flatMap(vp => Array.from(vp.vanishingLines))
  const onAxis = (axis: 'x' | 'y' | 'z') => vanishingLines.filter(vl => vl.axis === axis).length

  return [
    {
      popup: 'showWorldPointsPopup',
      label: 'World Points',
      statusBarLabel: 'WP',
      icon: faLocationDot,
      count: worldPoints.length,
      detail: `${worldPoints.filter(wp => wp.isFullyLocked()).length} locked, ` +
        `${worldPoints.filter(wp => wp.isFullyConstrained()).length} fully constrained`
    },
    {
      popup: 'showImagePointsPopup',
      label: 'Image Points',
      statusBarLabel: 'IP',
      icon: faBullseye,
      count: viewpoints.reduce((total, vp) => total + vp.imagePoints.size, 0),
      detail: `in ${viewpoints.length} ${viewpoints.length === 1 ? 'image' : 'images'}`
    },
    {
      popup: 'showLinesPopup',
      label: 'Lines',
      statusBarLabel: 'Lines',
      icon: faSlash,
      count: lines.length,
      detail: `${lines.filter(line => line.isDirectionConstrained()).length} with direction, ` +
        `${lines.filter(line => line.isDistanceConstrained()).length} with length`
    },
    {
      popup: 'showEdgesPopup',
      label: 'Edges',
      statusBarLabel: 'Edges',
      icon: faGripLines,
      count: edges.length,
      detail: `${edges.filter(edge => edge.line).length} along lines, ` +
        `${edges.filter(edge => edge.imagePoint).length} at corners`
    },
    {
      popup: 'showVPQualityWindow',
      label: 'Vanishing Lines',
      icon: faRoad,
      count: vanishingLines.length,
      detail: `X ${onAxis('x')}, Y ${onAxis('y')}, Z ${onAxis('z')}`,
      // The window shows the current image's vanishing points, so it needs an image
      disabled: viewpoints.length === 0
    },
    {
      popup: 'showArucoMarkersPopup',
      label: 'Markers',
      statusBarLabel: 'Markers',
      icon: faQrcode,
      count: project.arucoMarkers.size,
      detail: `${Array.from(project.arucoMarkers).filter(marker => marker.isAnchored).length} anchored`
    },
    {
      popup: 'showCirclesPopup',
      label: 'Circles',
      statusBarLabel: 'Circles',
      icon: faCircleNotch,
      count: project.circles.size,
      detail: `${Array.from(project.circles).filter(circle => circle.radiusIsKnown).length} with known diameter`
    },
    {
      popup: 'showCoplanarConstraintsPopup',
      label: 'Coplanar Constraints',
      statusBarLabel: 'Coplanar',
      icon: faDrawPolygon,
      count: project.coplanarConstraints.length
    },
    {
      popup: 'showConstraintsPopup',
      label: 'Constraints',
      statusBarLabel: 'Constraints',
      icon: faRuler,
      count: project.nonCoplanarConstraints.length
    }
  ]
}
