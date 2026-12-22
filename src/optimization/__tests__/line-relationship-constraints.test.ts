import { describe, it, expect } from '@jest/globals';
import * as vec3 from '../../utils/vec3';
import { Project } from '../../entities/project';
import { WorldPoint } from '../../entities/world-point';
import { Viewpoint } from '../../entities/viewpoint';
import { ImagePoint } from '../../entities/imagePoint';
import { Line } from '../../entities/line';
import { ParallelLinesConstraint } from '../../entities/constraints/parallel-lines-constraint';
import { PerpendicularLinesConstraint } from '../../entities/constraints/perpendicular-lines-constraint';
import { getConstraintPoints } from '../../entities/constraints';
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project';
import { projectPointToPixel } from '../analytical/project-point-plain';

type Vec3 = [number, number, number];

const IMAGE_SIZE = 1000;
const FOCAL_LENGTH = 1000;
const TRUE_P: Vec3 = [5, -5, 5];

/**
 * Two cameras see a 10x10x10 cube with four locked corners. The point P is seen by the first camera only, so
 * the images leave its distance from that camera open: only a constraint on the line from corner B to P
 * (direction [-1, -1, 1]) can settle it.
 */
function createScene() {
  const project = Project.create('Line relationships');

  const cameras = ([[0, 0, -20], [20, 0, -20]] as Vec3[]).map((position, i) => {
    const viewpoint = Viewpoint.create(`Camera${i + 1}`, `camera${i + 1}.jpg`, '', IMAGE_SIZE, IMAGE_SIZE, {
      focalLength: FOCAL_LENGTH,
      principalPointX: IMAGE_SIZE / 2,
      principalPointY: IMAGE_SIZE / 2,
    });
    project.addViewpoint(viewpoint);
    return { viewpoint, position };
  });

  const addPoint = (name: string, xyz: Vec3, locked: boolean, seenBy: typeof cameras) => {
    const point = WorldPoint.create(name, { lockedXyz: locked ? xyz : [null, null, null] });
    project.addWorldPoint(point);
    for (const { viewpoint, position } of seenBy) {
      const [u, v] = projectPointToPixel(xyz, position, [1, 0, 0, 0], {
        fx: FOCAL_LENGTH, fy: FOCAL_LENGTH, cx: IMAGE_SIZE / 2, cy: IMAGE_SIZE / 2,
        k1: 0, k2: 0, k3: 0, p1: 0, p2: 0,
      })!;
      const imagePoint = ImagePoint.create(point, viewpoint, u, v);
      project.addImagePoint(imagePoint);
      viewpoint.addImagePoint(imagePoint);
      point.addImagePoint(imagePoint);
    }
    return point;
  };

  const a = addPoint('A', [0, 0, 0], true, cameras);
  const b = addPoint('B', [10, 0, 0], true, cameras);
  const c = addPoint('C', [10, 10, 0], true, cameras);
  addPoint('D', [0, 10, 0], false, cameras);
  const e = addPoint('E', [0, 0, 10], true, cameras);
  const f = addPoint('F', [10, 0, 10], false, cameras);
  addPoint('G', [10, 10, 10], false, cameras);
  addPoint('H', [0, 10, 10], false, cameras);
  const p = addPoint('P', TRUE_P, false, [cameras[0]]);

  const addLine = (name: string, from: WorldPoint, to: WorldPoint) => {
    const line = Line.create(name, from, to);
    project.addLine(line);
    return line;
  };

  return {
    project,
    p,
    lineBP: addLine('BP', b, p),
    lineCE: addLine('CE', c, e), // direction [-1, -1, 1]: parallel to BP
    lineAF: addLine('AF', a, f), // direction [1, 0, 1]: perpendicular to BP
  };
}

type Scene = ReturnType<typeof createScene>;

const ADD_CONSTRAINT = {
  parallel: ({ project, lineBP, lineCE }: Scene) => {
    const constraint = ParallelLinesConstraint.create('BP parallel to CE', lineBP, lineCE);
    project.addConstraint(constraint);
    return constraint;
  },
  perpendicular: ({ project, lineBP, lineAF }: Scene) => {
    const constraint = PerpendicularLinesConstraint.create('BP perpendicular to AF', lineBP, lineAF);
    project.addConstraint(constraint);
    return constraint;
  },
};

describe('Parallel and perpendicular line constraints', () => {
  it('without a constraint the point seen by one camera ends up at the wrong depth', async () => {
    const { project, p } = createScene();
    await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS);

    expect(vec3.distance(p.optimizedXyz!, TRUE_P)).toBeGreaterThan(1);
  });

  it.each([
    { kind: 'parallel' as const, residualCount: 3 },
    { kind: 'perpendicular' as const, residualCount: 1 },
  ])('a $kind lines constraint puts it in the right place', async ({ kind, residualCount }) => {
    const scene = createScene();
    const constraint = ADD_CONSTRAINT[kind](scene);
    const result = await optimizeProject(scene.project, OPTIMIZE_PROJECT_DEFAULTS);

    expect(result.error).toBeNull();
    expect(result.rmsReprojectionError!).toBeLessThan(0.01);
    expect(vec3.distance(scene.p.optimizedXyz!, TRUE_P)).toBeLessThan(0.01);
    expect(constraint.lastResiduals).toHaveLength(residualCount);
    constraint.lastResiduals.forEach(r => expect(r).toBeCloseTo(0, 3));
  });

  // The partial solves leave out constraints on points they do not have; missing one makes the partial solve fail.
  it.each(['parallel' as const, 'perpendicular' as const])('a %s lines constraint reports the points of both lines', kind => {
    const scene = createScene();
    const { lineA, lineB } = ADD_CONSTRAINT[kind](scene);

    expect(getConstraintPoints([...scene.project.constraints][0]))
      .toEqual([lineA.pointA, lineA.pointB, lineB.pointA, lineB.pointB]);
  });
});
