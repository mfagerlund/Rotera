/**
 * Direct accumulation of normal equations J^T J and J^T r.
 *
 * Key insight: We never materialize the full M×N Jacobian matrix.
 * Each provider knows its sparse dependency pattern (~10 variables),
 * so it contributes a ~10×10 block to J^T J directly.
 *
 * Complexity: O(M × k²) where k is max variables per residual (~10),
 * vs O(M × N²) for dense Jacobian approach.
 */

import { AnalyticalResidualProvider } from './types';

/**
 * Result of accumulating normal equations from all providers.
 */
export interface NormalEquations {
  /** Lower triangle of J^T J, row-major N×N (N = numVariables); the upper triangle stays zero */
  JtJ: Float64Array;

  /** -J^T r: negative gradient of cost function (descent direction) */
  negJtr: Float64Array;

  /** Sum of squared residuals: Σ r_i² */
  cost: number;

  /** Individual residual values (for debugging/validation) */
  residuals: Float64Array;

  /** Gradient of each residual, in the order of its provider's variableIndices */
  gradients: Float64Array[];
}

/**
 * Accumulates J^T J and J^T r directly from providers.
 * Never materializes the full Jacobian.
 *
 * For each provider with residual r and gradient g (length k):
 * - Contributes g[i] * g[j] to JtJ[vi, vj] for all i,j in variableIndices with vj <= vi
 * - Contributes g[i] * r to Jtr[vi] for all i in variableIndices
 *
 * @param variables Current variable values
 * @param providers Residual providers (one per residual)
 * @param numVariables Total number of variables (for matrix dimensions)
 * @returns Normal equations ready for solving
 */
export function accumulateNormalEquations(
  variables: Float64Array,
  providers: readonly AnalyticalResidualProvider[],
  numVariables: number
): NormalEquations {
  const m = providers.length;

  const JtJ = new Float64Array(numVariables * numVariables);
  const negJtr = new Float64Array(numVariables);
  const residuals = new Float64Array(m);
  const gradients: Float64Array[] = [];
  let cost = 0;

  for (let p = 0; p < m; p++) {
    const provider = providers[p];
    const r = provider.computeResidual(variables);
    const grad = provider.computeGradient(variables);
    const idx = provider.variableIndices;

    residuals[p] = r;
    gradients.push(grad);
    cost += r * r;

    for (let i = 0; i < idx.length; i++) {
      const vi = idx[i];
      if (vi < 0) continue; // Locked variable
      const gi = grad[i];

      // Each pair once, except a variable listed twice, whose cross terms both land on the diagonal
      for (let j = 0; j < idx.length; j++) {
        const vj = idx[j];
        if (vj < 0 || vj > vi) continue;
        JtJ[vi * numVariables + vj] += gi * grad[j];
      }

      // Accumulate into -J^T r (negative for descent direction)
      negJtr[vi] -= gi * r;
    }
  }

  return { JtJ, negJtr, cost, residuals, gradients };
}
