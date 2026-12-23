import { Project } from '../entities/project'
import { WorldPoint } from '../entities/world-point'
import type { ArucoMarker } from '../entities/aruco-marker'
import { Circle } from '../entities/circle'
import type { Edge } from '../entities/edge'
import { Line, LineDirection } from '../entities/line'
import type { Rectangle } from '../entities/rectangle'
import { Viewpoint } from '../entities/viewpoint'
import { ImagePoint, type CornerEdges } from '../entities/imagePoint'
import { markPoint } from '../calibration/apply-marker'
import { Constraint } from '../entities/constraints'
import { isCoplanarPointsConstraint } from '../entities/constraints/type-guards'
import { VanishingLine } from '../entities/vanishing-line'
import { generateWorldPointColor } from '../utils/colorGenerator'
import { isProbablyCropped } from '../utils/cropDetection'
import { ImageUtils } from '../utils/imageUtils'
import type { EdgeEnds } from './useEdgeTool'
import { storeImage } from '../services/storage/images'
import { tryTriangulateWorldPoint } from '../optimization/incremental-triangulation'

export interface WorldPointOptions {
  lockedXyz?: [number | null, number | null, number | null]
  color?: string
}

export interface LineOptions {
  name?: string
  color?: string
  isConstruction?: boolean
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  thickness?: number
  direction?: LineDirection
  targetLength?: number
  tolerance?: number
}

export interface LineUpdates {
  name?: string
  color?: string
  isConstruction?: boolean
  direction?: LineDirection
  targetLength?: number
  tolerance?: number
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  thickness?: number
  pointA?: WorldPoint
  pointB?: WorldPoint
  coincidentPoints?: WorldPoint[]
}


export interface DomainOperations {
  // World Points
  createWorldPoint: (name: string, xyz: [number, number, number], options?: WorldPointOptions) => WorldPoint
  renameWorldPoint: (worldPoint: WorldPoint, name: string) => void
  deleteWorldPoint: (worldPoint: WorldPoint) => void

  // ArUco markers
  deleteArucoMarker: (marker: ArucoMarker) => void
  /** Without a center the circle gets a point of its own. */
  createCircle: (center: WorldPoint | null) => Circle
  /** The line between the two ends, an existing one if there is; an end that is null becomes a hidden point. */
  createEdge: (ends: EdgeEnds) => Line
  /** The circle at the other end of a cylinder: same size, centered on the other end of the axis line. */
  addOtherEnd: (circle: Circle) => Circle
  /** Deletes the center too when nothing else uses it. */
  deleteCircle: (circle: Circle) => void

  // Rectangles
  /** Deletes the rectangle's constraints, and its sides and corners unless something else uses them. */
  deleteRectangle: (rectangle: Rectangle) => void

  // Lines
  createLine: (pointA: WorldPoint, pointB: WorldPoint, options?: LineOptions) => Line
  updateLine: (line: Line, updates: LineUpdates) => void
  /** Deletes the ends of a line marked by clicks too, when nothing else uses them. */
  deleteLine: (line: Line) => void
  deleteEdge: (edge: Edge) => void

  // Vanishing Lines
  deleteVanishingLine: (vanishingLine: VanishingLine) => void

  // Viewpoints (Images)
  addImage: (file: File) => Promise<Viewpoint | undefined>
  renameImage: (viewpoint: Viewpoint, name: string) => void
  deleteImage: (viewpoint: Viewpoint) => void
  getImagePointCount: (viewpoint: Viewpoint) => number

  // Image Points
  addImagePointToWorldPoint: (worldPoint: WorldPoint, viewpoint: Viewpoint, u: number, v: number, cornerEdges?: CornerEdges) => void
  moveImagePoint: (imagePoint: ImagePoint, u: number, v: number, cornerEdges?: CornerEdges) => void
  deleteImagePointFromViewpoint: (worldPoint: WorldPoint, viewpoint: Viewpoint) => boolean
  getSelectedPointsInImage: (viewpoint: Viewpoint) => WorldPoint[]
  copyPointsFromImageToImage: (fromViewpoint: Viewpoint, toViewpoint: Viewpoint) => void

