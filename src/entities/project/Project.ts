import type {WorldPoint} from '../world-point'
import type {Line} from '../line'
import type {Viewpoint} from '../viewpoint'
import type {ImagePoint} from '../imagePoint'
import type {Constraint} from '../constraints'
import type {ArucoMarker} from '../aruco-marker'
import type {Circle} from '../circle'
import { CoplanarPointsConstraint } from '../constraints/coplanar-points-constraint'
import {makeAutoObservable} from 'mobx'
import { propagateCoordinateInferences, type InferenceConflict } from '../world-point/coordinate-inference'
import { ViewSettings, DEFAULT_VIEW_SETTINGS } from '../../types/visibility'

/** What one unit of every world coordinate and length in the project is. Changing it relabels, it does not rescale. */
export type WorldUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft'

export const WORLD_UNITS: readonly WorldUnit[] = ['mm', 'cm', 'm', 'in', 'ft']

export type Theme = 'dark' | 'light'
export type WorkspaceType = 'image' | 'world'
export type VisualFeedbackLevel = 'minimal' | 'standard' | 'detailed'
export type ImageSortOrder = string[]

export type ProjectSettings = Pick<Project,
    'showPointNames' |
    'autoSave' |
    'theme' |
    'worldUnit' |
    'precisionDigits' |
    'showConstraintGlyphs' |
    'showMeasurements' |
    'autoOptimize' |
    'gridVisible' |
    'snapToGrid' |
    'defaultWorkspace' |
    'showConstructionGeometry' |
    'enableSmartSnapping' |
    'constraintPreview' |
    'visualFeedbackLevel' |
    'imageSortOrder' |
    'viewSettings'
>

export class Project {
    name: string
    worldPoints: Set<WorldPoint>
    lines: Set<Line>
    viewpoints: Set<Viewpoint>
    imagePoints: Set<ImagePoint>
    constraints: Set<Constraint>
    arucoMarkers: Set<ArucoMarker>
    circles: Set<Circle>
    inferenceConflicts: InferenceConflict[] = []

    showPointNames: boolean
    autoSave: boolean
    theme: Theme
    worldUnit: WorldUnit
    precisionDigits: number
    showConstraintGlyphs: boolean
    showMeasurements: boolean
    autoOptimize: boolean
    gridVisible: boolean
    snapToGrid: boolean
    defaultWorkspace: WorkspaceType
    showConstructionGeometry: boolean
    enableSmartSnapping: boolean
    constraintPreview: boolean
    visualFeedbackLevel: VisualFeedbackLevel
    imageSortOrder?: ImageSortOrder
    viewSettings: ViewSettings
    optimizationMaxIterations?: number
    leftSidebarWidth: number
    imageHeights: Record<string, number>
    lockCameraPoses: boolean
    lastMedianReprojectionError?: number
    lastRmsReprojectionError?: number

