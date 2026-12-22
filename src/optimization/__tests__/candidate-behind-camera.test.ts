/**
 * A candidate that leaves a point behind a camera that sees it is impossible, however low its residual.
 */
import { describe, it, expect } from '@jest/globals';
import { Project } from '../../entities/project';
import { WorldPoint } from '../../entities/world-point';
import { Viewpoint } from '../../entities/viewpoint';
import { ImagePoint } from '../../entities/imagePoint';
import { testAllCandidates } from '../optimize-project/candidate-testing';
import { OPTIMIZE_PROJECT_DEFAULTS, type OptimizeProjectOptions, type OptimizeProjectResult } from '../optimize-project';

interface Outcome {
  residual: number;
  probeDepth: number;
  fullDepth: number;
}

/** One camera with one click gives three candidates, one per seed; each ends as `outcomes` says. */
async function pick(outcomes: Outcome[]) {
  const project = Project.create('Behind');
  const point = WorldPoint.create('P', { lockedXyz: [null, null, null] });
  const camera = Viewpoint.create('C', 'c.jpg', '', 1000, 1000, { position: [0, 0, 0], rotation: [1, 0, 0, 0] });
  const click = ImagePoint.create(point, camera, 500, 500);
  project.addWorldPoint(point);
  project.addViewpoint(camera);
  project.addImagePoint(click);
  camera.addImagePoint(click);
  point.addImagePoint(click);

  const seeds: (number | undefined)[] = [];
  const solve = async (_: Project, options: OptimizeProjectOptions): Promise<OptimizeProjectResult> => {
    if (!seeds.includes(options._seed)) seeds.push(options._seed);
    const { residual, probeDepth, fullDepth } = outcomes[seeds.indexOf(options._seed)];
    point.optimizedXyz = [0, 0, options._isProbe ? probeDepth : fullDepth];
    return { converged: true, iterations: 1, residual, error: null, rmsReprojectionError: residual } as OptimizeProjectResult;
  };
  const result = await testAllCandidates(project, OPTIMIZE_PROJECT_DEFAULTS, solve);
  return { residual: result?.residual, depth: point.optimizedXyz?.[2] };
}

describe('Candidates with a point behind a camera', () => {
  it('lose to a possible candidate with a higher residual, and do not stop the search', async () => {
    expect(await pick([
      { residual: 0.1, probeDepth: -4, fullDepth: -4 },
      { residual: 30, probeDepth: 5, fullDepth: 5 },
      { residual: 20, probeDepth: 6, fullDepth: 6 },
    ])).toEqual({ residual: 20, depth: 6 });
  });

  it('are replaced by the next best when only the full solve ends that way', async () => {
    expect(await pick([
      { residual: 20, probeDepth: 5, fullDepth: -4 },
      { residual: 40, probeDepth: 6, fullDepth: 6 },
      { residual: 30, probeDepth: 7, fullDepth: 7 },
    ])).toEqual({ residual: 30, depth: 7 });
  });
});
