/** Format 6 makes a vanishing line an edge along an axis, held by its image. */
import type { Format5Dto } from '../../../scripts/format-5'
import { convertToFormat6 } from '../../../scripts/format-6'
import { DEFAULT_VIEW_SETTINGS } from '../../types/visibility'
import { edgesIn } from '../edge'
import { Project } from '../project'
import type { ProjectDto } from '../project/ProjectDto'
import { Serialization } from '../Serialization'
import { Viewpoint } from '../viewpoint'

/** A project with two images and the given vanishing lines, as format 5 stored it. */
function format5(...drawn: [viewpoint: 0 | 1, axis: 'x' | 'y' | 'z'][]): Format5Dto {
  const project = Project.create('P')
  for (const name of ['A', 'B']) project.addViewpoint(Viewpoint.create(name, `${name}.jpg`, '', 100, 100))
  const { viewpoints, viewSettings: _settings, ...rest } = JSON.parse(Serialization.serialize(project)) as ProjectDto
  const vanishingLines = drawn.map(([view, axis], i) => (
    { id: `VL${i}`, viewpointId: viewpoints[view].id, axis, p1: { u: i, v: 1 }, p2: { u: i, v: 2 } }
  ))
  return {
    ...rest,
    formatVersion: 5,
    viewpoints: viewpoints.map(({ axisStrokes: _strokes, ...viewpoint }) => ({
      ...viewpoint,
      vanishingLineIds: vanishingLines.filter(({ viewpointId }) => viewpointId === viewpoint.id).map(({ id }) => id),
    })),
    vanishingLines,
  }
}

describe('convertToFormat6', () => {
  it('gives each image its vanishing lines as named edges, in the order they were drawn', () => {
    const converted = convertToFormat6(format5([0, 'x'], [1, 'x'], [0, 'z'], [0, 'x']))
    expect(converted).not.toHaveProperty('vanishingLines')
    expect(converted.viewpoints[0]).not.toHaveProperty('vanishingLineIds')
    expect(converted.viewpoints.map(({ axisStrokes }) => axisStrokes)).toEqual([
      [
        { name: 'X1', axis: 'x', from: { u: 0, v: 1 }, to: { u: 0, v: 2 } },
        { name: 'Z1', axis: 'z', from: { u: 2, v: 1 }, to: { u: 2, v: 2 } },
        { name: 'X2', axis: 'x', from: { u: 3, v: 1 }, to: { u: 3, v: 2 } },
      ],
      [{ name: 'X1', axis: 'x', from: { u: 1, v: 1 }, to: { u: 1, v: 2 } }],
    ])
    const [first] = Serialization.deserialize(JSON.stringify(converted)).viewpoints
    expect(edgesIn(first, []).map(({ name }) => name)).toEqual(['X1', 'Z1', 'X2'])
  })

  it('takes the view settings of edges from those of vanishing lines', () => {
    const { visibility: { edges: _shown, ...visibility }, locking: { edges: _locked, ...locking } } = DEFAULT_VIEW_SETTINGS
    const converted = convertToFormat6({
      ...format5(),
      viewSettings: { ...DEFAULT_VIEW_SETTINGS, visibility: { ...visibility, vanishingLines: false }, locking: { ...locking, vanishingLines: true } },
    })
    expect(converted.viewSettings?.visibility).toEqual({ ...visibility, edges: false })
    expect(converted.viewSettings?.locking).toEqual({ ...locking, edges: true })
  })

  it('refuses other formats, and a line in an image that is not there', () => {
    expect(() => convertToFormat6({ ...format5(), formatVersion: 4 })).toThrow('format 5')
    const lost = format5([0, 'x'])
    lost.vanishingLines![0].viewpointId = 'gone'
    expect(() => convertToFormat6(lost)).toThrow('gone')
  })
})
