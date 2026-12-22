import type { AnalyticalResidualProvider } from '../types';
import { unit_vector_residual_grad } from '../../residuals/gradients/unit-vector-gradient';

/** Holds a free direction vector at unit length, so that its length does not drift. */
export function createUnitVectorProvider(indices: readonly [number, number, number]): AnalyticalResidualProvider {
  const evaluate = (variables: Float64Array) =>
    unit_vector_residual_grad({ x: variables[indices[0]], y: variables[indices[1]], z: variables[indices[2]] });
  return {
    variableIndices: indices,
    computeResidual: variables => evaluate(variables).value,
    computeGradient: variables => {
      const { dn } = evaluate(variables);
      return Float64Array.of(dn.x, dn.y, dn.z);
    },
  };
}
