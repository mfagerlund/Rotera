import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { testAllCandidates } from '../optimize-project/candidate-testing'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { ImagePoint } from '../../entities/imagePoint'
import { Line } from '../../entities/line'
import { WorldPoint } from '../../entities/world-point'
import type { OptimizeProjectOptions, OptimizeProjectResult } from '../optimize-project'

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

  describe('with a camera pair', () => {
    /** Two images sharing eight clicked points */
    function pairProject(): Project {
      const project = Project.create('Pair')
      const cameras = ['A', 'B'].map(name => Viewpoint.create(name, `${name}.png`, '', 1000, 800))
      cameras.forEach(camera => project.addViewpoint(camera))
      for (let i = 0; i < 8; i++) {
        const point = WorldPoint.create(`P${i}`)
        project.addWorldPoint(point)
        for (const camera of cameras) {
          const click = ImagePoint.create(point, camera, 100 + 90 * i, 100 + 70 * ((i * 3) % 8))
          project.addImagePoint(click)
          camera.addImagePoint(click)
          point.addImagePoint(click)
        }
      }
      return project
    }

    /** The options of every solve made when all starts end with the same residual and this RMS */
    async function solvesEndingAt(project: Project, rmsReprojectionError: number): Promise<OptimizeProjectOptions[]> {
      const empty = await optimizeProject(Project.create('Empty'), OPTIMIZE_PROJECT_DEFAULTS)
      const solves: OptimizeProjectOptions[] = []
      await testAllCandidates(project, OPTIMIZE_PROJECT_DEFAULTS, async (_, options): Promise<OptimizeProjectResult> => {
        solves.push(options)
        return { ...empty, residual: 29, rmsReprojectionError }
      })
      return solves
    }

    it('stops once two starts agree on an error that clicks a little off explain', async () => {
      // Two probes and the full solve
      expect(await solvesEndingAt(pairProject(), 2.1)).toHaveLength(3)
    })

    it('goes on to far starts when the agreed error is larger', async () => {
      expect((await solvesEndingAt(pairProject(), 4)).some(options => options._perturbCameras)).toBe(true)
    })

    it('tries both alignments only where the scene has an axis direction', async () => {
      const project = pairProject()
      expect((await solvesEndingAt(project, 4)).some(options => options._alignmentSign === 'negative')).toBe(false)
      const [a, b] = project.worldPoints
      project.addLine(Line.create('L', a as WorldPoint, b as WorldPoint, { direction: 'x' }))
      expect((await solvesEndingAt(project, 4)).some(options => options._alignmentSign === 'negative')).toBe(true)
    })

    it.each([
      ['settle the scene', [0, 0, 5], false],
      ['are on one line', [9, 0, 0], true],
    ] as const)('with an axis line and three known points that %s', async (_, third, triesBoth) => {
      const project = pairProject()
      const [a, b, c] = Array.from(project.worldPoints) as WorldPoint[]
      a.lockedXyz = [0, 0, 0]
      b.lockedXyz = [4, 0, 0]
      c.lockedXyz = [...third]
      project.addLine(Line.create('L', a, b, { direction: 'x' }))
      expect((await solvesEndingAt(project, 4)).some(options => options._alignmentSign === 'negative')).toBe(triesBoth)
    })
  })
})
