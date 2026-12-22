import { Project } from './project/Project'
import { WorldPoint } from './world-point/WorldPoint'
import { Line } from './line/Line'
import { ImagePoint } from './imagePoint/ImagePoint'
import { Viewpoint } from './viewpoint/Viewpoint'
import { deserializeConstraint } from './constraints/constraint-factory'
import { ArucoMarker } from './aruco-marker'
import { Circle } from './circle'
import { SerializationContext } from './serialization/SerializationContext'
import type { ProjectDto } from './project/ProjectDto'
import { CURRENT_FORMAT_VERSION } from './project/ProjectDto'
import type { VanishingLineDto } from './vanishing-line/VanishingLineDto'
import { VanishingLine } from './vanishing-line/VanishingLine'
import { DEFAULT_VIEW_SETTINGS } from '../types/visibility'

const MAX_SIGNIFICANT_DIGITS = 8

function roundingReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'number' && !Number.isInteger(value) && Number.isFinite(value)) {
    return parseFloat(value.toPrecision(MAX_SIGNIFICANT_DIGITS))
  }
  return value
}

/** Throws, with what to do about it, when a project is not in the format this version of the app reads. */
export function requireCurrentFormat({ formatVersion = 0 }: { formatVersion?: number }): void {
  if (formatVersion === CURRENT_FORMAT_VERSION) return
  throw new Error(formatVersion > CURRENT_FORMAT_VERSION
    ? `This project has format ${formatVersion}, newer than this version of Rotera reads (${CURRENT_FORMAT_VERSION}). Reload the page to get the latest version.`
    : `This project has the old format ${formatVersion}; Rotera reads format ${CURRENT_FORMAT_VERSION}. Convert the file with: npx tsx scripts/convert-project-format.ts <file>`)
}

export class Serialization {

  static serialize(project: Project): string {
    const context = new SerializationContext()

    const allVanishingLines: VanishingLine[] = []
    for (const vp of project.viewpoints) {
      allVanishingLines.push(...Array.from(vp.vanishingLines))
    }

    const dto: ProjectDto = {
      formatVersion: CURRENT_FORMAT_VERSION,
      name: project.name,
      worldPoints: Array.from(project.worldPoints).map(wp => wp.serialize(context)),
      viewpoints: Array.from(project.viewpoints).map(vp => vp.serialize(context)),
      lines: Array.from(project.lines).map(line => line.serialize(context)),
      imagePoints: Array.from(project.imagePoints).map(ip => (ip as ImagePoint).serialize(context)),
      constraints: Array.from(project.constraints).map(c => c.serialize(context)),
      arucoMarkers: Array.from(project.arucoMarkers).map(marker => marker.serialize(context)),
      circles: Circle.inSerializationOrder(project.circles).map(circle => circle.serialize(context)),
      vanishingLines: allVanishingLines.length > 0 ? allVanishingLines.map(vl => vl.serialize(context)) : undefined,

      showPointNames: project.showPointNames,
      autoSave: project.autoSave,
      theme: project.theme,
      measurementUnits: project.measurementUnits,
      precisionDigits: project.precisionDigits,
      showConstraintGlyphs: project.showConstraintGlyphs,
      showMeasurements: project.showMeasurements,
      autoOptimize: project.autoOptimize,
      gridVisible: project.gridVisible,
      snapToGrid: project.snapToGrid,
      defaultWorkspace: project.defaultWorkspace,
      showConstructionGeometry: project.showConstructionGeometry,
      enableSmartSnapping: project.enableSmartSnapping,
      constraintPreview: project.constraintPreview,
      visualFeedbackLevel: project.visualFeedbackLevel,
      viewSettings: project.viewSettings,
      imageSortOrder: project.imageSortOrder,
      optimizationMaxIterations: project.optimizationMaxIterations,
      leftSidebarWidth: project.leftSidebarWidth,
      imageHeights: project.imageHeights,
      lockCameraPoses: project.lockCameraPoses,
      lastMedianReprojectionError: project.lastMedianReprojectionError,
      lastRmsReprojectionError: project.lastRmsReprojectionError
    }

    return JSON.stringify(dto, roundingReplacer, 2)
  }

  static deserialize(json: string): Project {
    const dto = JSON.parse(json) as ProjectDto
    requireCurrentFormat(dto)

    const context = new SerializationContext()

    const worldPoints = new Set(
      (dto.worldPoints || []).map(wpDto => WorldPoint.deserialize(wpDto, context))
    )

    const viewpointsArray = (dto.viewpoints || []).map(vpDto => Viewpoint.deserialize(vpDto, context))
    const viewpoints = new Set(viewpointsArray)

    ;(dto.vanishingLines || []).forEach((vlDto: VanishingLineDto) => {
      VanishingLine.deserialize(vlDto, context)
    })

    const lines = new Set(
      (dto.lines || []).map(lineDto => Line.deserialize(lineDto, context))
    )

    const imagePoints = new Set<ImagePoint>(
      (dto.imagePoints || []).map(ipDto => ImagePoint.deserialize(ipDto, context))
    )

    const constraints = new Set(
      (dto.constraints || []).map(cDto => deserializeConstraint(cDto, context))
    )

    const arucoMarkers = new Set(
      dto.arucoMarkers.map(markerDto => ArucoMarker.deserialize(markerDto, context))
    )

    const circles = new Set(
      dto.circles.map(circleDto => Circle.deserialize(circleDto, context))
    )

    return Project.createFull(
      dto.name,
      worldPoints,
      lines,
      viewpoints,
      imagePoints,
      constraints,
      arucoMarkers,
      circles,
      dto.showPointNames,
      dto.autoSave,
      dto.theme,
      dto.measurementUnits,
      dto.precisionDigits,
      dto.showConstraintGlyphs,
      dto.showMeasurements,
      dto.autoOptimize,
      dto.gridVisible,
      dto.snapToGrid,
      dto.defaultWorkspace,
      dto.showConstructionGeometry,
      dto.enableSmartSnapping,
      dto.constraintPreview,
      dto.visualFeedbackLevel,
      dto.viewSettings || DEFAULT_VIEW_SETTINGS,
      dto.imageSortOrder,
      dto.optimizationMaxIterations,
      dto.leftSidebarWidth ?? 180,
      dto.imageHeights ?? {},
      dto.lockCameraPoses ?? false,
      dto.lastMedianReprojectionError,
      dto.lastRmsReprojectionError
    )
  }
}
