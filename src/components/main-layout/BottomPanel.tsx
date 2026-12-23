import React from 'react'
import { observer } from 'mobx-react-lite'
import { WorldPoint } from '../../entities/world-point'
import { Line as LineEntity, LineDirection } from '../../entities/line'
import { Viewpoint } from '../../entities/viewpoint'
import { Project } from '../../entities/project'
import { CoplanarPointsConstraint } from '../../entities/constraints/coplanar-points-constraint'
import { Constraint } from '../../entities/constraints'
import { Plane } from '../../entities/plane'
import type { EntityPopupKey, EntityPopups } from '../../hooks/useMainLayoutState'
import type { LineUpdates } from '../../hooks/useDomainOperations'
import WorldPointsManager from '../WorldPointsManager'
import LinesManager from '../LinesManager'
import PlanesManager from '../PlanesManager'
import ImagePointsManager, { ImagePointReference } from '../ImagePointsManager'
import ConstraintsManager from '../ConstraintsManager'
import CoplanarConstraintsManager from '../CoplanarConstraintsManager'
import ArucoMarkersManager from '../ArucoMarkersManager'
import { CirclesManager } from '../CirclesManager'
import type { Circle } from '../../entities/circle'
import { EdgesManager } from '../EdgesManager'
import type { Edge } from '../../entities/edge'
import type { ArucoMarker } from '../../entities/aruco-marker'
import WorldPointEditor from '../WorldPointEditor'
import { VanishingPointQualityWindow } from '../VanishingPointQualityWindow'
import OptimizationPanel from '../OptimizationPanel'

// Line creation options
interface LineConstraints {
  name?: string
  color?: string
  isConstruction?: boolean
  direction?: LineDirection
  targetLength?: number
  tolerance?: number
}

interface BottomPanelProps {
  entityPopups: EntityPopups
  onClosePopup: (popup: EntityPopupKey) => void
  optimizeTrigger?: number
  linesMap: Map<string, LineEntity>
  allWorldPoints: WorldPoint[]
  selectedLines: LineEntity[]
  onEditLine: (line: LineEntity) => void
  onDeleteLine: (line: LineEntity) => void
  onDeleteAllLines: () => void
  onUpdateLine: (line: LineEntity, updates: LineUpdates) => void
  onToggleLineVisibility: (line: LineEntity) => void
  onSelectLine: (line: LineEntity) => void
  onCreateLine: (pointA: WorldPoint, pointB: WorldPoint, lineConstraints?: LineConstraints) => void
  selectedPlanes: Plane[]
  onEditPlane: (plane: Plane) => void
  onDeletePlane: (plane: Plane) => void
  onTogglePlaneVisibility: (plane: Plane) => void
  onSelectPlane: (plane: Plane) => void
  worldPointsMap: Set<WorldPoint>
  viewpointsMap: Map<string, Viewpoint>
  onEditImagePoint: (ref: ImagePointReference) => void
  onDeleteImagePoint: (ref: ImagePointReference) => void
  onDeleteAllImagePoints?: () => void
  onSelectImagePoint: (ref: ImagePointReference) => void
  constraints: Constraint[]
  allLines: LineEntity[]
  onEditConstraint: (constraint: Constraint) => void
  onDeleteConstraint: (constraint: Constraint) => void
  onDeleteAllConstraints?: () => void
  onSelectConstraint: (constraint: Constraint) => void
  onEditCoplanarConstraint?: (constraint: CoplanarPointsConstraint) => void
  onDeleteCoplanarConstraint?: (constraint: CoplanarPointsConstraint) => void
  onDeleteAllCoplanarConstraints?: () => void
  onSelectCoplanarConstraint?: (constraint: CoplanarPointsConstraint) => void
  onHoverCoplanarConstraint?: (constraint: CoplanarPointsConstraint | null) => void
  selectedCoplanarConstraints?: CoplanarPointsConstraint[]
  hoveredCoplanarConstraint?: CoplanarPointsConstraint | null
  selectedMarkers: ArucoMarker[]
  onDeleteArucoMarker: (marker: ArucoMarker) => void
  onDeleteAllArucoMarkers: () => void
  onSelectArucoMarker: (marker: ArucoMarker) => void
  selectedCircles: Circle[]
  onMarkEdge: (line: LineEntity) => void
  onEditCircle: (circle: Circle) => void
  onDeleteCircle: (circle: Circle) => void
  onDeleteAllCircles: () => void
  onSelectCircle: (circle: Circle) => void

