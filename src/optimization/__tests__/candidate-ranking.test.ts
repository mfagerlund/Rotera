import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { testAllCandidates } from '../optimize-project/candidate-testing'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import type { OptimizeProjectResult } from '../optimize-project'

describe('testAllCandidates', () => {
  it('ranks a probe that diverged by its full solve, not by the partial state it fell back to', async () => {
    const project = Project.create('P')
    for (const name of ['A', 'B']) project.addViewpoint(Viewpoint.create(name, `${name}.png`, '', 1000, 800))
    const empty = await optimizeProject(Project.create('Empty'), OPTIMIZE_PROJECT_DEFAULTS)
    let probes = 0
    let final: number | undefined
    // The second starting guess is the honest one
    const seeds = new Set<number | undefined>()
    await testAllCandidates(project, OPTIMIZE_PROJECT_DEFAULTS, async (_, options): Promise<OptimizeProjectResult> => {
      probes++
      final = options._seed
      seeds.add(final)
      return final === [...seeds][1]
        ? { ...empty, residual: 20, rmsReprojectionError: 9 }
        : { ...empty, residual: 5, divergedResidual: 900, rmsReprojectionError: 9 }
    })
    expect(probes).toBeGreaterThan(2)
    expect(final).toBe([...seeds][1])
  })
})
