import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { useEntityProject } from '../../hooks/useEntityProject'
import { useDomainOperations } from '../../hooks/useDomainOperations'
import { useEdgeCornerTool } from '../../hooks/useEdgeCornerTool'
import type { CornerEdges } from '../../entities/imagePoint'
import { useSelection, useSelectionKeyboard } from '../../hooks/useSelection'
import { useConstraints } from '../../hooks/useConstraints'
import { useMainLayoutState, type EntityPopupKey } from '../../hooks/useMainLayoutState'
import { useMainLayoutHandlers } from '../../hooks/useMainLayoutHandlers'
import { useForgetDeleted } from '../../hooks/useForgetDeleted'
import { useMainLayoutKeyboard } from '../../hooks/useMainLayoutKeyboard'
import { useLayoutState } from './hooks/useLayoutState'
import { useBottomPanelHandlers } from './hooks/useBottomPanelHandlers'
import { usePanelHandlers } from './hooks/usePanelHandlers'
import { ConstructionPreview, ImageCoords } from '../image-viewer/types'
import { Line as LineEntity, LineDirection } from '../../entities/line'
import { WorldPoint } from '../../entities/world-point'
import { VanishingLine } from '../../entities/vanishing-line'
import type { Circle } from '../../entities/circle'
import type { ISelectable } from '../../types/selectable'
import { Edge } from '../../entities/edge'
import { useCircleTool } from '../../hooks/useCircleTool'
import { useEdgeTool } from '../../hooks/useEdgeTool'
import { useRectangleTool } from '../../hooks/useRectangleTool'
import { ImagePoint } from '../../entities/imagePoint'
import { Constraint, getConstraintPoints } from '../../entities/constraints'
import { COMPONENT_OVERLAY_EVENT, isComponentOverlayEnabled, setComponentOverlayEnabled } from '../../utils/componentNameOverlay'
import { useConfirm } from '../ConfirmDialog'
import { getEntityKey } from '../../utils/entityKeys'
import { generateWorldPointColor, getNextWorldPointNumber } from '../../utils/colorGenerator'
import type { ImageViewerRef } from '../ImageViewer'
import type { WorldViewRef } from '../WorldView'
import { WorkspaceManager, WorkspaceStatus } from '../WorkspaceManager'
import { MainToolbar } from './MainToolbar'
import ImageWorkspace from './ImageWorkspace'
import WorldWorkspace from './WorldWorkspace'
import SplitWorkspace from './SplitWorkspace'
import { LeftPanel, LeftPanelRef } from './LeftPanel'
import { RightPanel } from './RightPanel'
import { BottomPanel } from './BottomPanel'
import { isInProject, type EntityListContext } from '../entities/entity-kinds'
import { StatusBar } from './StatusBar'
import { VisibilitySettings, LockSettings, DEFAULT_VIEW_SETTINGS } from '../../types/visibility'
import { ToolContext, SELECT_TOOL_CONTEXT, LINE_TOOL_CONTEXT, VANISHING_LINE_TOOL_CONTEXT, EDGE_CORNER_TOOL_CONTEXT, CIRCLE_TOOL_CONTEXT, EDGE_TOOL_CONTEXT, RECTANGLE_TOOL_CONTEXT, LOOP_TOOL_CONTEXT } from '../../types/tool-context'
import type { OpenDocument } from '../../docstore/browser/workspace.ts'
import { dirOf, joinPath } from '../../docstore/core/paths.ts'
import { workspace } from '../../services/storage/workspace'
import { createProject, projectFromContent } from '../../services/storage/project-storage'
import { useProjectDocument } from '../../hooks/useProjectDocument'
import { ConflictDialog, SaveStatus } from '../storage/StorageUi'
import { Serialization } from '../../entities/Serialization'
import type { Project } from '../../entities/project'
import { checkOptimizationReadiness } from '../../optimization/optimization-readiness'

import { CalibrationSheetDialog } from '../CalibrationSheetDialog'

import '../../styles/enhanced-workspace.css'
import '../../styles/tools.css'

import type { Viewpoint } from '../../entities/viewpoint'

/**
 * Compute intersection of two lines defined by points (a1,b1) and (a2,b2).
 * Returns null if lines are parallel.
 */
function lineIntersectionUV(
  a1u: number, a1v: number, b1u: number, b1v: number,
  a2u: number, a2v: number, b2u: number, b2v: number
): { u: number; v: number } | null {
  const d1u = b1u - a1u, d1v = b1v - a1v
  const d2u = b2u - a2u, d2v = b2v - a2v
  const cross = d1u * d2v - d1v * d2u
  if (Math.abs(cross) < 1e-10) return null
  const du = a2u - a1u, dv = a2v - a1v
  const t = (du * d2v - dv * d2u) / cross
  return { u: a1u + t * d1u, v: a1v + t * d1v }
}

interface LineEndpointsUV {
  au: number; av: number; bu: number; bv: number
}