  selectedEdges: Edge[]
  onEditEdge: (edge: Edge) => void
  onDeleteEdge: (edge: Edge) => void
  onDeleteAllEdges: () => void
  onSelectEdge: (edge: Edge) => void
  project: Project | null
  onOptimizationStart?: () => void
  onOptimizationComplete: (success: boolean, message: string) => void
  onSelectWorldPoint?: (worldPoint: WorldPoint) => void
  onHoverWorldPoint?: (worldPoint: WorldPoint | null) => void
  onHoverLine?: (line: LineEntity | null) => void
  isWorldPointSelected?: (worldPoint: WorldPoint) => boolean
  isLineSelected?: (line: LineEntity) => boolean
  hoveredWorldPoint?: WorldPoint | null
  worldPointEditWindow: { isOpen: boolean; worldPoint: WorldPoint | null }
  onCloseWorldPointEdit: () => void
  onUpdateWorldPoint: (worldPoint: WorldPoint) => void
  onDeleteWorldPoint: (worldPoint: WorldPoint) => void
  onDeleteAllWorldPoints?: () => void
  onEditWorldPointFromManager?: (worldPoint: WorldPoint) => void
  selectedWorldPoints?: WorldPoint[]
  currentViewpoint: Viewpoint | null
  onStartPlacement?: (worldPoint: WorldPoint) => void
  onAddImagePoint?: (worldPoint: WorldPoint, viewpoint: Viewpoint, u: number, v: number) => void
}

