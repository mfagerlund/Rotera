import { Project } from '../project'
import { WorldPoint } from '../world-point'
import { Line } from '../line'
import { Viewpoint } from '../viewpoint'
import { Circle } from '../circle'
import { Serialization } from '../Serialization'

/** A cylinder of radius 3 standing on the floor, clicked in one image. */
function cylinderProject() {
  const project = Project.create('P')
  const foot = WorldPoint.create('Foot', { lockedXyz: [0, 0, 0] })
  const head = WorldPoint.create('Head', { lockedXyz: [0, 10, 0] })
  const line = Line.create('Axis', foot, head)
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 100, 100)
  project.addWorldPoint(foot)
  project.addWorldPoint(head)
  project.addLine(line)
  project.addViewpoint(viewpoint)
  const bottom = Circle.create('Bottom', foot, line)
  const top = Circle.create('Top', head, line)
  bottom.setKnownRadius(3)
  top.setSameRadiusAs(bottom)
  project.addCircle(top)
  project.addCircle(bottom)
  bottom.clicks.add(viewpoint, 10, 20).optimizedXyz = [3, 0, 0]
  bottom.clicks.add(viewpoint, 30, 40)
  return { project, foot, line, viewpoint, bottom, top }
}

describe('Circle', () => {
  it('takes its radius and normal from what the user states', () => {
    const { bottom, top } = cylinderProject()
    expect(top.radius).toBe(3)
    expect(top.radiusIsKnown).toBe(true)
    expect(bottom.normal).toEqual([0, 1, 0])
    top.setNormalAlong('z')
    expect(top.normal).toEqual([0, 0, 1])
    top.setNormalAlong(null)
    expect(top.normal).toBeNull()
  })

  it('has one radius: a known one or a shared one', () => {
    const { bottom, top } = cylinderProject()
    top.setKnownRadius(2)
    expect(top.sameRadiusAs).toBeNull()
    top.setSameRadiusAs(bottom)
    expect(top.knownRadius).toBeNull()
    expect(() => bottom.setSameRadiusAs(top)).toThrow('its own radius')
    expect(() => bottom.setKnownRadius(0)).toThrow('positive')
  })

  it('shares with the owner of a radius, never with a circle that borrows one', () => {
    const { project, foot, bottom, top } = cylinderProject()
    const third = Circle.create('Third', foot)
    project.addCircle(third)
    third.setSameRadiusAs(top)
    expect(third.sameRadiusAs).toBe(bottom)
  })

  it('survives saving, also when the owner of a shared radius was added last', () => {
    const { project } = cylinderProject()
    const text = Serialization.serialize(project)
    const loaded = Serialization.deserialize(text)
    expect(Serialization.serialize(loaded)).toBe(text)
    const [bottom, top] = Array.from(loaded.circles)
    expect(top.sameRadiusAs).toBe(bottom)
    expect(bottom.normalAlong).toBe(Array.from(loaded.lines)[0])
    expect(bottom.center).toBe(Array.from(loaded.worldPoints)[0])
    expect(Array.from(bottom.clicks, c => [c.u, c.v, c.optimizedXyz])).toEqual([[10, 20, [3, 0, 0]], [30, 40, null]])
    expect(bottom.clicks.viewpoints).toEqual(Array.from(loaded.viewpoints))
  })
})

describe('a project with circles', () => {
  it('hands the radius to a circle that shared it when the owner goes', () => {
    const { project, foot, bottom, top } = cylinderProject()
    const third = Circle.create('Third', foot)
    third.setSameRadiusAs(bottom)
    project.addCircle(third)
    project.removeCircle(bottom)
    expect(top.knownRadius).toBe(3)
    expect(third.sameRadiusAs).toBe(top)
  })

  it('drops a circle that loses its center', () => {
    const { project, foot, top } = cylinderProject()
    project.removeWorldPoint(foot)
    expect(Array.from(project.circles)).toEqual([top])
  })

  it('frees the normal when its line goes and drops the clicks of an image that goes', () => {
    const { project, line, viewpoint, bottom } = cylinderProject()
    project.removeLine(line)
    project.removeViewpoint(viewpoint)
    expect(bottom.normalAlong).toBeNull()
    expect(bottom.clicks.size).toBe(0)
    expect(project.circles.size).toBe(2)
  })
})