    private constructor(
        name: string,
        worldPoints: Set<WorldPoint>,
        lines: Set<Line>,
        viewpoints: Set<Viewpoint>,
        imagePoints: Set<ImagePoint>,
        constraints: Set<Constraint>,
        arucoMarkers: Set<ArucoMarker>,
        circles: Set<Circle>,
        showPointNames: boolean,
        autoSave: boolean,
        theme: Theme,
        worldUnit: WorldUnit,
        precisionDigits: number,
        showConstraintGlyphs: boolean,
        showMeasurements: boolean,
        autoOptimize: boolean,
        gridVisible: boolean,
        snapToGrid: boolean,
        defaultWorkspace: WorkspaceType,
        showConstructionGeometry: boolean,
        enableSmartSnapping: boolean,
        constraintPreview: boolean,
        visualFeedbackLevel: VisualFeedbackLevel,
        viewSettings: ViewSettings,
        imageSortOrder?: ImageSortOrder,
        optimizationMaxIterations?: number,
        leftSidebarWidth: number = 180,
        imageHeights: Record<string, number> = {},
        lockCameraPoses: boolean = false,
        lastMedianReprojectionError?: number,
        lastRmsReprojectionError?: number
    ) {
        this.name = name
        this.worldPoints = worldPoints
        this.lines = lines
        this.viewpoints = viewpoints
        this.imagePoints = imagePoints
        this.constraints = constraints
        this.arucoMarkers = arucoMarkers
        this.circles = circles
        this.showPointNames = showPointNames
        this.autoSave = autoSave
        this.theme = theme
        this.worldUnit = worldUnit
        this.precisionDigits = precisionDigits
        this.showConstraintGlyphs = showConstraintGlyphs
        this.showMeasurements = showMeasurements
        this.autoOptimize = autoOptimize
        this.gridVisible = gridVisible
        this.snapToGrid = snapToGrid
        this.defaultWorkspace = defaultWorkspace
        this.showConstructionGeometry = showConstructionGeometry
        this.enableSmartSnapping = enableSmartSnapping
        this.constraintPreview = constraintPreview
        this.visualFeedbackLevel = visualFeedbackLevel
        this.viewSettings = viewSettings
        this.imageSortOrder = imageSortOrder
        this.optimizationMaxIterations = optimizationMaxIterations
        this.leftSidebarWidth = leftSidebarWidth
        this.imageHeights = imageHeights
        this.lockCameraPoses = lockCameraPoses
        this.lastMedianReprojectionError = lastMedianReprojectionError
        this.lastRmsReprojectionError = lastRmsReprojectionError

        makeAutoObservable(this, {}, { autoBind: true })
    }

    static create(name: string): Project {
        const now = new Date().toISOString()
        return new Project(
            name,
            new Set<WorldPoint>(),
            new Set<Line>(),
            new Set<Viewpoint>(),
            new Set<ImagePoint>(),
            new Set<Constraint>(),
            new Set<ArucoMarker>(),
            new Set<Circle>(),
            true,
            true,
            'dark',
            'm',
            3,
            true,
            true,
            false,
            true,
            false,
            'world',
            true,
            true,
            true,
            'standard',
            DEFAULT_VIEW_SETTINGS,
            undefined,
            undefined,
            180,
            {},
            false
        )
    }

    static createFull(
        name: string,
        worldPoints: Set<WorldPoint>,
        lines: Set<Line>,
        viewpoints: Set<Viewpoint>,
        imagePoints: Set<ImagePoint>,
        constraints: Set<Constraint>,
        arucoMarkers: Set<ArucoMarker>,
        circles: Set<Circle>,
        showPointNames: boolean,
        autoSave: boolean,
        theme: Theme,
        worldUnit: WorldUnit,
        precisionDigits: number,
        showConstraintGlyphs: boolean,
        showMeasurements: boolean,
        autoOptimize: boolean,
        gridVisible: boolean,
        snapToGrid: boolean,
        defaultWorkspace: WorkspaceType,
        showConstructionGeometry: boolean,
        enableSmartSnapping: boolean,
        constraintPreview: boolean,
        visualFeedbackLevel: VisualFeedbackLevel,
        viewSettings: ViewSettings,
        imageSortOrder?: ImageSortOrder,
        optimizationMaxIterations?: number,
        leftSidebarWidth: number = 180,
        imageHeights: Record<string, number> = {},
        lockCameraPoses: boolean = false,
        lastMedianReprojectionError?: number,
        lastRmsReprojectionError?: number
    ): Project {
        return new Project(
            name,
            worldPoints,
            lines,
            viewpoints,
            imagePoints,
            constraints,
            arucoMarkers,
            circles,
            showPointNames,
            autoSave,
            theme,
            worldUnit,
            precisionDigits,
            showConstraintGlyphs,
            showMeasurements,
            autoOptimize,
            gridVisible,
            snapToGrid,
            defaultWorkspace,
            showConstructionGeometry,
            enableSmartSnapping,
            constraintPreview,
            visualFeedbackLevel,
            viewSettings,
            imageSortOrder,
            optimizationMaxIterations,
            leftSidebarWidth,
            imageHeights,
            lockCameraPoses,
            lastMedianReprojectionError,
            lastRmsReprojectionError
        )
    }


    addWorldPoint(point: WorldPoint): void {
        this.worldPoints.add(point)
    }

