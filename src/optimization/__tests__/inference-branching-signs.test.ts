import { describe, it, expect } from '@jest/globals'
import { Project } from '../../entities/project'
import { WorldPoint } from '../../entities/world-point'
import { Line } from '../../entities/line'
import { generateAllInferenceBranches } from '../inference-branching'

function build(lockTipY: number | null): { project: Project; tip: WorldPoint } {
  const project = Project.create('Signs')
  const origin = WorldPoint.create('O', { lockedXyz: [0, 0, 0] })
  const tip = WorldPoint.create('T', { lockedXyz: [null, lockTipY, null] })
  project.addWorldPoint(origin)
  project.addWorldPoint(tip)
  project.addLine(Line.create('OT', origin, tip, { direction: 'y', targetLength: 10 }))
  return { project, tip }
}

describe('inference branching signs', () => {
  it('offers both signs of an unlocked axis-aligned length', () => {
    const { project, tip } = build(null)
    const ys = generateAllInferenceBranches(project).map(b => b.coordinates.get(tip)![1]).sort((a, b) => a! - b!)
    expect(ys).toEqual([-10, 10])
  })

  it('rejects the branch that contradicts a signed lock', () => {
    const { project, tip } = build(10)
    const ys = generateAllInferenceBranches(project).map(b => b.coordinates.get(tip)![1])
    expect(ys).toEqual([10])
  })
})