export const BottomPanel: React.FC<BottomPanelProps> = observer(({
  entityPopups,
  onClosePopup,
  optimizeTrigger,
  linesMap,
  allWorldPoints,
  selectedLines,
  onEditLine,
  onDeleteLine,
  onDeleteAllLines,
  onUpdateLine,
  onToggleLineVisibility,
  onSelectLine,
  onCreateLine,
  selectedPlanes,
  onEditPlane,
  onDeletePlane,
  onTogglePlaneVisibility,
  onSelectPlane,
  worldPointsMap,
  viewpointsMap,
  onEditImagePoint,
  onDeleteImagePoint,
  onDeleteAllImagePoints,
  onSelectImagePoint,
  constraints,
  allLines,
  onEditConstraint,
  onDeleteConstraint,
  onDeleteAllConstraints,
  onSelectConstraint,
  onEditCoplanarConstraint,
  onDeleteCoplanarConstraint,
  onDeleteAllCoplanarConstraints,
  onSelectCoplanarConstraint,
  onHoverCoplanarConstraint,
  selectedCoplanarConstraints = [],
  hoveredCoplanarConstraint,
  selectedMarkers,
  onDeleteArucoMarker,
  onDeleteAllArucoMarkers,
  onSelectArucoMarker,
  selectedCircles,
  onMarkEdge,
  onEditCircle,
  onDeleteCircle,
  onDeleteAllCircles,
  onSelectCircle,
  selectedEdges,
  onEditEdge,
  onDeleteEdge,
  onDeleteAllEdges,
  onSelectEdge,
  project,
  onOptimizationStart,
  onOptimizationComplete,
  onSelectWorldPoint,
  onHoverWorldPoint,
  onHoverLine,
  isWorldPointSelected,
  isLineSelected,
  hoveredWorldPoint,
  worldPointEditWindow,
  onCloseWorldPointEdit,
  onUpdateWorldPoint,
  onDeleteWorldPoint,
  onDeleteAllWorldPoints,
  onEditWorldPointFromManager,
  selectedWorldPoints = [],
  currentViewpoint,
  onStartPlacement,
  onAddImagePoint
}) => {
  return (
    <>
      <WorldPointsManager
        isOpen={entityPopups.showWorldPointsPopup}
        onClose={() => onClosePopup('showWorldPointsPopup')}
        worldPoints={worldPointsMap}
        viewpoints={viewpointsMap}
        selectedWorldPoints={selectedWorldPoints}
        onEditWorldPoint={onEditWorldPointFromManager}
        onDeleteWorldPoint={onDeleteWorldPoint}
        onDeleteAllWorldPoints={onDeleteAllWorldPoints}
        onSelectWorldPoint={onSelectWorldPoint}
        currentViewpoint={currentViewpoint}
        onStartPlacement={onStartPlacement}
        onAddImagePoint={onAddImagePoint}
      />

      <LinesManager
        isOpen={entityPopups.showLinesPopup}
        onClose={() => onClosePopup('showLinesPopup')}
        lines={linesMap}
        allWorldPoints={allWorldPoints}
        selectedLines={selectedLines}
        onEditLine={onEditLine}
        onDeleteLine={onDeleteLine}
        onDeleteAllLines={onDeleteAllLines}
        onUpdateLine={onUpdateLine}
        onToggleLineVisibility={onToggleLineVisibility}
        onSelectLine={onSelectLine}
        onCreateLine={onCreateLine}
        onMarkEdge={onMarkEdge}
      />

      <PlanesManager
        isOpen={entityPopups.showPlanesPopup}
        onClose={() => onClosePopup('showPlanesPopup')}
        planes={[]}
        allWorldPoints={allWorldPoints}
        selectedPlanes={selectedPlanes}
        onEditPlane={onEditPlane}
        onDeletePlane={onDeletePlane}
        onTogglePlaneVisibility={onTogglePlaneVisibility}
        onSelectPlane={onSelectPlane}
      />

      <ImagePointsManager
        isOpen={entityPopups.showImagePointsPopup}
        onClose={() => onClosePopup('showImagePointsPopup')}
        worldPoints={worldPointsMap}
        images={viewpointsMap}
        onEditImagePoint={onEditImagePoint}
        onDeleteImagePoint={onDeleteImagePoint}
        onDeleteAllImagePoints={onDeleteAllImagePoints}
        onSelectImagePoint={onSelectImagePoint}
      />

      <ConstraintsManager
        isOpen={entityPopups.showConstraintsPopup}
        onClose={() => onClosePopup('showConstraintsPopup')}
        constraints={constraints}
        allWorldPoints={allWorldPoints}
        allLines={allLines}
        onEditConstraint={onEditConstraint}
        onDeleteConstraint={onDeleteConstraint}
        onDeleteAllConstraints={onDeleteAllConstraints}
        onSelectConstraint={onSelectConstraint}
      />

      {project && (
        <CoplanarConstraintsManager
          isOpen={entityPopups.showCoplanarConstraintsPopup}
          onClose={() => onClosePopup('showCoplanarConstraintsPopup')}
          constraints={project.coplanarConstraints}
          selectedConstraints={selectedCoplanarConstraints}
          onEditConstraint={onEditCoplanarConstraint}
          onDeleteConstraint={onDeleteCoplanarConstraint}
          onDeleteAllConstraints={onDeleteAllCoplanarConstraints}
          onSelectConstraint={onSelectCoplanarConstraint}
        />
      )}

      {project && (
        <ArucoMarkersManager
          isOpen={entityPopups.showArucoMarkersPopup}
          onClose={() => onClosePopup('showArucoMarkersPopup')}
          project={project}
          selectedMarkers={selectedMarkers}
          onDeleteMarker={onDeleteArucoMarker}
          onDeleteAllMarkers={onDeleteAllArucoMarkers}
          onSelectMarker={onSelectArucoMarker}
        />
      )}

      {project && (
        <EdgesManager
          isOpen={entityPopups.showEdgesPopup}
          onClose={() => onClosePopup('showEdgesPopup')}
          project={project}
          selectedEdges={selectedEdges}
          onEditEdge={onEditEdge}
          onDeleteEdge={onDeleteEdge}
          onDeleteAllEdges={onDeleteAllEdges}
          onSelectEdge={onSelectEdge}
        />
      )}

      {project && (
        <CirclesManager
          isOpen={entityPopups.showCirclesPopup}
          onClose={() => onClosePopup('showCirclesPopup')}
          project={project}
          selectedCircles={selectedCircles}
          onEditCircle={onEditCircle}
          onDeleteCircle={onDeleteCircle}
          onDeleteAllCircles={onDeleteAllCircles}
          onSelectCircle={onSelectCircle}
        />
      )}

      {project && (
        <OptimizationPanel
          isOpen={entityPopups.showOptimizationPanel}
          onClose={() => onClosePopup('showOptimizationPanel')}
          project={project}
          onOptimizationStart={onOptimizationStart}
          onOptimizationComplete={onOptimizationComplete}
          onSelectWorldPoint={onSelectWorldPoint}
          onSelectLine={onSelectLine}
          onSelectCoplanarConstraint={onSelectCoplanarConstraint}
          onHoverWorldPoint={onHoverWorldPoint}
          onHoverLine={onHoverLine}
          onHoverCoplanarConstraint={onHoverCoplanarConstraint}
          isWorldPointSelected={isWorldPointSelected}
          isLineSelected={isLineSelected}
          isCoplanarConstraintSelected={(c) => selectedCoplanarConstraints.includes(c)}
          hoveredWorldPoint={hoveredWorldPoint}
          hoveredCoplanarConstraint={hoveredCoplanarConstraint}
          optimizeTrigger={optimizeTrigger}
        />
      )}

      {worldPointEditWindow.worldPoint && (
        <WorldPointEditor
          isOpen={worldPointEditWindow.isOpen}
          onClose={onCloseWorldPointEdit}
          worldPoint={worldPointEditWindow.worldPoint}
          onUpdateWorldPoint={onUpdateWorldPoint}
          onDeleteWorldPoint={onDeleteWorldPoint}
          onDeleteImagePoint={onDeleteImagePoint}
          onAddImagePoint={onAddImagePoint}
          images={viewpointsMap}
          currentViewpoint={currentViewpoint}
        />
      )}

      <VanishingPointQualityWindow
        isOpen={entityPopups.showVPQualityWindow}
        onClose={() => onClosePopup('showVPQualityWindow')}
        currentViewpoint={currentViewpoint}
      />
    </>
  )
})