  // Constraints
  addConstraint: (constraint: Constraint) => void
  deleteConstraint: (constraint: Constraint) => void

  // Project
  clearProject: () => void
  removeDuplicateImagePoints: () => number  // Returns number of duplicates removed
}

export function useDomainOperations(
  project: Project | null,
  setProject: (project: Project) => void
): DomainOperations {

  const maybeDeleteOrphanWorldPoint = (worldPoint: WorldPoint) => {
    if (!project) return
    if (worldPoint.imagePoints.size > 0) return
    if (!project.worldPoints.has(worldPoint)) return

    deleteWorldPoint(worldPoint)
  }

  const createWorldPoint = (name: string, xyz: [number, number, number], options?: WorldPointOptions): WorldPoint => {
    if (!project) throw new Error('No project')

    const point = WorldPoint.create(name, {
      lockedXyz: xyz,
      optimizedXyz: xyz,
      ...options
    })

    project.addWorldPoint(point)
    return point
  }

  const renameWorldPoint = (worldPoint: WorldPoint, name: string) => {
    if (!project) return
    worldPoint.name = name
  }

  /** Deletes the marker with its corner points; the project drops a marker that loses a corner. */
  const deleteArucoMarker = (marker: ArucoMarker) => {
    marker.corners.forEach(corner => deleteWorldPoint(corner))
  }

  /** A point that gets its place from the solve; no image has to show it. */
  const createHiddenPoint = (name: string): WorldPoint => {
    if (!project) throw new Error('No project')
    const point = WorldPoint.create(name, {
      color: generateWorldPointColor(project.worldPoints.size),
      lockedXyz: [null, null, null]
    })
    project.addWorldPoint(point)
    return point
  }

  const isPartOfSomething = (point: WorldPoint, besides: Line | null = null): boolean =>
    Array.from(point.connectedLines).some(line => line !== besides) ||
    point.coincidentWithLines.size > 0 || point.referencingConstraints.size > 0 ||
    Array.from(project?.circles ?? []).some(circle => circle.center === point) ||
    Array.from(project?.arucoMarkers ?? []).some(marker => marker.corners.includes(point))

  const isUsedBesides = (point: WorldPoint, line: Line | null): boolean =>
    point.imagePoints.size > 0 || point.lockedXyz.some(coordinate => coordinate !== null) || isPartOfSomething(point, line)

  const deleteHiddenPointIfUnused = (point: WorldPoint) => {
    if (project?.worldPoints.has(point) && !isUsedBesides(point, null)) deleteWorldPoint(point)
  }

  const createCenter = (circleName: string): WorldPoint => createHiddenPoint(`${circleName} center`)

  const nextName = (prefix: string, taken: Iterable<{ name: string }>): string => {
    const names = new Set(Array.from(taken, ({ name }) => name))
    let number = 1
    while (names.has(`${prefix}${number}`)) number++
    return `${prefix}${number}`
  }

  const nextCircleName = (): string => nextName('C', project?.circles ?? [])

  const createEdge = ([from, to]: EdgeEnds): Line => {
    if (!project) throw new Error('No project')
    const existing = from && to && Array.from(project.lines).find(line => line.getOtherPoint(from) === to)
    if (existing) return existing
    const name = nextName('E', project.lines)
    return createLine(from ?? createHiddenPoint(`${name} from`), to ?? createHiddenPoint(`${name} to`), { name })
  }

  const createCircle = (center: WorldPoint | null): Circle => {
    if (!project) throw new Error('No project')
    const name = nextCircleName()
    const circle = Circle.create(name, center ?? createCenter(name))
    project.addCircle(circle)
    return circle
  }

  const addOtherEnd = (circle: Circle): Circle => {
    if (!project) throw new Error('No project')
    const name = nextCircleName()
    const { center, normalAlong } = circle
    const axis = normalAlong instanceof Line
      ? normalAlong
      : createLine(center, createCenter(name), { name: `${circle.name} axis`, direction: normalAlong ?? 'free' })
    const otherCenter = axis.getOtherPoint(center)
    if (!otherCenter) throw new Error(`The axis of circle "${circle.name}" does not start in its center`)

    circle.setNormalAlong(axis)
    const other = Circle.create(name, otherCenter as WorldPoint, axis)
    other.setSameRadiusAs(circle)
    project.addCircle(other)
    return other
  }

  const deleteCircle = (circle: Circle) => {
    if (!project) return
    const { center } = circle
    project.removeCircle(circle)
    deleteHiddenPointIfUnused(center)
  }

  const deleteRectangle = (rectangle: Rectangle) => {
    if (!project) return
    const { corners, sides } = rectangle
    rectangle.ownConstraints().forEach(deleteConstraint)
    sides
      .filter(side => side.referencingConstraints.size === 0 && side.coincidentPoints.size === 0 &&
        !Array.from(project.circles).some(circle => circle.normalAlong === side))
      .forEach(deleteLine)
    corners
      .filter(corner => project.worldPoints.has(corner) && !isPartOfSomething(corner))
      .forEach(deleteWorldPoint)
  }

  const deleteWorldPoint = (worldPoint: WorldPoint) => {
    if (!project) return

    Array.from(worldPoint.connectedLines).forEach(line => deleteLine(line as Line))

    Array.from(worldPoint.coincidentWithLines).forEach(line => (line as Line).removeCoincidentPoint(worldPoint))

    Array.from(worldPoint.imagePoints).forEach(imagePoint => {
      (imagePoint.viewpoint as Viewpoint).removeImagePoint(imagePoint)
      project.removeImagePoint(imagePoint)
    })

    Array.from(worldPoint.referencingConstraints).forEach(constraint => {
      // A coplanar constraint survives losing a point until it drops below 4 points
      if (isCoplanarPointsConstraint(constraint) && !constraint.removePoint(worldPoint)) return
      deleteConstraint(constraint as Constraint)
    })

    project.removeWorldPoint(worldPoint)
  }

  const createLine = (pointA: WorldPoint, pointB: WorldPoint, options?: LineOptions): Line => {
    if (!project) throw new Error('No project')

    // Validate that both endpoints are in the project
    if (!project.worldPoints.has(pointA)) {
      console.error(`Cannot create line: pointA "${pointA.name}" is not in the project`)
      throw new Error(`Cannot create line: pointA "${pointA.name}" is not in the project`)
    }
    if (!project.worldPoints.has(pointB)) {
      console.error(`Cannot create line: pointB "${pointB.name}" is not in the project`)
      throw new Error(`Cannot create line: pointB "${pointB.name}" is not in the project`)
    }

    const line = Line.create(
      options?.name ?? '',
      pointA,
      pointB,
      options
    )

    project.addLine(line)
    return line
  }

  const updateLine = (line: Line, updates: LineUpdates) => {
    if (!project) return
    if ('name' in updates) line.name = updates.name!
    if ('color' in updates) line.color = updates.color!
    if ('isConstruction' in updates) line.isConstruction = updates.isConstruction!
    if ('direction' in updates) line.direction = updates.direction!
    if ('targetLength' in updates) line.targetLength = updates.targetLength
    if ('tolerance' in updates) line.tolerance = updates.tolerance
    if ('lineStyle' in updates) line.lineStyle = updates.lineStyle!
    if ('thickness' in updates) line.thickness = updates.thickness!
    if ('pointA' in updates && updates.pointA && updates.pointA !== line.pointA) {
      line.pointA.removeConnectedLine(line)
      line.pointA = updates.pointA
      updates.pointA.addConnectedLine(line)
    }
    if ('pointB' in updates && updates.pointB && updates.pointB !== line.pointB) {
      line.pointB.removeConnectedLine(line)
      line.pointB = updates.pointB
      updates.pointB.addConnectedLine(line)
    }
    if ('coincidentPoints' in updates) {
      // Remove all existing coincident points
      for (const point of Array.from(line.coincidentPoints)) {
        line.removeCoincidentPoint(point)
      }
      // Add new coincident points
      if (updates.coincidentPoints) {
        for (const point of updates.coincidentPoints) {
          line.addCoincidentPoint(point)
        }
      }
    }
  }

  const deleteLine = (line: Line) => {
    if (!project) return
    Array.from(line.referencingConstraints).forEach(constraint => deleteConstraint(constraint as Constraint))
    line.cleanup()
    project.removeLine(line)
    if (line.clicks.size > 0) {
      deleteHiddenPointIfUnused(line.pointA)
      deleteHiddenPointIfUnused(line.pointB)
    }
  }

  const deleteEdge = ({ line, imagePoint, viewpoint }: Edge) => {
    imagePoint?.setPosition(imagePoint.u, imagePoint.v)
    if (!line) return
    // A line that only its clicks place has nothing left to place it once the last of them go
    const isOnlyPlacedHere = line.clicks.viewpoints.every(other => other === viewpoint) &&
      line.coincidentPoints.size === 0 && line.referencingConstraints.size === 0 &&
      (!isUsedBesides(line.pointA, line) || !isUsedBesides(line.pointB, line))
    if (isOnlyPlacedHere) deleteLine(line)
    else line.clicks.in(viewpoint).forEach(click => line.clicks.delete(click))
  }

  const deleteVanishingLine = (vanishingLine: VanishingLine) => {
    if (!project) return
    vanishingLine.viewpoint.removeVanishingLine(vanishingLine)
  }

  const addImage = async (file: File): Promise<Viewpoint | undefined> => {
    if (!project) return

    const imageLoadResult = await ImageUtils.loadImageFile(file)
    const imageHash = await storeImage(imageLoadResult.blob)

    const { name, imageWidth, imageHeight } = imageLoadResult
    const frame = imageLoadResult.exifFrame ?? undefined

    const viewpoint = Viewpoint.create(name, file.name, imageHash, imageWidth, imageHeight, {
      isPossiblyCropped: isProbablyCropped(imageWidth, imageHeight, frame),
      metadata: frame && { exif: { frame } }
    })

    project.addViewpoint(viewpoint)
    return viewpoint
  }

  const renameImage = (viewpoint: Viewpoint, name: string) => {
    if (!project) return
    viewpoint.name = name
  }

  const deleteImage = (viewpoint: Viewpoint) => {
    if (!project) return

    const affectedWorldPoints = new Set<WorldPoint>()

    Array.from(viewpoint.imagePoints).forEach(imagePoint => {
      const wp = imagePoint.worldPoint as WorldPoint
      affectedWorldPoints.add(wp)
      wp.removeImagePoint(imagePoint)
      project.removeImagePoint(imagePoint)
    })

    project.removeViewpoint(viewpoint)

    affectedWorldPoints.forEach(maybeDeleteOrphanWorldPoint)
  }

  const getImagePointCount = (viewpoint: Viewpoint): number => {
    return viewpoint.imagePoints.size
  }

  const addImagePointToWorldPoint = (worldPoint: WorldPoint, viewpoint: Viewpoint, u: number, v: number, cornerEdges?: CornerEdges) => {
    if (!project) return

    if (!project.viewpoints.has(viewpoint)) {
      project.addViewpoint(viewpoint)
    }

    if (!project.worldPoints.has(worldPoint)) {
      project.addWorldPoint(worldPoint)
    }

    // Check if this world point already has an image point on this viewpoint
    const existingImagePoints = viewpoint.getImagePointsForWorldPoint(worldPoint)
    if (existingImagePoints.length > 0) {
      console.warn(`WorldPoint "${worldPoint.name}" already has an image point on viewpoint "${viewpoint.name}". Moving existing point instead.`)
      // Move the existing point to the new location
      const existingImagePoint = existingImagePoints[0] as ImagePoint
      moveImagePoint(existingImagePoint, u, v, cornerEdges)
      return
    }

    const imagePoint = markPoint(project, viewpoint, worldPoint, { u, v })
    if (cornerEdges) imagePoint.setPosition(u, v, cornerEdges)

    // Try to triangulate if now visible in 2+ initialized cameras
    tryTriangulateWorldPoint(worldPoint)
  }

  const moveImagePoint = (imagePoint: ImagePoint, u: number, v: number, cornerEdges?: CornerEdges) => {
    if (!project) return
    imagePoint.setPosition(u, v, cornerEdges)

    // Re-triangulate this world point with updated image position
    tryTriangulateWorldPoint(imagePoint.worldPoint as WorldPoint)
  }

  const deleteImagePointFromViewpoint = (worldPoint: WorldPoint, viewpoint: Viewpoint): boolean => {
    if (!project) return false

    const imagePoints = viewpoint.getImagePointsForWorldPoint(worldPoint)
    if (imagePoints.length === 0) return false

    const imagePoint = imagePoints[0] as ImagePoint

    viewpoint.removeImagePoint(imagePoint)
    worldPoint.removeImagePoint(imagePoint)
    project.removeImagePoint(imagePoint)

    maybeDeleteOrphanWorldPoint(worldPoint)

    return true
  }

  const getSelectedPointsInImage = (viewpoint: Viewpoint): WorldPoint[] => {
    // Image point selection not yet implemented - only world point selection is tracked
    // Would require tracking which image points are selected per viewpoint
    return []
  }

  const copyPointsFromImageToImage = (fromViewpoint: Viewpoint, toViewpoint: Viewpoint) => {
    if (!project) return

    // Get all image points from source viewpoint
    const sourceImagePoints = Array.from(fromViewpoint.imagePoints)

    // For each image point in source, create corresponding point in target
    sourceImagePoints.forEach((sourceImagePoint) => {
      const worldPoint = sourceImagePoint.worldPoint as WorldPoint

      // Check if this world point already has an image point in the target viewpoint
      const existingImagePointInTarget = toViewpoint.getImagePointsForWorldPoint(worldPoint)[0]

      if (!existingImagePointInTarget) {
        // Create new image point in target viewpoint with same UV coordinates
        addImagePointToWorldPoint(
          worldPoint,
          toViewpoint,
          sourceImagePoint.u,
          sourceImagePoint.v
        )
      }
    })
  }

  const addConstraint = (constraint: Constraint) => {
    if (!project) return
    project.addConstraint(constraint)
  }

  const deleteConstraint = (constraint: Constraint) => {
    if (!project) return
    project.worldPoints.forEach(point => point.removeReferencingConstraint(constraint))
    project.lines.forEach(line => line.removeReferencingConstraint(constraint))
    project.removeConstraint(constraint)
  }

  const clearProject = () => {
    if (!project) return
    project.clear()
  }

  const removeDuplicateImagePoints = (): number => {
    if (!project) return 0

    let removedCount = 0

    // For each viewpoint, check each world point
    for (const viewpoint of project.viewpoints) {
      for (const worldPoint of project.worldPoints) {
        const imagePoints = viewpoint.getImagePointsForWorldPoint(worldPoint)

        // If there are multiple image points for this world point on this viewpoint
        if (imagePoints.length > 1) {
          console.warn(`Found ${imagePoints.length} image points for WorldPoint "${worldPoint.name}" on Viewpoint "${viewpoint.name}". Keeping only the first one.`)

          // Keep the first one, remove the rest
          for (let i = 1; i < imagePoints.length; i++) {
            const duplicateImagePoint = imagePoints[i] as ImagePoint
            viewpoint.removeImagePoint(duplicateImagePoint)
            worldPoint.removeImagePoint(duplicateImagePoint)
            project.removeImagePoint(duplicateImagePoint)
            removedCount++
          }
        }
      }
    }

    // Removed duplicates if any

    return removedCount
  }

  return {
    createWorldPoint,
    renameWorldPoint,
    deleteWorldPoint,
    deleteArucoMarker,
    createCircle,
    createEdge,
    addOtherEnd,
    deleteCircle,
    deleteRectangle,
    createLine,
    updateLine,
    deleteLine,
    deleteEdge,
    deleteVanishingLine,
    addImage,
    renameImage,
    deleteImage,
    getImagePointCount,
    addImagePointToWorldPoint,
    moveImagePoint,
    deleteImagePointFromViewpoint,
    getSelectedPointsInImage,
    copyPointsFromImageToImage,
    addConstraint,
    deleteConstraint,
    clearProject,
    removeDuplicateImagePoints
  }
}
