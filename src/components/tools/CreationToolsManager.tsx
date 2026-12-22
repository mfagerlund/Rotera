// Creation Tools Manager - Handles all geometry creation tools

import React, { useState, useCallback, useMemo, useEffect } from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faLocationDot, faGripLines, faRuler, faSquare, faPaintBrush, faChevronLeft, faLink, faDraftingCompass, faThumbTack, faCropSimple, faQrcode } from '@fortawesome/free-solid-svg-icons'
import { faCircle as faCircleRegular, faFile } from '@fortawesome/free-regular-svg-icons'
import LineCreationTool from './LineCreationTool'
import LoopTraceTool from './LoopTraceTool'
import OrientationPaintTool from './OrientationPaintTool'
import CoplanarCreationTool from './CoplanarCreationTool'
import VanishingLineTool from './VanishingLineTool'
import { MarkerDetectionDialog } from '../MarkerDetectionDialog'
import { getProject } from '../../store/project-store'
import EdgeCornerTool from './EdgeCornerTool'
import CircleTool from './CircleTool'
import { EdgeTool } from './EdgeTool'
import { RectangleTool } from './RectangleTool'
import type { ActiveTool } from '../../hooks/useMainLayoutState'
import type { EdgeCornerTool as EdgeCornerToolState } from '../../hooks/useEdgeCornerTool'
import type { CircleTool as CircleToolState } from '../../hooks/useCircleTool'
import type { EdgeTool as EdgeToolState } from '../../hooks/useEdgeTool'
import type { RectangleTool as RectangleToolState } from '../../hooks/useRectangleTool'
import FloatingWindow from '../FloatingWindow'
import { Line, LineDirection } from '../../entities/line'
import { WorldPoint } from '../../entities/world-point'
import { Viewpoint } from '../../entities/viewpoint'
import { VanishingLine } from '../../entities/vanishing-line'
import { ConstructionPreview } from '../image-viewer/types'
import type { ISelectable } from '../../types/selectable'
import { getEntityKey } from '../../utils/entityKeys'
import { getSelectionPoints, MIN_COPLANAR_POINTS } from '../../utils/selectionPoints'
import { CoplanarPointsConstraint } from '../../entities/constraints/coplanar-points-constraint'
import { Constraint } from '../../entities/constraints/base-constraint'
import '../../styles/tools.css'

interface LineConstraints {
  name?: string
  color?: string
  isConstruction?: boolean
  direction?: LineDirection
  targetLength?: number
  tolerance?: number
}

interface CreationToolsManagerProps {
  selectedEntities: ISelectable[]
  activeTool: ActiveTool
  onToolChange: (tool: ActiveTool) => void
  edgeCornerTool: EdgeCornerToolState
  circleTool: CircleToolState
  edgeTool: EdgeToolState
  rectangleTool: RectangleToolState
  currentVanishingLineAxis?: 'x' | 'y' | 'z'
  onVanishingLineAxisChange?: (axis: 'x' | 'y' | 'z') => void
  orientationPaintDirection?: LineDirection
  onOrientationPaintDirectionChange?: (direction: LineDirection) => void
  allWorldPoints: WorldPoint[]
  existingLines: Map<string, Line>
  onCreatePoint: (imageId: string, u: number, v: number) => void
  onCreateLine: (pointA: WorldPoint, pointB: WorldPoint, constraints?: LineConstraints) => void
  onCreateConstraint?: (constraint: Constraint) => void
  onCreatePlane: (definition: { name: string; points: WorldPoint[] }) => void
  onConstructionPreviewChange?: (preview: ConstructionPreview | null) => void
  onClearSelection?: () => void
  onSelectWorldPoint?: (worldPoint: WorldPoint) => void
  selectedWorldPoints?: WorldPoint[]
  currentViewpoint?: Viewpoint
  editingLine?: Line | null
  onUpdateLine?: (lineEntity: Line, updatedLine: Partial<LineConstraints & { name: string; color: string; isConstruction: boolean }>) => void
  onDeleteLine?: (line: Line) => void
  onClearEditingLine?: () => void
  projectConstraints?: Constraint[]
  editingCoplanarConstraint?: CoplanarPointsConstraint | null
  onUpdateCoplanarConstraint?: (constraint: CoplanarPointsConstraint, updates: { name: string; points: WorldPoint[] }) => void
  onDeleteCoplanarConstraint?: (constraint: CoplanarPointsConstraint) => void
  onClearEditingCoplanarConstraint?: () => void
}

