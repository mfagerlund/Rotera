/**
 * Analytical Levenberg-Marquardt Solver
 *
 * Solves nonlinear least squares using analytical gradients.
 * The Jacobian is computed by accumulating J^T J and J^T r directly
 * from analytical providers, avoiding materialization of the full J matrix.
 */

import type { AnalyticalResidualProvider } from './analytical/types';
import { accumulateNormalEquations, type NormalEquations } from './analytical/accumulate-normal-equations';
import { DampedCholesky } from './analytical/damped-cholesky';

/**
 * Options for nonlinear least squares solver.
 */
export interface NonlinearLeastSquaresOptions {
  maxIterations?: number;
  costTolerance?: number;
  paramTolerance?: number;
  gradientTolerance?: number;
  initialDamping?: number;
  dampingIncreaseFactor?: number;
  dampingDecreaseFactor?: number;
  verbose?: boolean;
}

/**
 * Result from nonlinear least squares solver.
 */
export interface NonlinearLeastSquaresResult {
  success: boolean;
  iterations: number;
  finalCost: number;
  convergenceReason: string;
  computationTime: number;
}

/**
 * Extended result that includes diagnostic information.
 */
export interface TransparentLMResult extends NonlinearLeastSquaresResult {
  /** Final residual values */
  residualValues: number[];
  /** Final variable values */
  variableValues: number[];
}

/**
 * Options for analytical LM solver.
 */
export interface TransparentLMOptions extends NonlinearLeastSquaresOptions {
  /**
   * Analytical providers that compute residuals and gradients.
   * Required for solving.
   */
  analyticalProviders: AnalyticalResidualProvider[];

  /**
   * Quaternion variable indices for renormalization after each step.
   * Each entry is [w, x, y, z] indices into the variables array.
   * -1 indicates a locked component (skip renormalization for that quaternion).
   *
   * Quaternion renormalization prevents numerical drift from causing
   * the quaternion magnitude to diverge from 1, which can lead to
   * convergence to reflected local minima.
   */
  quaternionIndices?: ReadonlyArray<readonly [number, number, number, number]>;
}

/** Range of the adaptive damping factor lambda. */
const MIN_DAMPING = 1e-10;
const MAX_DAMPING = 1e10;
/** A cost that falls by less than this share over this many iterations has stopped falling. */
const CREEP_ITERATIONS = 50;
const CREEP_TOLERANCE = 1e-3;

/** Largest acceleration, relative to the straight step, that is still trusted (Transtrum & Sethna's alpha). */
const MAX_ACCELERATION_RATIO = 0.75;

const norm = (vector: Float64Array): number => Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));

/** Fewer points behind a camera comes first, then the lower cost. */
const isBetter = (cost: number, behind: number, otherCost: number, otherBehind: number): boolean =>
  behind < otherBehind || (behind === otherBehind && cost < otherCost);

/**
 * Compute cost (sum of squared residuals) from analytical providers.
 */
function computeCostFromProviders(
  variables: Float64Array,
  providers: readonly AnalyticalResidualProvider[]
): number {
  let cost = 0;
  for (const provider of providers) {
    const r = provider.computeResidual(variables);
    cost += r * r;
  }
  return cost;
}

/**
 * Analytical Levenberg-Marquardt solver.
 *
 * Solves nonlinear least squares using analytical gradients computed
 * by the provided AnalyticalResidualProviders.
 *
 * @param initialValues - Initial variable values
 * @param options - Solver options including analyticalProviders (required)
 */