function snapToCoincidentLine(
  wp: WorldPoint,
  u: number,
  v: number,
  viewpoint: Viewpoint
): { u: number; v: number } | null {
  // Collect valid line endpoints in image coordinates
  const lineEndpoints: LineEndpointsUV[] = []
  for (const lineRef of wp.coincidentWithLines) {
    const line = lineRef as LineEntity
    const ipsA = viewpoint.getImagePointsForWorldPoint(line.pointA)
    const ipsB = viewpoint.getImagePointsForWorldPoint(line.pointB)
    if (ipsA.length === 0 || ipsB.length === 0) continue
    lineEndpoints.push({
      au: ipsA[0].u, av: ipsA[0].v,
      bu: ipsB[0].u, bv: ipsB[0].v
    })
  }

  if (lineEndpoints.length === 0) return null

  // If exactly 2 lines, snap to their intersection
  if (lineEndpoints.length === 2) {
    const l1 = lineEndpoints[0], l2 = lineEndpoints[1]
    const intersection = lineIntersectionUV(
      l1.au, l1.av, l1.bu, l1.bv,
      l2.au, l2.av, l2.bu, l2.bv
    )
    if (intersection) return intersection
  }

  // If 3+ lines, find intersection closest to current position
  if (lineEndpoints.length >= 3) {
    let bestIntersection: { u: number; v: number } | null = null
    let bestDist = Infinity
    for (let i = 0; i < lineEndpoints.length; i++) {
      for (let j = i + 1; j < lineEndpoints.length; j++) {
        const l1 = lineEndpoints[i], l2 = lineEndpoints[j]
        const intersection = lineIntersectionUV(
          l1.au, l1.av, l1.bu, l1.bv,
          l2.au, l2.av, l2.bu, l2.bv
        )
        if (intersection) {
          const du = intersection.u - u, dv = intersection.v - v
          const dist = du * du + dv * dv
          if (dist < bestDist) {
            bestDist = dist
            bestIntersection = intersection
          }
        }
      }
    }
    if (bestIntersection) return bestIntersection
  }

  // Fall back to snapping to closest line (for single line or parallel lines)
  let best: { u: number; v: number } | null = null
  let bestDist = Infinity
  for (const { au, av, bu, bv } of lineEndpoints) {
    const abu = bu - au, abv = bv - av
    const apu = u - au, apv = v - av
    const t = (apu * abu + apv * abv) / (abu * abu + abv * abv)
    const su = au + t * abu, sv = av + t * abv
    const du = su - u, dv = sv - v
    const dist = du * du + dv * dv
    if (dist < bestDist) {
      bestDist = dist
      best = { u: su, v: sv }
    }
  }

  return best
}

interface MainLayoutProps {
  /** The docstore document the open project autosaves to. */
  document: OpenDocument
  /** Another document took over, as after Save As or taking the server's version. */
  onDocumentChange: (doc: OpenDocument, project: Project) => void
  onReturnToBrowser?: () => void
}

