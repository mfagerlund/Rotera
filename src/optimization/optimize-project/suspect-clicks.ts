/**
 * Finds clicks that disagree with the rest of a solved project.
 *
 * A least-squares solve spreads one bad click over its neighbours, so the residual alone does not single
 * it out. Linearized at the solution, the cost drop from leaving out click i is r^T (I - H)^-1 r, with r
 * its residual and H = J_i (J^T J)^-1 J_i^T; (I - H)^-1 r estimates how far off the click itself is.
 * One factorization therefore tests every click, without any trial solve and without touching the project.
 */

import { ImagePoint } from '../../entities/imagePoint';
import type { ConstraintSystem } from '../constraint-system';
import type { AnalyticalResidualProvider } from '../analytical/types';
import { accumulateNormalEquations } from '../analytical/accumulate-normal-equations';
import { DampedCholesky } from '../analytical/damped-cholesky';

/** Chance of naming any click in a project whose errors are plain noise. */
const FALSE_ALARM_RATE = 0.01;
/** Clicks closer than this to where the rest of the project puts them are not worth re-clicking. */
const MIN_CLICK_ERROR_PX = 2;
/** Directions in which the rest of the project checks a click by less than this share are not testable. */
const MIN_REDUNDANCY = 0.05;
/** Another click on the same point that explains this share of the drop cannot be told apart. */
const SAME_DROP_RATIO = 0.9;
const MAX_ROUNDS = 3;
/** Only keeps undetermined directions finite; far below the curvature of anything a click can see. */
const DAMPING = 1e-6;

interface ClickTest {
  imagePoint: ImagePoint;
  costDrop: number;
  clickError: number;
}

/**
 * @param system The system of the final solve, its entities at the solution
 * @returns The suspect clicks, strongest first. Two clicks on one point that explain the error equally
 *          well are both returned.
 */
export function findSuspectClicks(system: ConstraintSystem): ImagePoint[] {
  const { providers, layout } = system.buildAnalyticalProviders();
  const suspects: ImagePoint[] = [];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const kept = providers.filter(p => !suspects.includes(p.owner?.entity as ImagePoint));
    const { tests, cost } = testClicks(kept, layout.initialValues);
    const degreesOfFreedom = kept.length - layout.numVariables - 2;
    if (tests.length === 0 || degreesOfFreedom <= 0) break;

    const best = tests.reduce((a, b) => (b.costDrop > a.costDrop ? b : a));
    // Tail of the F(2, dof) distribution, times the number of clicks tried
    const chance = tests.length * Math.pow(Math.max(0, 1 - best.costDrop / cost), degreesOfFreedom / 2);
    if (chance > FALSE_ALARM_RATE || best.clickError < MIN_CLICK_ERROR_PX) break;

    suspects.push(
      ...tests
        .filter(t => t.imagePoint.worldPoint === best.imagePoint.worldPoint && t.costDrop >= SAME_DROP_RATIO * best.costDrop)
        .map(t => t.imagePoint)
    );
  }
  return suspects;
}

function testClicks(
  providers: readonly AnalyticalResidualProvider[],
  variables: Float64Array
): { tests: ClickTest[]; cost: number } {
  const n = variables.length;
  const { JtJ, negJtr, residuals } = accumulateNormalEquations(variables, providers, n);
  const solver = new DampedCholesky(n);
  const step = new Float64Array(n);
  if (n === 0 || !solver.solve(JtJ, DAMPING, negJtr, step)) return { tests: [], cost: 0 };

  // Residuals after the step: the solution moves once an earlier suspect is left out
  let cost = 0;
  const rows = new Map<ImagePoint, { gradient: Float64Array; residual: number }[]>();
  providers.forEach((provider, p) => {
    const gradient = new Float64Array(n);
    const values = provider.computeGradient(variables);
    provider.variableIndices.forEach((v, i) => { if (v >= 0) gradient[v] += values[i]; });
    const residual = residuals[p] + dot(gradient, step);
    cost += residual * residual;
    const entity = provider.owner?.entity;
    if (entity instanceof ImagePoint) {
      const own = rows.get(entity) ?? [];
      own.push({ gradient, residual });
      rows.set(entity, own);
    }
  });

  const tests: ClickTest[] = [];
  const solved = new Float64Array(n);
  for (const [imagePoint, [u, v]] of rows) {
    solver.solve(JtJ, DAMPING, u.gradient, solved);
    const a = 1 - dot(u.gradient, solved);
    const b = -dot(v.gradient, solved);
    solver.solve(JtJ, DAMPING, v.gradient, solved);
    const d = 1 - dot(v.gradient, solved);

    // Eigenvectors of I - H are the directions the rest of the project checks, its eigenvalues how well
    const angle = 0.5 * Math.atan2(2 * b, a - d);
    let costDrop = 0;
    let squaredError = 0;
    for (const [x, y] of [[Math.cos(angle), Math.sin(angle)], [-Math.sin(angle), Math.cos(angle)]]) {
      const redundancy = a * x * x + 2 * b * x * y + d * y * y;
      if (redundancy < MIN_REDUNDANCY) continue;
      const along = x * u.residual + y * v.residual;
      costDrop += (along * along) / redundancy;
      squaredError += (along / redundancy) ** 2;
    }
    tests.push({ imagePoint, costDrop, clickError: Math.sqrt(squaredError) });
  }
  return { tests, cost };
}

function dot(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