    removeWorldPoint(point: WorldPoint): void {
        this.worldPoints.delete(point)
        for (const marker of this.arucoMarkers) {
            if (marker.corners.includes(point)) this.removeArucoMarker(marker)
        }
        for (const circle of this.circles) {
            if (circle.center === point) this.removeCircle(circle)
        }
    }

    addLine(line: Line): void {
        this.lines.add(line)
    }

    removeLine(line: Line): void {
        this.lines.delete(line)
        for (const circle of this.circles) {
            if (circle.normalAlong === line) circle.setNormalAlong(null)
        }
    }

    addViewpoint(viewpoint: Viewpoint): void {
        this.viewpoints.add(viewpoint)
    }

    removeViewpoint(viewpoint: Viewpoint): void {
        this.viewpoints.delete(viewpoint)
        for (const { clicks } of [...this.circles, ...this.lines]) {
            clicks.in(viewpoint).forEach(click => clicks.delete(click))
        }
    }

    addImagePoint(imagePoint: ImagePoint): void {
        this.imagePoints.add(imagePoint)
    }

    removeImagePoint(imagePoint: ImagePoint): void {
        this.imagePoints.delete(imagePoint)
    }

    addConstraint(constraint: Constraint): void {
        this.constraints.add(constraint)
    }

    removeConstraint(constraint: Constraint): void {
        this.constraints.delete(constraint)
    }

    addArucoMarker(marker: ArucoMarker): void {
        this.arucoMarkers.add(marker)
    }

    /** Removes the marker only; its corner points stay as ordinary world points. */
    removeArucoMarker(marker: ArucoMarker): void {
        this.arucoMarkers.delete(marker)
    }

    addCircle(circle: Circle): void {
        this.circles.add(circle)
    }

    /** Removes the circle with its clicks; the center stays. Circles that shared its radius go on sharing one. */
    removeCircle(circle: Circle): void {
        this.circles.delete(circle)
        const [heir, ...others] = Array.from(this.circles).filter(other => other.sameRadiusAs === circle)
        if (!heir) return
        heir.setSameRadiusAs(null)
        heir.setKnownRadius(circle.knownRadius)
        heir.setOptimized(heir.optimizedNormal, circle.optimizedRadius)
        others.forEach(other => other.setSameRadiusAs(heir))
    }

    clear(): void {
        // Clear nested collections first (in case UI holds stale references)
        for (const viewpoint of this.viewpoints) {
            viewpoint.vanishingLines.clear()
            viewpoint.imagePoints.clear()
        }
        for (const worldPoint of this.worldPoints) {
            worldPoint.imagePoints.clear()
            worldPoint.connectedLines.clear()
            worldPoint.referencingConstraints.clear()
            worldPoint.coincidentWithLines.clear()
        }
        for (const line of this.lines) {
            line.referencingConstraints.clear()
            line.coincidentPoints.clear()
            line.clicks.clear()
        }
        // Then clear top-level collections
        this.worldPoints.clear()
        this.lines.clear()
        this.viewpoints.clear()
        this.imagePoints.clear()
        this.constraints.clear()
        this.arucoMarkers.clear()
        this.circles.clear()
        this.inferenceConflicts = []
    }

    getStats() {
        return {
            worldPoints: this.worldPoints.size,
            lines: this.lines.size,
            viewpoints: this.viewpoints.size,
            imagePoints: this.imagePoints.size,
            constraints: this.constraints.size,
            arucoMarkers: this.arucoMarkers.size,
            circles: this.circles.size
        }
    }

    propagateInferences(): void {
        const result = propagateCoordinateInferences(this.worldPoints, this.lines)
        this.inferenceConflicts = result.conflicts
    }

    get coplanarConstraints(): CoplanarPointsConstraint[] {
        return Array.from(this.constraints).filter(
            (c): c is CoplanarPointsConstraint => c instanceof CoplanarPointsConstraint
        )
    }

    get nonCoplanarConstraints(): Constraint[] {
        return Array.from(this.constraints).filter(
            c => !(c instanceof CoplanarPointsConstraint)
        )
    }
}