export const MainLayout: React.FC<MainLayoutProps> = observer(({ document: doc, onDocumentChange, onReturnToBrowser }) => {
  const {
    project,
    setProject,
    currentViewpoint,
    setCurrentViewpoint,
    isLoading,
    error
  } = useEntityProject()

  const operations = useDomainOperations(project, setProject)
  const {
    createWorldPoint,
    deleteWorldPoint,
    createCircle,
    createEdge,
    addOtherEnd,
    createLine,
    updateLine,
    deleteLine,
    addImage,
    renameImage,
    deleteImage,
    getImagePointCount,
    addImagePointToWorldPoint,
    moveImagePoint,
    getSelectedPointsInImage,
    copyPointsFromImageToImage,
    addConstraint,
    deleteConstraint,
    clearProject,
    removeDuplicateImagePoints
  } = operations

  // Constraint update function - constraints are MobX observables, so we just mutate them
  const updateConstraint = useCallback((constraint: Constraint, updates: { name?: string; parameters?: Record<string, unknown> }) => {
    if (updates.name !== undefined) {
      constraint.name = updates.name
    }
    if (updates.parameters !== undefined) {
      // Constraints don't have a generic parameters field - this is a legacy interface
      // In practice, we update specific constraint properties directly
    }
  }, [])

  const { confirm, dialog, isOpen: isConfirmDialogOpen } = useConfirm()
  const { state: saveState, error: saveError, flush, markSaved } = useProjectDocument(doc, project)

  const handleSaveAsProject = useCallback(async (newName: string) => {
    if (!project) return
    await flush()
    const copy = Serialization.deserialize(Serialization.serialize(project))
    copy.name = newName
    const created = await createProject(workspace, dirOf(doc.path), copy)
    onDocumentChange(created.doc, copy)
  }, [project, doc, flush, onDocumentChange])

  const handleRenameProject = useCallback(async (newName: string) => {
    if (!project) return
    await flush()
    const moved = await workspace.move(doc.path, joinPath(dirOf(doc.path), newName))
    if (moved.ok) project.name = newName
    else await confirm(moved.reason === 'taken'
      ? `A project named "${newName}" already exists here.`
      : 'Renaming needs a connection to the server.', { confirmLabel: 'OK', showMessage: true })
  }, [project, doc, flush, confirm])

  const handleTakeTheirs = useCallback((text: string) => {
    const theirs = projectFromContent(text, doc.path)
    setProject(theirs)
    markSaved()
  }, [doc, setProject, markSaved])


  const handleOpenWorldPointEdit = useCallback(() => {
    project?.propagateInferences()
  }, [project])

  const {
    activeTool,
    setActiveTool,
    placementMode,
    startPlacementMode,
    cancelPlacementMode,
    hoveredEntity,
    setHoveredEntity,
    leftSidebarWidth,
    setLeftSidebarWidth,
    imageHeights,
    handleImageHeightChange,
    imageSortOrder,
    handleImageReorder,
    editingLine,
    setEditingLine,
    editingCoplanarConstraint,
    setEditingCoplanarConstraint,
    entityPopups,
    setEntityPopup,
    optimizeTrigger,
    triggerOptimization,
    worldPointEditWindow,
    openWorldPointEdit,
    closeWorldPointEdit
  } = useMainLayoutState({
    project,
    onOpenWorldPointEdit: handleOpenWorldPointEdit
  })

  const [constructionPreview, setConstructionPreview] = useState<ConstructionPreview | null>(null)
  const [showCalibrationSheets, setShowCalibrationSheets] = useState(false)
  const [currentVanishingLineAxis, setCurrentVanishingLineAxis] = useState<'x' | 'y' | 'z'>('x')
  const [orientationPaintDirection, setOrientationPaintDirection] = useState<LineDirection>('free')
  const [mousePosition, setMousePosition] = useState<{ u: number; v: number } | null>(null)

  const handleVisibilityChange = useCallback((key: keyof VisibilitySettings, value: boolean) => {
    if (project) {
      project.viewSettings.visibility[key] = value
    }
  }, [project])

  const handleLockingChange = useCallback((key: keyof LockSettings, value: boolean) => {
    if (project) {
      project.viewSettings.locking[key] = value
    }
  }, [project])

  const openEntityPopup = useCallback((popup: EntityPopupKey) => setEntityPopup(popup, true), [setEntityPopup])

  const toolContext = useMemo((): ToolContext => {
    if (activeTool === 'vanishing') return VANISHING_LINE_TOOL_CONTEXT
    if (activeTool === 'edgeCorner') return EDGE_CORNER_TOOL_CONTEXT
    if (activeTool === 'circle') return CIRCLE_TOOL_CONTEXT
    if (activeTool === 'edge') return EDGE_TOOL_CONTEXT
    if (activeTool === 'rectangle') return RECTANGLE_TOOL_CONTEXT
    if (activeTool === 'loop') return LOOP_TOOL_CONTEXT
    if (activeTool === 'point') return LINE_TOOL_CONTEXT
    return SELECT_TOOL_CONTEXT
  }, [activeTool])

  useEffect(() => {
    if (activeTool === 'vanishing') {
      setEntityPopup('vanishingLine', true)
    }
  }, [activeTool, setEntityPopup])

  useEffect(() => {
    if (project) {
      (window as unknown as { removeDuplicateImagePoints?: typeof removeDuplicateImagePoints }).removeDuplicateImagePoints = removeDuplicateImagePoints
    }
    return () => {
      delete (window as unknown as { removeDuplicateImagePoints?: typeof removeDuplicateImagePoints }).removeDuplicateImagePoints
    }
  }, [project, removeDuplicateImagePoints])

  const currentImage = currentViewpoint
  const worldPointsMap = project?.worldPoints || new Set<WorldPoint>()

  const linesMap = new Map<string, LineEntity>()
  if (project?.lines) {
    for (const line of project.lines) {
      linesMap.set(getEntityKey(line), line)
    }
  }

  const viewpointsMap = new Map<string, import('../../entities/viewpoint').Viewpoint>()
  if (project?.viewpoints) {
    for (const vp of project.viewpoints) {
      viewpointsMap.set(getEntityKey(vp), vp)
    }
  }

  const constraints = Array.from(project?.constraints || [])
  const worldPointsArray = Array.from(worldPointsMap.values())
  const viewpointsArray = Array.from(viewpointsMap.values())

  const {
    selection,
    handleEntityClick,
    addToSelection,
    clearSelection,
    selectAllByType,
    keepSelected,
    getSelectedByType
  } = useSelection()

  useForgetDeleted(project, selection, hoveredEntity, keepSelected, setHoveredEntity)

  const {
    getAvailableConstraints,
    getAllConstraints,
    startConstraintCreation,
    activeConstraintType,
    constraintParameters,
    updateParameter,
    applyConstraint,
    cancelConstraintCreation,
    isConstraintComplete
  } = useConstraints(
    constraints,
    addConstraint,
    updateConstraint,
    deleteConstraint,
  )

  const [showComponentNames, setShowComponentNames] = useState(() => isComponentOverlayEnabled())

  useEffect(() => {
    if (typeof window === 'undefined') return

    const listener = (event: Event) => {
      const customEvent = event as CustomEvent<{ enabled: boolean }>
      if (typeof customEvent.detail?.enabled === 'boolean') {
        setShowComponentNames(customEvent.detail.enabled)
      }
    }

    window.addEventListener(COMPONENT_OVERLAY_EVENT, listener)
    return () => window.removeEventListener(COMPONENT_OVERLAY_EVENT, listener)
  }, [])

  const handleComponentOverlayToggle = useCallback(() => {
    const nextValue = !showComponentNames
    setShowComponentNames(nextValue)
    setComponentOverlayEnabled(nextValue)
  }, [showComponentNames])

  const imageViewerRef = useRef<ImageViewerRef>(null)
  const worldViewRef = useRef<WorldViewRef>(null)
  const leftPanelRef = useRef<LeftPanelRef>(null)

  // Panel handlers for LeftPanel and RightPanel
  const panelHandlers = usePanelHandlers({
    project,
    currentViewpoint,
    deleteImage,
    setCurrentViewpoint,
    copyPointsFromImageToImage,
    createLine,
    worldViewRef,
    setConstructionPreview
  })

  const { workspaceState, updateWorkspaceState } = useLayoutState(currentViewpoint)

  const selectedLineEntities = getSelectedByType<LineEntity>('line')
  const selectedPointEntities = getSelectedByType<WorldPoint>('point')
  const selectedCircles = getSelectedByType<Circle>('circle')
  const selectedEdges = getSelectedByType<Edge>('edge')
  const selectedEdge = selectedEdges.length === 1 ? selectedEdges[0] : null
  const hoveredWorldPoint = hoveredEntity instanceof WorldPoint ? hoveredEntity : null
  // Constraints and image points have no outline of their own: the image shows them on their points
  const constraintHighlightedPoints = useMemo(() => {
    const points = new Set<WorldPoint>()
    for (const entity of hoveredEntity ? [...selection.items, hoveredEntity] : selection.items) {
      if (entity instanceof Constraint) getConstraintPoints(entity).forEach(point => points.add(point))
      else if (entity instanceof ImagePoint && entity.viewpoint === currentImage) points.add(entity.worldPoint as WorldPoint)
    }
    return Array.from(points)
  }, [selection, hoveredEntity, currentImage])

  const handleEditLineOpen = useCallback((line: LineEntity) => {
    setEditingLine(line)
    setActiveTool('line')
  }, [setEditingLine, setActiveTool])

  const handleEditLineClose = useCallback(() => {
    setEditingLine(null)
    setActiveTool('select')
  }, [setEditingLine, setActiveTool])

  const handleEditLineSave = useCallback((lineEntity: LineEntity, updatedLine: { name?: string; color?: string }) => {
    updateLine(lineEntity, updatedLine)
    // Don't deactivate tool when using orientation paint (multi-use tool)
    if (activeTool !== 'orientationPaint') {
      setEditingLine(null)
      setActiveTool('select')
    }
  }, [updateLine, setEditingLine, setActiveTool, activeTool])

  const handleEditLineDelete = useCallback((line: LineEntity) => {
    deleteLine(line)
    setEditingLine(null)
    setActiveTool('select')
  }, [deleteLine, setEditingLine, setActiveTool])

  // Bottom panel handlers
  const bottomPanelHandlers = useBottomPanelHandlers({
    deleteWorldPoint,
    handleEntityClick,
    setEditingCoplanarConstraint,
    setActiveTool,
    setCurrentViewpoint,
    closeWorldPointEdit,
    worldViewRef,
  })

  // Handle optimization button click - show existing solve or start new one
  const handleTriggerOptimization = useCallback(() => {
    // Check if any world point has optimized coordinates (existing solve)
    const hasExistingOptimization = project && Array.from(project.worldPoints).some(
      wp => wp.optimizedXyz !== undefined
    )

    // Check if we can run a new optimization
    const readiness = project ? checkOptimizationReadiness(project) : null
    const canOptimize = readiness?.canOptimize ?? false

    if (hasExistingOptimization || !canOptimize) {
      // Show existing solve, or show panel with status details if can't optimize
      setEntityPopup('optimization', true)
    } else {
      // No existing solve and can optimize - trigger new optimization
      triggerOptimization()
    }
  }, [project, triggerOptimization, setEntityPopup])

  const { handleEnhancedPointClick, handleEnhancedLineClick, handleImageEntityClick, handleEmptySpaceClick } = useMainLayoutHandlers({
    activeTool,
    setActiveTool,
    selectedPointEntities,
    addToSelection,
    handleEntityClick,
    clearSelection,
    editingLine,
    setEditingLine
  })

  const createWorldPointAt = useCallback((viewpoint: Viewpoint, u: number, v: number, cornerEdges?: CornerEdges) => {
    const wpNumber = getNextWorldPointNumber(worldPointsArray)
    const color = generateWorldPointColor(wpNumber - 1)
    const worldPoint = WorldPoint.create(`WP${wpNumber}`, { color, lockedXyz: [null, null, null] })
    addImagePointToWorldPoint(worldPoint, viewpoint, u, v, cornerEdges)
    return worldPoint
  }, [worldPointsArray, addImagePointToWorldPoint])

  const handleImageClick = useCallback((u: number, v: number) => {
    if (!project) return

    if (placementMode.active && placementMode.worldPoint && currentImage) {
      addImagePointToWorldPoint(placementMode.worldPoint, currentImage, u, v)
      cancelPlacementMode()
    } else if (activeTool === 'point' && currentImage) {
      createWorldPointAt(currentImage, u, v)
      setActiveTool('select')
    } else if (activeTool === 'loop' && currentImage) {
      addToSelection(createWorldPointAt(currentImage, u, v))
    }
  }, [placementMode, currentImage, activeTool, project, createWorldPointAt, addImagePointToWorldPoint, cancelPlacementMode, setActiveTool, addToSelection])

  const handleMovePoint = useCallback((worldPoint: WorldPoint, u: number, v: number, cornerEdges?: CornerEdges) => {
    if (currentImage) {
      // Snap coincident points onto their line in image space; a corner measured from its edges stays put
      let snappedU = u, snappedV = v
      if (!cornerEdges && worldPoint.coincidentWithLines.size > 0) {
        const snapped = snapToCoincidentLine(worldPoint, u, v, currentImage)
        if (snapped) { snappedU = snapped.u; snappedV = snapped.v }
      }

      const imagePoint = currentImage.getImagePointsForWorldPoint(worldPoint)[0]
      if (imagePoint) {
        moveImagePoint(imagePoint, snappedU, snappedV, cornerEdges)
      } else {
        addImagePointToWorldPoint(worldPoint, currentImage, snappedU, snappedV, cornerEdges)
      }

      // Cascade: if this point is an endpoint of any line, reproject coincident points
      for (const line of worldPoint.connectedLines) {
        const lineEntity = line as LineEntity
        if (lineEntity.coincidentPoints.size === 0) continue
        const ipsA = currentImage.getImagePointsForWorldPoint(lineEntity.pointA)
        const ipsB = currentImage.getImagePointsForWorldPoint(lineEntity.pointB)
        if (ipsA.length === 0 || ipsB.length === 0) continue
        const au = ipsA[0].u, av = ipsA[0].v
        const bu = ipsB[0].u, bv = ipsB[0].v
        const abu = bu - au, abv = bv - av
        const denom = abu * abu + abv * abv
        if (denom < 1e-10) continue
        for (const cp of lineEntity.coincidentPoints) {
          const cpIps = currentImage.getImagePointsForWorldPoint(cp)
          if (cpIps.length === 0) continue
          const cpu = cpIps[0].u, cpv = cpIps[0].v
          const t = ((cpu - au) * abu + (cpv - av) * abv) / denom
          cpIps[0].setPosition(au + t * abu, av + t * abv)
        }
      }
    }
  }, [currentImage, moveImagePoint, addImagePointToWorldPoint])

  const handlePlaceCorner = useCallback((target: WorldPoint | null, { u, v }: ImageCoords, edges: CornerEdges) => {
    if (!currentImage) return
    if (target) handleMovePoint(target, u, v, edges)
    else createWorldPointAt(currentImage, u, v, edges)
    setActiveTool('select')
  }, [currentImage, handleMovePoint, createWorldPointAt, setActiveTool])

  const edgeCornerTool = useEdgeCornerTool({
    isActive: activeTool === 'edgeCorner',
    viewpoint: currentImage,
    target: selectedPointEntities.length === 1 ? selectedPointEntities[0]
      : selectedEdge?.imagePoint ? selectedEdge.imagePoint.worldPoint as WorldPoint : null,
    onPlaceCorner: handlePlaceCorner
  })

  const circleTool = useCircleTool({
    project,
    viewpoint: currentImage,
    circle: selectedCircles.length === 1 ? selectedCircles[0] : null,
    center: selectedPointEntities.length === 1 ? selectedPointEntities[0] : null,
    onSelect: (entity) => entity ? handleEntityClick(entity, false, false) : clearSelection(),
    createCircle,
    addOtherEnd
  })

  const edgeTool = useEdgeTool({
    isActive: activeTool === 'edge',
    project,
    viewpoint: currentImage,
    line: selectedLineEntities.length === 1 ? selectedLineEntities[0] : selectedEdge?.line ?? null,
    points: selectedPointEntities,
    onSelect: (line) => line ? handleEntityClick(line, false, false) : clearSelection(),
    createEdge
  })

  const rectangleTool = useRectangleTool({
    isActive: activeTool === 'rectangle',
    project,
    viewpoint: currentImage,
    onCreated: () => setActiveTool('select')
  })

  const curveClickTool = activeTool === 'circle' ? circleTool.clickHandlers
    : activeTool === 'edge' ? edgeTool.clickHandlers
    : activeTool === 'rectangle' ? rectangleTool.clickHandlers
    : undefined

  const shownPreview = activeTool === 'edgeCorner' ? edgeCornerTool.preview
    : activeTool === 'rectangle' ? rectangleTool.preview
    : constructionPreview

  const handlePlaceWorldPoint = useCallback((worldPoint: WorldPoint, viewpoint: import('../../entities/viewpoint').Viewpoint, u: number, v: number) => {
    addImagePointToWorldPoint(worldPoint, viewpoint, u, v)
  }, [addImagePointToWorldPoint])

  // Wrapper for ImageWorkspace that uses currentImage
  const handlePlaceWorldPointOnCurrentImage = useCallback((worldPoint: WorldPoint, u: number, v: number) => {
    if (currentImage) {
      addImagePointToWorldPoint(worldPoint, currentImage, u, v)
    }
  }, [currentImage, addImagePointToWorldPoint])

  const handleCreateVanishingLine = useCallback((p1: { u: number; v: number }, p2: { u: number; v: number }) => {
    if (currentViewpoint) {
      VanishingLine.create(currentViewpoint, currentVanishingLineAxis, p1, p2)
      setActiveTool('select')
    }
  }, [currentViewpoint, currentVanishingLineAxis, setActiveTool])

  const handleRequestAddImage = useCallback(() => {
    leftPanelRef.current?.triggerAddImage()
  }, [])

  const handleMousePositionChange = useCallback((position: { u: number; v: number } | null) => {
    setMousePosition(position)
  }, [])

  const imageInfo = {
    currentImage: currentImage?.name,
    totalImages: project?.viewpoints.size || 0,
    pointsInCurrentImage: currentImage ? getImagePointCount(currentImage) : 0
  }

  const worldInfo = {
    totalPoints: project?.worldPoints.size || 0,
    totalConstraints: project?.constraints.size || 0,
    optimizationStatus: 'idle'
  }

  useSelectionKeyboard(clearSelection)

  useMainLayoutKeyboard({
    isConfirmDialogOpen,
    placementMode,
    cancelPlacementMode,
    activeTool,
    setActiveTool,
    selectedPointEntities,
    selectedLineEntities,
    selection,
    project,
    operations,
    confirm,
    clearSelection,
    setEditingLine,
    setEditingCoplanarConstraint,
    currentVanishingLineAxis,
    setCurrentVanishingLineAxis,
    currentViewpoint: currentViewpoint || null
  })

  const renderImageWorkspace = useCallback(() => (
    <ImageWorkspace
      image={currentImage || null}
      imageViewerRef={imageViewerRef}
      worldPoints={worldPointsMap}
      lineEntities={linesMap}
      selectedPoints={selectedPointEntities}
      selectedLines={selectedLineEntities}
      constraintHighlightedPoints={constraintHighlightedPoints}
      hoveredEntity={hoveredEntity}
      placementMode={placementMode}
      activeConstraintType={activeConstraintType}
      constructionPreview={shownPreview}
      isPointCreationActive={activeTool === 'point'}
      isLoopTraceActive={activeTool === 'loop'}
      isVanishingLineActive={activeTool === 'vanishing'}
      onEdgeStroke={activeTool === 'edgeCorner' ? edgeCornerTool.addStroke : undefined}
      curveClickTool={curveClickTool}
      currentVanishingLineAxis={currentVanishingLineAxis}
      onCreateVanishingLine={handleCreateVanishingLine}
      onPointClick={handleEnhancedPointClick}
      onLineClick={handleEnhancedLineClick}
      onEntityClick={handleImageEntityClick}
      onEntityHover={setHoveredEntity}
      selection={selection}
      project={project}
      onCreatePoint={handleImageClick}
      onMovePoint={handleMovePoint}
      onPlaceWorldPoint={handlePlaceWorldPointOnCurrentImage}
      onPointRightClick={openWorldPointEdit}
      visibility={project?.viewSettings.visibility || DEFAULT_VIEW_SETTINGS.visibility}
      locking={project?.viewSettings.locking || DEFAULT_VIEW_SETTINGS.locking}
      toolContext={toolContext}
      onLineRightClick={handleEditLineOpen}
      onEdgeRightClick={bottomPanelHandlers.handleEditEdge}
      onEmptySpaceClick={handleEmptySpaceClick}
      onRequestAddImage={handleRequestAddImage}
      onMousePositionChange={handleMousePositionChange}
      onEscapePressed={() => {
        setActiveTool('select')
        setConstructionPreview(null)
      }}
    />
  ), [
    activeConstraintType,
    shownPreview,
    edgeCornerTool.addStroke,
    curveClickTool,
    currentImage,
    activeTool,
    handleEnhancedLineClick,
    handleEnhancedPointClick,
    handleImageClick,
    handleMovePoint,
    handlePlaceWorldPointOnCurrentImage,
    openWorldPointEdit,
    handleEditLineOpen,
    handleEmptySpaceClick,
    placementMode,
    selectedLineEntities,
    selectedPointEntities,
    constraintHighlightedPoints,
    setHoveredEntity,
    hoveredEntity,
    linesMap,
    handleRequestAddImage,
    handleEntityClick,
    selection,
    handleCreateVanishingLine,
    currentVanishingLineAxis,
    project,
    worldPointsArray,
    toolContext,
    handleMousePositionChange,
    setActiveTool
  ])

  const renderWorldWorkspace = useCallback(() => {
    if (!project) {
      return null
    }

    return (
      <WorldWorkspace
        project={project}
        worldViewRef={worldViewRef}
        selectedEntities={selection.items}
        onPointClick={handleEnhancedPointClick}
        onLineClick={handleEnhancedLineClick}
        onPointRightClick={openWorldPointEdit}
        onLineRightClick={handleEditLineOpen}
      />
    )
  }, [
    handleEnhancedLineClick,
    handleEnhancedPointClick,
    project,
    selection
  ])

  const handleSplitRatioChange = useCallback((ratio: number) => {
    updateWorkspaceState({
      splitWorkspace: { ...workspaceState.splitWorkspace, splitRatio: ratio }
    })
  }, [updateWorkspaceState, workspaceState.splitWorkspace])

  const renderSplitWorkspace = useCallback(() => (
    <SplitWorkspace
      splitState={workspaceState.splitWorkspace}
      onSplitRatioChange={handleSplitRatioChange}
      imageContent={renderImageWorkspace()}
      worldContent={renderWorldWorkspace()}
    />
  ), [handleSplitRatioChange, workspaceState.splitWorkspace, renderImageWorkspace, renderWorldWorkspace])

  if (!project) {
    return (
      <div className="app-layout">
        <div className="loading-state">
          <h3>Loading project...</h3>
        </div>
      </div>
    )
  }

  // An edge is a mark in one image, so selecting it in the list shows that image
  const handleListSelect = (entity: ISelectable, ctrlKey: boolean, shiftKey: boolean) => {
    if (entity instanceof Edge) setCurrentViewpoint(entity.viewpoint)
    handleEntityClick(entity, ctrlKey, shiftKey)
  }

  const listContext: EntityListContext = {
    project,
    currentViewpoint,
    operations,
    editWorldPoint: openWorldPointEdit,
    editLine: handleEditLineOpen,
    editEdge: bottomPanelHandlers.handleEditEdge,
    editCircle: bottomPanelHandlers.handleEditCircle,
    editCoplanarConstraint: bottomPanelHandlers.handleEditCoplanarConstraint,
    markEdge: bottomPanelHandlers.handleMarkEdge,
    startPlacement: startPlacementMode,
    addImagePoint: handlePlaceWorldPoint
  }

  return (
    <>
      {dialog}
      <ConflictDialog handle={doc} onTakeTheirs={handleTakeTheirs} />
      <WorkspaceManager
        workspaceState={workspaceState}
        onWorkspaceStateChange={(updates) => updateWorkspaceState(updates)}
      >
        {(currentWorkspace, workspaceActions) => (
          <div className="app-layout enhanced-layout">
            <MainToolbar
              currentWorkspace={currentWorkspace}
              onWorkspaceChange={workspaceActions.setWorkspace}
              imageHasContent={imageInfo.totalImages > 0}
              worldHasContent={worldInfo.totalPoints > 0}
              project={project}
              onClearProject={clearProject}
              confirm={confirm}
              onReturnToBrowser={onReturnToBrowser}
              onSaveProject={flush}
              onSaveAsProject={handleSaveAsProject}
              onRenameProject={handleRenameProject}
              onEntityPopupOpen={openEntityPopup}
              onOpenOptimization={handleTriggerOptimization}
              saveStatus={<SaveStatus state={saveState} error={saveError} />}
              onOpenCalibrationSheets={() => setShowCalibrationSheets(true)}
            />

            <div className="content-area">
              <LeftPanel
                ref={leftPanelRef}
                width={leftSidebarWidth}
                onWidthChange={setLeftSidebarWidth}
                project={project}
                images={viewpointsArray}
                currentViewpoint={currentViewpoint}
                worldPoints={worldPointsArray}
                selectedWorldPoints={selectedPointEntities}
                hoveredWorldPoint={hoveredWorldPoint}
                isCreatingConstraint={!!activeConstraintType}
                onImageSelect={(viewpoint) => setCurrentViewpoint(viewpoint)}
                onImageAdd={addImage}
                onImageRename={renameImage}
                onImageDelete={panelHandlers.handleImageDelete}
                getImagePointCount={getImagePointCount}
                getSelectedPointsInImage={(viewpoint) => getSelectedPointsInImage(viewpoint).length}
                imageHeights={imageHeights}
                onImageHeightChange={handleImageHeightChange}
                imageSortOrder={imageSortOrder}
                onImageReorder={handleImageReorder}
                onWorldPointHover={setHoveredEntity}
                onWorldPointClick={handleEnhancedPointClick}
                onWorldPointRightClick={openWorldPointEdit}
                onViewFromCamera={(viewpoint) => panelHandlers.handleViewFromCamera(viewpoint, workspaceActions)}
                onCopyPointsToCurrentImage={panelHandlers.handleCopyPointsToCurrentImage}
                onShowInImageView={(viewpoint) => panelHandlers.handleShowInImageView(viewpoint, workspaceActions)}
              />

              <div className="viewer-area">
                {currentWorkspace === 'image' && renderImageWorkspace()}
                {currentWorkspace === 'world' && renderWorldWorkspace()}
                {currentWorkspace === 'split' && renderSplitWorkspace()}
              </div>

              <RightPanel
                selectedEntities={selection.items}
                activeTool={activeTool}
                onToolChange={setActiveTool}
                allWorldPoints={worldPointsArray}
                existingLines={linesMap}
                onCreatePoint={(imageId: string, u: number, v: number) => handleImageClick(u, v)}
                onCreateLine={panelHandlers.handleCreateLineFromPanel}
                onCreateConstraint={addConstraint}
                onConstructionPreviewChange={setConstructionPreview}
                onClearSelection={clearSelection}
                onSelectWorldPoint={(wp: WorldPoint) => handleEntityClick(wp, false, false)}
                currentViewpoint={currentViewpoint || undefined}
                editingLine={editingLine}
                onUpdateLine={handleEditLineSave}
                onDeleteLine={handleEditLineDelete}
                onClearEditingLine={() => setEditingLine(null)}
                projectConstraints={constraints}
                editingCoplanarConstraint={editingCoplanarConstraint}
                onUpdateCoplanarConstraint={(constraint, updates) => {
                  constraint.name = updates.name
                  constraint.points = updates.points
                }}
                onDeleteCoplanarConstraint={(constraint) => {
                  deleteConstraint(constraint)
                }}
                onClearEditingCoplanarConstraint={() => setEditingCoplanarConstraint(null)}
                edgeCornerTool={edgeCornerTool}
                circleTool={circleTool}
                edgeTool={edgeTool}
                rectangleTool={rectangleTool}
                currentVanishingLineAxis={currentVanishingLineAxis}
                onVanishingLineAxisChange={setCurrentVanishingLineAxis}
                orientationPaintDirection={orientationPaintDirection}
                onOrientationPaintDirectionChange={setOrientationPaintDirection}
                activeConstraintType={activeConstraintType}
                selectedPoints={selectedPointEntities}
                selectedLines={selectedLineEntities}
                constraintParameters={constraintParameters}
                isConstraintComplete={isConstraintComplete()}
                onParameterChange={updateParameter}
                onApplyConstraint={applyConstraint}
                onCancelConstraintCreation={cancelConstraintCreation}
              />
            </div>

            <StatusBar
              currentWorkspace={currentWorkspace}
              imageInfo={imageInfo}
              worldInfo={worldInfo}
              project={project}
              selection={selection}
              mousePosition={mousePosition}
              showComponentNames={showComponentNames}
              onEntityPopupOpen={openEntityPopup}
              onComponentOverlayToggle={handleComponentOverlayToggle}
              onVisibilityChange={handleVisibilityChange}
              onLockingChange={handleLockingChange}
            />
          </div>
        )}
      </WorkspaceManager>

      <BottomPanel
        entityPopups={entityPopups}
        onClosePopup={(popup) => setEntityPopup(popup, false)}
        listContext={listContext}
        selection={selection}
        onSelect={handleListSelect}
        hoveredEntity={hoveredEntity}
        onHover={setHoveredEntity}
        optimizeTrigger={optimizeTrigger}
        onOptimizationComplete={bottomPanelHandlers.handleOptimizationComplete}
        worldPointEditWindow={worldPointEditWindow}
        onCloseWorldPointEdit={closeWorldPointEdit}
        onDeleteWorldPoint={bottomPanelHandlers.handleDeleteWorldPoint}
        viewpoints={viewpointsMap}
      />

      <CalibrationSheetDialog
        isVisible={showCalibrationSheets}
        onClose={() => setShowCalibrationSheets(false)}
      />
    </>
  )
})

export default MainLayout