export function transparentLM(
  initialValues: Float64Array,
  options: TransparentLMOptions
): TransparentLMResult {
  const {
    maxIterations = 500,
    costTolerance = 1e-6,
    paramTolerance = 1e-6,
    gradientTolerance = 1e-6,
    initialDamping = 1e-3,
    dampingIncreaseFactor = 3,
    dampingDecreaseFactor = 10,
    verbose = false,
    analyticalProviders,
    quaternionIndices,
  } = options;

  if (!analyticalProviders || analyticalProviders.length === 0) {
    throw new Error('analyticalProviders is required and must not be empty');
  }

  const numVariables = initialValues.length;
  const startTime = performance.now();

  // Copy initial values to working array
  const variables = new Float64Array(initialValues);
  const oldValues = new Float64Array(numVariables);
  const delta = new Float64Array(numVariables);
  const linearSolver = new DampedCholesky(numVariables);

  // Validate analytical providers have valid variable indices
  for (let i = 0; i < analyticalProviders.length; i++) {
    const provider = analyticalProviders[i];
    for (const idx of provider.variableIndices) {
      if (idx >= numVariables) {
        throw new Error(
          `Provider ${i} has variableIndex ${idx} but only ${numVariables} variables exist. ` +
            `This indicates a mismatch between the analytical layout and variables.`
        );
      }
    }
  }

  const acceleration = new Float64Array(numVariables);
  const accelerationRhs = new Float64Array(numVariables);

  /**
   * Geodesic acceleration (Transtrum & Sethna 2012): the second-order part of the step along delta.
   * A camera moving away while its focal length grows changes the image very little, so the cost has
   * long curved valleys. A straight step leaves the valley floor at once and is cut to a crawl;
   * bending the step along the floor keeps it long. False when the acceleration is so large that the
   * second-order picture does not hold over this step.
   */
  const computeAcceleration = (normalEqs: NormalEquations, lambda: number): boolean => {
    const h = 0.1;
    const ahead = oldValues.map((value, j) => value + h * delta[j]);
    const behind = oldValues.map((value, j) => value - h * delta[j]);
    accelerationRhs.fill(0);
    analyticalProviders.forEach((provider, p) => {
      const curvature = (provider.computeResidual(ahead) - 2 * normalEqs.residuals[p] + provider.computeResidual(behind)) / (h * h);
      provider.variableIndices.forEach((index, k) => {
        if (index >= 0) accelerationRhs[index] -= normalEqs.gradients[p][k] * curvature;
      });
    });
    return linearSolver.solve(normalEqs.JtJ, lambda, accelerationRhs, acceleration)
      && 2 * norm(acceleration) <= MAX_ACCELERATION_RATIO * norm(delta);
  };

  /**
   * Renormalize quaternions to unit length.
   * Prevents numerical drift from accumulating over iterations.
   */
  const renormalizeQuaternions = (vars: Float64Array): void => {
    if (!quaternionIndices) return;

    for (const [wIdx, xIdx, yIdx, zIdx] of quaternionIndices) {
      // Skip if any component is locked (-1)
      if (wIdx < 0 || xIdx < 0 || yIdx < 0 || zIdx < 0) continue;

      // Get current quaternion values
      const w = vars[wIdx];
      const x = vars[xIdx];
      const y = vars[yIdx];
      const z = vars[zIdx];

      // Compute magnitude
      const mag = Math.sqrt(w * w + x * x + y * y + z * z);
      if (mag < 1e-10) continue; // Avoid division by zero

      // Normalize
      const invMag = 1.0 / mag;
      vars[wIdx] = w * invMag;
      vars[xIdx] = x * invMag;
      vars[yIdx] = y * invMag;
      vars[zIdx] = z * invMag;
    }
  };

  const clicks = analyticalProviders.filter(provider => provider.isBehindCamera);
  const countBehind = (vars: Float64Array): number => clicks.filter(click => click.isBehindCamera!(vars)).length;

  let pointsBehind = countBehind(variables);
  let prevCost = Infinity;
  const costs: number[] = [];
  let lambda = Math.max(initialDamping, MIN_DAMPING);
  let converged = false;
  let convergenceReason = 'Max iterations reached';
  let iterations = 0;
  let cost = 0;

  for (let iter = 0; iter < maxIterations; iter++) {
    iterations = iter;

    // Compute normal equations from analytical providers
    const normalEqs = accumulateNormalEquations(
      variables,
      analyticalProviders,
      numVariables
    );
    const JtJ = normalEqs.JtJ;
    const negJtr = normalEqs.negJtr;
    cost = normalEqs.cost;

    // Gradient norm: ||J^T r|| = ||negJtr|| (since negJtr = -J^T r)
    const gradientNorm = norm(negJtr);

    if (verbose && iter % 10 === 0) {
      console.log(`[AnalyticalLM] iter=${iter}, cost=${cost.toFixed(6)}, ||grad||=${gradientNorm.toExponential(2)}, lambda=${lambda.toExponential(2)}`);
    }

    // Check gradient tolerance
    if (gradientNorm < gradientTolerance) {
      converged = true;
      convergenceReason = 'Gradient tolerance reached';
      break;
    }

    // Check cost tolerance, relative to the cost above 1: a point whose clicks fit best infinitely far
    // away moves outwards forever, gaining less and less
    if (Math.abs(prevCost - cost) < costTolerance * Math.max(cost, 1)) {
      converged = true;
      convergenceReason = 'Cost tolerance reached';
      break;
    }

    // Such a point can also creep: every step gains more than that, and all of them together next to nothing
    costs.push(cost);
    if (iter >= CREEP_ITERATIONS && costs[iter - CREEP_ITERATIONS] - cost < CREEP_TOLERANCE * Math.max(cost, 1)) {
      converged = true;
      convergenceReason = 'Cost creeps';
      break;
    }

    // Inner loop for damping adjustment
    // Damping rises until a step lowers the cost or the step becomes negligible. Good steps
    // take lambda down to MIN_DAMPING, so a fixed number of tries would give up while lambda
    // is still too small to matter, far from any optimum.
    // It rises in small steps: in a curved valley the longest step that still lowers the cost is
    // the one to take, and rising tenfold can cut it to a tenth, every iteration.
    let accepted = false;
    let dampingExhausted = false;

    const raiseDamping = (): void => {
      dampingExhausted = lambda >= MAX_DAMPING;
      lambda = Math.min(lambda * dampingIncreaseFactor, MAX_DAMPING);
    };

    while (!accepted && !dampingExhausted) {
      if (!linearSolver.solve(JtJ, lambda, negJtr, delta)) {
        // Too little damping for this matrix: no step to try
        raiseDamping();
        continue;
      }

      // Check step size
      const deltaNorm = norm(delta);
      if (deltaNorm < paramTolerance) {
        converged = true;
        convergenceReason = 'Parameter tolerance reached';
        break;
      }

      // Save old values and apply step
      oldValues.set(variables);
      for (let j = 0; j < numVariables; j++) {
        variables[j] = oldValues[j] + delta[j];
      }

      // Compute new cost, and take the bent step when it ends lower
      let newCost = computeCostFromProviders(variables, analyticalProviders);
      let newPointsBehind = countBehind(variables);
      if (computeAcceleration(normalEqs, lambda)) {
        const bent = variables.map((value, j) => value + acceleration[j] / 2);
        const bentCost = computeCostFromProviders(bent, analyticalProviders);
        const bentPointsBehind = countBehind(bent);
        if (isBetter(bentCost, bentPointsBehind, newCost, newPointsBehind)) {
          variables.set(bent);
          newCost = bentCost;
          newPointsBehind = bentPointsBehind;
        }
      }

      if (isBetter(newCost, newPointsBehind, cost, pointsBehind)) {
        pointsBehind = newPointsBehind;
        // Accept step, decrease damping
        lambda = Math.max(lambda / dampingDecreaseFactor, MIN_DAMPING);
        accepted = true;
      } else {
        // Reject step, restore values and increase damping
        variables.set(oldValues);
        raiseDamping();
      }
    }

    if (converged) break;

    if (!accepted) {
      convergenceReason = 'Damping adjustment failed';
      break;
    }

    // Renormalize quaternions after accepted step to prevent numerical drift
    renormalizeQuaternions(variables);

    prevCost = cost;
  }

  const residualValues = analyticalProviders.map(p => p.computeResidual(variables));
  const finalCost = residualValues.reduce((sum, value) => sum + value * value, 0);

  const computationTime = performance.now() - startTime;

  if (verbose) {
    console.log(`[AnalyticalLM] ${converged ? 'Converged' : 'Did not converge'}: ${convergenceReason}`);
    console.log(`[AnalyticalLM] ${iterations} iterations, final cost ${finalCost.toFixed(4)}`);
  }

  return {
    success: converged,
    iterations,
    finalCost,
    convergenceReason,
    computationTime,
    residualValues,
    variableValues: Array.from(variables),
  };
}