const COLLAPSED_STORAGE_KEY = 'creation-tools-collapsed'

export const CreationToolsManager: React.FC<CreationToolsManagerProps> = observer(({
  selectedEntities,
  activeTool,
  onToolChange,
  edgeCornerTool,
  circleTool,
  edgeTool,
  rectangleTool,
  currentVanishingLineAxis = 'x',
  onVanishingLineAxisChange,
  orientationPaintDirection = 'free',
  onOrientationPaintDirectionChange,
  allWorldPoints,
  existingLines,
  onCreatePoint,
  onCreateLine,
  onCreateConstraint,
  onCreatePlane,
  onConstructionPreviewChange,
  onClearSelection,
  onSelectWorldPoint,
  selectedWorldPoints = [],
  currentViewpoint,
  editingLine = null,
  onUpdateLine,
  onDeleteLine,
  onClearEditingLine,
  projectConstraints = [],
  editingCoplanarConstraint = null,
  onUpdateCoplanarConstraint,
  onDeleteCoplanarConstraint,
  onClearEditingCoplanarConstraint
}) => {
  const [toolMessage, setToolMessage] = useState<string>('')
  const [isRightHandGuideOpen, setIsRightHandGuideOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(() => {
    const stored = localStorage.getItem(COLLAPSED_STORAGE_KEY)
    return stored === 'true'
  })

  useEffect(() => {
    localStorage.setItem(COLLAPSED_STORAGE_KEY, String(isCollapsed))
  }, [isCollapsed])

  const toggleCollapsed = useCallback(() => {
    setIsCollapsed(prev => !prev)
  }, [])

  // Split selected entities by type
  const selectedPoints = useMemo(() =>
    selectedEntities.filter(e => e.getType() === 'point') as WorldPoint[],
    [selectedEntities]
  )
  const selectedLines = useMemo(() =>
    selectedEntities.filter(e => e.getType() === 'line') as Line[],
    [selectedEntities]
  )
  const selectedPlanes = useMemo(() =>
    selectedEntities.filter(e => e.getType() === 'plane'),
    [selectedEntities]
  )
  const selectedVanishingLines = useMemo(() =>
    selectedEntities.filter(e => e.getType() === 'vanishingLine') as VanishingLine[],
    [selectedEntities]
  )

  const handleLinePreviewChange = useCallback((linePreview: {
    type: 'line'
    pointA?: WorldPoint
    pointB?: WorldPoint
    showToCursor?: boolean
  } | null) => {
    if (!onConstructionPreviewChange) return
    if (!linePreview) {
      onConstructionPreviewChange(null)
      return
    }
    onConstructionPreviewChange({
      type: 'line',
      pointA: linePreview.pointA,
      pointB: linePreview.pointB,
      showToCursor: linePreview.showToCursor
    })
  }, [onConstructionPreviewChange])

  const handleToolActivation = useCallback((tool: ActiveTool) => {
    if (activeTool === tool) {
      // Deactivate if same tool clicked
      onToolChange('select')
      setToolMessage('')
      if (tool === 'line' && onClearEditingLine) {
        onClearEditingLine()
      }
      if (tool === 'plane' && onClearEditingCoplanarConstraint) {
        onClearEditingCoplanarConstraint()
      }
      if (tool === 'loop' && onConstructionPreviewChange) {
        onConstructionPreviewChange(null)
      }
    } else {
      // Activating a new tool - clear editing state
      if (tool === 'line' && onClearEditingLine) {
        onClearEditingLine()
      }
      if (tool === 'plane' && onClearEditingCoplanarConstraint) {
        onClearEditingCoplanarConstraint()
      }
      onToolChange(tool)
      setToolMessage('')
    }
  }, [activeTool, onToolChange, onClearEditingLine, onClearEditingCoplanarConstraint, onConstructionPreviewChange])

  const openRightHandGuide = useCallback(() => setIsRightHandGuideOpen(true), [])
  const closeRightHandGuide = useCallback(() => setIsRightHandGuideOpen(false), [])

  const handleSelectedVLAxisChange = useCallback((axis: 'x' | 'y' | 'z') => {
    selectedVanishingLines.forEach(vl => vl.setAxis(axis))
  }, [selectedVanishingLines])

  const handleToolCancel = useCallback(() => {
    if (activeTool === 'loop' && onClearSelection) {
      onClearSelection()
    }
    onToolChange('select')
    setToolMessage('')
    // Clear construction preview when canceling
    if (onConstructionPreviewChange) {
      onConstructionPreviewChange(null)
    }
  }, [onToolChange, onConstructionPreviewChange, activeTool, onClearSelection])

  const handleToolStateChange = useCallback((isActive: boolean, message?: string) => {
    if (message) {
      setToolMessage(message)
    }
  }, [])

  // Determine if tools should be enabled based on selection
  const canCreateLine = () => {
    return selectedPoints.length >= 0 && selectedPoints.length <= 2
  }

  const canCreatePlane = () => {
    return getSelectionPoints(selectedPoints, selectedLines).length >= MIN_COPLANAR_POINTS
  }

  // Coincident action: exactly 1 line + 1 or more points selected
  const getCoincidentCandidates = (): WorldPoint[] => {
    if (selectedLines.length !== 1 || selectedPoints.length === 0) return []
    const line = selectedLines[0]
    return selectedPoints.filter(p =>
      p !== line.pointA && p !== line.pointB && !line.hasCoincidentPoint(p)
    )
  }

  const coincidentCandidates = getCoincidentCandidates()
  const canCreateCoincident = coincidentCandidates.length > 0

  const handleCreateCoincident = useCallback(() => {
    if (selectedLines.length !== 1) return
    const line = selectedLines[0]
    const candidates = selectedPoints.filter(p =>
      p !== line.pointA && p !== line.pointB && !line.hasCoincidentPoint(p)
    )
    candidates.forEach(p => line.addCoincidentPoint(p))
  }, [selectedLines, selectedPoints])

  const getLineButtonTooltip = () => {
    if (selectedPoints.length > 2) {
      return 'Select 0, 1, or 2 points to create line'
    }
    if (selectedPoints.length === 2) {
      return 'Create line between selected points'
    }
    if (selectedPoints.length === 1) {
      return 'Select second point for line'
    }
    return 'Select points for line creation'
  }

  const getPlaneButtonTooltip = () => {
    const planePoints = getSelectionPoints(selectedPoints, selectedLines)
    if (canCreatePlane()) {
      return `Create coplanar constraint with ${planePoints.length} points`
    }
    return `Select 4+ points or lines (have ${planePoints.length} unique points)`
  }

  const [detectingMarkers, setDetectingMarkers] = useState<Viewpoint | null>(null)

  return (
    <div className={`creation-tools-panel ${isCollapsed ? 'collapsed' : ''}`}>
      <div className="tools-header">
        <button
          className="collapse-toggle"
          onClick={toggleCollapsed}
          title={isCollapsed ? 'Expand toolbar' : 'Collapse toolbar'}
        >
          <FontAwesomeIcon icon={faChevronLeft} />
        </button>
        {!isCollapsed && toolMessage && (
          <div className="tool-status-message">
            {toolMessage}
          </div>
        )}
      </div>

      <div className="tool-buttons">
        {/* Create Group */}
        <button
          className={`tool-button ${activeTool === 'point' ? 'active' : ''}`}
          onClick={() => handleToolActivation('point')}
          title="Create point in image view (W)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faLocationDot} /></span>
          {!isCollapsed && <span className="tool-label">Point</span>}
          {!isCollapsed && <span className="tool-shortcut">W</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'edgeCorner' ? 'active' : ''}`}
          onClick={() => handleToolActivation('edgeCorner')}
          title="Place a point where two edges intersect (E)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faCropSimple} /></span>
          {!isCollapsed && <span className="tool-label">Corner</span>}
          {!isCollapsed && <span className="tool-shortcut">E</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'line' ? 'active' : ''} ${!canCreateLine() ? 'disabled' : ''}`}
          onClick={() => canCreateLine() && handleToolActivation('line')}
          disabled={!canCreateLine()}
          title={isCollapsed ? `${getLineButtonTooltip()} (L)` : getLineButtonTooltip()}
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faRuler} /></span>
          {!isCollapsed && <span className="tool-label">Line</span>}
          {!isCollapsed && <span className="tool-shortcut">L</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'circle' ? 'active' : ''}`}
          onClick={() => handleToolActivation('circle')}
          title="Mark a circle, cylinder or cone by clicking along its outline (C)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faCircleRegular} /></span>
          {!isCollapsed && <span className="tool-label">Circle</span>}
          {!isCollapsed && <span className="tool-shortcut">C</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'edge' ? 'active' : ''}`}
          onClick={() => handleToolActivation('edge')}
          title="Mark the edge of a line whose ends are hidden or outside the image (G)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faGripLines} /></span>
          {!isCollapsed && <span className="tool-label">Edge</span>}
          {!isCollapsed && <span className="tool-shortcut">G</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'rectangle' ? 'active' : ''}`}
          onClick={() => handleToolActivation('rectangle')}
          title="Add a sheet, card or other rectangle of known size by its four corners (R)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faFile} /></span>
          {!isCollapsed && <span className="tool-label">Rectangle</span>}
          {!isCollapsed && <span className="tool-shortcut">R</span>}
        </button>

        {/* Divider */}
        {!isCollapsed && <div className="tool-divider" />}

        {/* Trace Group */}
        <button
          className={`tool-button ${activeTool === 'loop' ? 'active' : ''}`}
          onClick={() => handleToolActivation('loop')}
          title="Loop trace - String together points and create lines (O)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faLink} /></span>
          {!isCollapsed && <span className="tool-label">Loop</span>}
          {!isCollapsed && <span className="tool-shortcut">O</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'vanishing' ? 'active' : ''}`}
          onClick={() => handleToolActivation('vanishing')}
          title="Draw vanishing lines for camera initialization (V)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faDraftingCompass} /></span>
          {!isCollapsed && <span className="tool-label">Vanishing</span>}
          {!isCollapsed && <span className="tool-shortcut">V</span>}
        </button>

        <button
          className="tool-button"
          onClick={() => currentViewpoint && setDetectingMarkers(currentViewpoint)}
          disabled={!currentViewpoint}
          title="Detect ArUco markers in the current image"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faQrcode} /></span>
          {!isCollapsed && <span className="tool-label">Markers</span>}
        </button>

        {/* Divider */}
        {!isCollapsed && <div className="tool-divider" />}

        {/* Constrain Group */}
        <button
          className={`tool-button ${activeTool === 'plane' ? 'active' : ''} ${!canCreatePlane() ? 'disabled' : ''}`}
          onClick={() => canCreatePlane() && handleToolActivation('plane')}
          disabled={!canCreatePlane()}
          title={isCollapsed ? `${getPlaneButtonTooltip()} (P)` : getPlaneButtonTooltip()}
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faSquare} /></span>
          {!isCollapsed && <span className="tool-label">Coplanar</span>}
          {!isCollapsed && <span className="tool-shortcut">P</span>}
        </button>

        <button
          className={`tool-button ${canCreateCoincident ? '' : 'disabled'}`}
          onClick={() => canCreateCoincident && handleCreateCoincident()}
          disabled={!canCreateCoincident}
          title={canCreateCoincident
            ? `Make ${coincidentCandidates.length} point${coincidentCandidates.length !== 1 ? 's' : ''} coincident with ${selectedLines[0].name || 'line'}`
            : 'Select 1 line + points to make coincident'}
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faThumbTack} /></span>
          {!isCollapsed && <span className="tool-label">Coincident</span>}
        </button>

        <button
          className={`tool-button ${activeTool === 'orientationPaint' ? 'active' : ''}`}
          onClick={() => handleToolActivation('orientationPaint')}
          title="Paint line orientations - click lines to apply selected direction (D)"
        >
          <span className="tool-icon"><FontAwesomeIcon icon={faPaintBrush} /></span>
          {!isCollapsed && <span className="tool-label">Orient</span>}
          {!isCollapsed && <span className="tool-shortcut">D</span>}
        </button>
      </div>


      {/* Floating Line Tool - handles both creation and editing */}
      <FloatingWindow
        title={editingLine ? `Edit Line: ${editingLine.name}` : "Create Line"}
        isOpen={activeTool === 'line'}
        onClose={handleToolCancel}
        storageKey="line-tool"
        showOkCancel={true}
        onOk={() => {
          // Trigger save via custom event
          window.dispatchEvent(new CustomEvent('lineToolSave'))
        }}
        onCancel={handleToolCancel}
        onDelete={editingLine && onDeleteLine ? () => {
          onDeleteLine(editingLine)
          handleToolCancel()
        } : undefined}
        okText={editingLine ? "Save" : "Create"}
        cancelText="Cancel"
      >
        <LineCreationTool
          selectedPoints={editingLine ? [] : selectedPoints}
          allWorldPoints={allWorldPoints}
          existingLines={existingLines}
          onCreateLine={onCreateLine}
          onCancel={handleToolCancel}
          onConstructionPreviewChange={handleLinePreviewChange}
          isActive={activeTool === 'line'}
          showHeader={false}
          showActionButtons={false}
          editMode={!!editingLine}
          existingLine={editingLine || undefined}
          existingConstraints={[]}
          onUpdateLine={onUpdateLine}
          onDeleteLine={onDeleteLine}
          onSelectWorldPoint={onSelectWorldPoint}
          selectedWorldPoints={selectedWorldPoints}
        />
      </FloatingWindow>

      {/* Floating Loop Trace Tool */}
      <FloatingWindow
        title="Loop Trace"
        isOpen={activeTool === 'loop'}
        onClose={handleToolCancel}
        storageKey="loop-trace-tool"
        showOkCancel={true}
        onOk={() => {
          // Trigger save via custom event
          window.dispatchEvent(new CustomEvent('loopToolSave'))
        }}
        onCancel={handleToolCancel}
        okText="Complete"
        cancelText="Cancel"
      >
        <LoopTraceTool
          selectedPoints={selectedPoints}
          allWorldPoints={allWorldPoints}
          existingLines={existingLines}
          onCreateLine={onCreateLine}
          onCreateConstraint={onCreateConstraint}
          onCancel={handleToolCancel}
          onConstructionPreviewChange={onConstructionPreviewChange}
          onClearSelection={onClearSelection}
          isActive={activeTool === 'loop'}
          showHeader={false}
          showActionButtons={false}
        />
      </FloatingWindow>

      {/* Floating Coplanar Constraint Tool */}
      <FloatingWindow
        title={editingCoplanarConstraint ? `Edit: ${editingCoplanarConstraint.getName()}` : "Create Coplanar Constraint"}
        isOpen={activeTool === 'plane'}
        onClose={handleToolCancel}
        storageKey="coplanar-tool"
        width={400}
        maxHeight={500}
        showOkCancel={true}
        onOk={() => {
          window.dispatchEvent(new CustomEvent('coplanarToolSave'))
        }}
        onCancel={handleToolCancel}
        onDelete={editingCoplanarConstraint && onDeleteCoplanarConstraint ? () => {
          onDeleteCoplanarConstraint(editingCoplanarConstraint)
          handleToolCancel()
        } : undefined}
        okText={editingCoplanarConstraint ? "Save" : "Create"}
        cancelText="Cancel"
      >
        <CoplanarCreationTool
          selectedPoints={editingCoplanarConstraint ? [] : selectedPoints}
          selectedLines={editingCoplanarConstraint ? [] : selectedLines}
          allWorldPoints={allWorldPoints}
          onCreateConstraint={(constraint) => {
            onCreateConstraint?.(constraint)
          }}
          onUpdateConstraint={onUpdateCoplanarConstraint}
          onDeleteConstraint={onDeleteCoplanarConstraint}
          onCancel={handleToolCancel}
          isActive={activeTool === 'plane'}
          editMode={!!editingCoplanarConstraint}
          existingConstraint={editingCoplanarConstraint || undefined}
        />
      </FloatingWindow>

      {/* Floating Orientation Paint Tool */}
      <FloatingWindow
        title="Paint Orientation"
        isOpen={activeTool === 'orientationPaint'}
        onClose={handleToolCancel}
        storageKey="orientation-paint-tool"
        showOkCancel={false}
        minWidth={100}
        minHeight={40}
      >
        <OrientationPaintTool
          isActive={activeTool === 'orientationPaint'}
          onCancel={handleToolCancel}
          onPaintLine={(line, direction) => {
            if (onUpdateLine) {
              onUpdateLine(line, { direction })
            }
          }}
          selectedDirection={orientationPaintDirection}
          onDirectionChange={onOrientationPaintDirectionChange || (() => {})}
        />
      </FloatingWindow>

      {/* Floating Corner from Edges Tool */}
      <FloatingWindow
        title="Corner from Edges"
        isOpen={activeTool === 'edgeCorner'}
        onClose={handleToolCancel}
        storageKey="edge-corner-tool"
        showOkCancel={true}
        onOk={edgeCornerTool.confirm}
        onCancel={handleToolCancel}
        okDisabled={!edgeCornerTool.corner}
        minWidth={220}
        minHeight={40}
      >
        <EdgeCornerTool tool={edgeCornerTool} />
      </FloatingWindow>

      {/* Floating Circle Tool */}
      <FloatingWindow
        title="Circle"
        isOpen={activeTool === 'circle'}
        onClose={handleToolCancel}
        storageKey="circle-tool"
        showOkCancel={false}
        minWidth={220}
        minHeight={40}
      >
        <CircleTool tool={circleTool} />
      </FloatingWindow>

      {/* Floating Edge Tool */}
      <FloatingWindow
        title="Edge"
        isOpen={activeTool === 'edge'}
        onClose={handleToolCancel}
        storageKey="edge-tool"
        showOkCancel={false}
        minWidth={220}
        minHeight={40}
      >
        <EdgeTool tool={edgeTool} />
      </FloatingWindow>

      {/* Floating Rectangle Tool */}
      <FloatingWindow
        title="Rectangle"
        isOpen={activeTool === 'rectangle'}
        onClose={handleToolCancel}
        storageKey="rectangle-tool"
        showOkCancel={true}
        onOk={rectangleTool.confirm}
        onCancel={handleToolCancel}
        okDisabled={!rectangleTool.canConfirm}
        minWidth={220}
        minHeight={40}
      >
        <RectangleTool tool={rectangleTool} />
      </FloatingWindow>

      {/* Floating Vanishing Line Tool */}
      <FloatingWindow
        title="Vanishing Lines"
        isOpen={activeTool === 'vanishing'}
        onClose={handleToolCancel}
        storageKey="vanishing-line-tool"
        showOkCancel={false}
        minWidth={100}
        minHeight={40}
      >
        <VanishingLineTool
          isActive={activeTool === 'vanishing'}
          onCancel={handleToolCancel}
          selectedAxis={currentVanishingLineAxis}
          onAxisChange={onVanishingLineAxisChange || (() => {})}
          onShowGuide={openRightHandGuide}
        />
      </FloatingWindow>

      {/* Right-hand rule guide */}
      <FloatingWindow
        title="Right-Hand Coordinate Guide"
        isOpen={isRightHandGuideOpen}
        onClose={closeRightHandGuide}
        storageKey="right-hand-guide"
        showOkCancel={false}
        onCancel={closeRightHandGuide}
      >
        <div style={{ textAlign: 'center' }}>
          <img
            src="/right-hand.png"
            alt="Illustration of the right-hand coordinate system"
            style={{ maxWidth: '100%', borderRadius: '4px' }}
          />
          <p style={{ marginTop: '8px', fontSize: '12px', color: '#ccc' }}>
            Thumb = +X, Index = +Y, Middle = +Z.
          </p>
        </div>
      </FloatingWindow>
      <MarkerDetectionDialog
        project={getProject()}
        viewpoint={detectingMarkers}
        onClose={() => setDetectingMarkers(null)}
      />
    </div>
  )
})

export default CreationToolsManager
