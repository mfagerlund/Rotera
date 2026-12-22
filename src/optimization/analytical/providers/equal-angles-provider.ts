/**
 * Equal Angles Provider
 *
 * Creates residual providers for equal angles constraint.
 * For N angle triplets, creates N-1 residuals: angle[i] - angle[i+1]
 */

import { AnalyticalResidualProvider } from '../types';
import { angle_residual, angle_residual_grad } from '../../residuals/gradients/angle-gradient';

type Point3D = { x: number; y: number; z: number };

const ZERO: Point3D = { x: 0, y: 0, z: 0 };

/**
 * Gradient of the angle at the vertex. It is undefined for collinear or coincident points (angle 0 or
 * pi, where the generated code divides by zero), so those contribute nothing.
 */
function angleGradient(
  pointA: Point3D,
  vertex: Point3D,
  pointC: Point3D
): { dpointA: Point3D; dvertex: Point3D; dpointC: Point3D } {
  const result = angle_residual_grad(pointA, vertex, pointC, 0);
  return Math.sin(result.value) > 1e-10 ? result : { dpointA: ZERO, dvertex: ZERO, dpointC: ZERO };
}

interface AngleTripletInfo {
  pointAIndices: readonly [number, number, number];
  vertexIndices: readonly [number, number, number];
  pointCIndices: readonly [number, number, number];
  getPointA: (variables: Float64Array) => Point3D;
  getVertex: (variables: Float64Array) => Point3D;
  getPointC: (variables: Float64Array) => Point3D;
}

/**
 * Creates providers for equal angles constraint.
 * For N angle triplets, creates N-1 residuals representing angle[i] - angle[i+1].
 *
 * @param triplets Array of angle triplet info (indices and getters)
 * @returns Array of providers (one for each consecutive triplet difference)
 */
export function createEqualAnglesProviders(
  triplets: AngleTripletInfo[]
): AnalyticalResidualProvider[] {
  if (triplets.length < 2) {
    return [];
  }

  const providers: AnalyticalResidualProvider[] = [];

  // Create a residual for each consecutive pair: angle[i] - angle[i+1]
  for (let i = 0; i < triplets.length - 1; i++) {
    const triplet1 = triplets[i];
    const triplet2 = triplets[i + 1];

    // Build active indices for both triplets
    const activeIndices: number[] = [];
    const indexMap = new Map<number, number>(); // global index -> local index

    const addIndex = (idx: number) => {
      if (idx >= 0 && !indexMap.has(idx)) {
        indexMap.set(idx, activeIndices.length);
        activeIndices.push(idx);
      }
    };

    // Add indices from triplet 1
    for (let j = 0; j < 3; j++) {
      addIndex(triplet1.pointAIndices[j]);
      addIndex(triplet1.vertexIndices[j]);
      addIndex(triplet1.pointCIndices[j]);
    }
    // Add indices from triplet 2
    for (let j = 0; j < 3; j++) {
      addIndex(triplet2.pointAIndices[j]);
      addIndex(triplet2.vertexIndices[j]);
      addIndex(triplet2.pointCIndices[j]);
    }

    // Create maps for gradient assignment
    const pA1Map = triplet1.pointAIndices.map(idx => idx >= 0 ? indexMap.get(idx)! : -1);
    const v1Map = triplet1.vertexIndices.map(idx => idx >= 0 ? indexMap.get(idx)! : -1);
    const pC1Map = triplet1.pointCIndices.map(idx => idx >= 0 ? indexMap.get(idx)! : -1);
    const pA2Map = triplet2.pointAIndices.map(idx => idx >= 0 ? indexMap.get(idx)! : -1);
    const v2Map = triplet2.vertexIndices.map(idx => idx >= 0 ? indexMap.get(idx)! : -1);
    const pC2Map = triplet2.pointCIndices.map(idx => idx >= 0 ? indexMap.get(idx)! : -1);

    providers.push({
      variableIndices: activeIndices,

      computeResidual(variables: Float64Array): number {
        const pA1 = triplet1.getPointA(variables);
        const v1 = triplet1.getVertex(variables);
        const pC1 = triplet1.getPointC(variables);
        const pA2 = triplet2.getPointA(variables);
        const v2 = triplet2.getVertex(variables);
        const pC2 = triplet2.getPointC(variables);

        return angle_residual(pA1, v1, pC1, 0) - angle_residual(pA2, v2, pC2, 0);
      },

      computeGradient(variables: Float64Array): Float64Array {
        const pA1 = triplet1.getPointA(variables);
        const v1 = triplet1.getVertex(variables);
        const pC1 = triplet1.getPointC(variables);
        const pA2 = triplet2.getPointA(variables);
        const v2 = triplet2.getVertex(variables);
        const pC2 = triplet2.getPointC(variables);

        const { dpointA: dpA1, dvertex: dv1, dpointC: dpC1 } = angleGradient(pA1, v1, pC1);
        const { dpointA: dpA2, dvertex: dv2, dpointC: dpC2 } = angleGradient(pA2, v2, pC2);

        const grad = new Float64Array(activeIndices.length);

        // Gradient of angle1 (positive contribution)
        if (pA1Map[0] >= 0) grad[pA1Map[0]] += dpA1.x;
        if (pA1Map[1] >= 0) grad[pA1Map[1]] += dpA1.y;
        if (pA1Map[2] >= 0) grad[pA1Map[2]] += dpA1.z;
        if (v1Map[0] >= 0) grad[v1Map[0]] += dv1.x;
        if (v1Map[1] >= 0) grad[v1Map[1]] += dv1.y;
        if (v1Map[2] >= 0) grad[v1Map[2]] += dv1.z;
        if (pC1Map[0] >= 0) grad[pC1Map[0]] += dpC1.x;
        if (pC1Map[1] >= 0) grad[pC1Map[1]] += dpC1.y;
        if (pC1Map[2] >= 0) grad[pC1Map[2]] += dpC1.z;

        // Gradient of -angle2 (negative contribution)
        if (pA2Map[0] >= 0) grad[pA2Map[0]] -= dpA2.x;
        if (pA2Map[1] >= 0) grad[pA2Map[1]] -= dpA2.y;
        if (pA2Map[2] >= 0) grad[pA2Map[2]] -= dpA2.z;
        if (v2Map[0] >= 0) grad[v2Map[0]] -= dv2.x;
        if (v2Map[1] >= 0) grad[v2Map[1]] -= dv2.y;
        if (v2Map[2] >= 0) grad[v2Map[2]] -= dv2.z;
        if (pC2Map[0] >= 0) grad[pC2Map[0]] -= dpC2.x;
        if (pC2Map[1] >= 0) grad[pC2Map[1]] -= dpC2.y;
        if (pC2Map[2] >= 0) grad[pC2Map[2]] -= dpC2.z;

        return grad;
      },
    });
  }

  return providers;
}
