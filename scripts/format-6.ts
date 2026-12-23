/**
 * Converts one project from format 5 to format 6. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 6 means: a vanishing line is an edge. A viewpoint holds its strokes along the world axes (axisStrokes), each with a
 * name, where format 5 had a separate list of vanishing lines with ids. The view settings of vanishing lines are those of edges.
 */
import { AxisStroke } from '../src/entities/edge'
import type { AxisName } from '../src/entities/circle'
import { nextStrokeName } from '../src/entities/edge/AxisStroke'
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { Format5Dto } from './format-5'

export function convertToFormat6(source: Format5Dto): ProjectDto {
  if (source.formatVersion !== 5) throw new Error(`Expected a project of format 5, got ${source.formatVersion}.`)
  const { vanishingLines = [], ...project } = JSON.parse(JSON.stringify(source)) as Format5Dto
  const { viewpoints, viewSettings } = project
  const strokes = new Map(viewpoints.map(({ id }) => [id, [] as AxisStroke[]]))
  for (const { viewpointId, axis, p1, p2 } of vanishingLines) {
    const drawn = strokes.get(viewpointId)
    if (!drawn) throw new Error(`A vanishing line is in the image ${viewpointId}, which the project does not have.`)
    drawn.push(new AxisStroke(nextStrokeName(axis, drawn), axis, { from: p1, to: p2 }))
  }
  return {
    ...project,
    formatVersion: 6,
    viewpoints: viewpoints.map(({ vanishingLineIds: _ids, ...viewpoint }) => ({
      ...viewpoint,
      axisStrokes: strokes.get(viewpoint.id)!.map(stroke => stroke.serialize()),
    })),
    viewSettings: viewSettings && {
      ...viewSettings,
      visibility: edgesForVanishingLines(viewSettings.visibility),
      locking: edgesForVanishingLines(viewSettings.locking),
    },
  }
}

function edgesForVanishingLines<T extends { vanishingLines: boolean }>({ vanishingLines, ...others }: T): Omit<T, 'vanishingLines'> & { edges: boolean } {
  return { ...others, edges: vanishingLines }
}

/** A vanishing line as format 5 stored it. */
export interface VanishingLineDto {
  id: string
  viewpointId: string
  axis: AxisName
  p1: { u: number; v: number }
  p2: { u: number; v: number }
}
