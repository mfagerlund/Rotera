import { Serialization } from '../Serialization'
import { Line } from '../line'
import { Project } from '../project'
import { Viewpoint } from '../viewpoint'
import { WorldPoint } from '../world-point'

/** A line that is clicked along its edge in two images. */
function edgeProject() {
  const project = Project.create('P')
  const [a, b] = ['A', 'B'].map(name => WorldPoint.create(name))
  const line = Line.create('Edge', a, b)
  const views = ['V0', 'V1'].map(name => Viewpoint.create(name, `${name}.jpg`, '', 100, 100))
  project.addWorldPoint(a)
  project.addWorldPoint(b)
  project.addLine(line)
  views.forEach(view => project.addViewpoint(view))
  line.clicks.add(views[0], 10, 20).optimizedXyz = [1, 2, 3]
  line.clicks.add(views[0], 30, 40)
  line.clicks.add(views[1], 50, 60)
  return { project, line, views }
}

describe('clicks along the edge of a line', () => {
  it('survive saving', () => {
    const { project } = edgeProject()
    const text = Serialization.serialize(project)
    const loaded = Serialization.deserialize(text)
    expect(Serialization.serialize(loaded)).toBe(text)
    const [line] = loaded.lines
    expect(Array.from(line.clicks, c => [c.u, c.v, c.optimizedXyz])).toEqual([[10, 20, [1, 2, 3]], [30, 40, null], [50, 60, null]])
    expect(line.clicks.viewpoints).toEqual(Array.from(loaded.viewpoints))
  })

  it('go with the image they are in, and stay in the others', () => {
    const { project, line, views } = edgeProject()
    project.removeViewpoint(views[0])
    expect(line.clicks.viewpoints).toEqual([views[1]])
  })
})
