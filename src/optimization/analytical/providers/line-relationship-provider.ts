/**
 * Line Relationship Providers
 *
 * Residuals between the directions of two lines: parallel (three components of the cross product of the
 * directions) and perpendicular (their dot product). Both are divided by the line lengths, so they are the
 * sine and cosine of the angle between the lines, whatever the size of the scene. Lines pointing in
 * opposite directions are parallel.
 */

import { AnalyticalResidualProvider } from '../types';
import { parallel_lines_x, parallel_lines_x_grad } from '../../residuals/gradients/parallel-lines-x-gradient';
import { parallel_lines_y, parallel_lines_y_grad } from '../../residuals/gradients/parallel-lines-y-gradient';
import { parallel_lines_z, parallel_lines_z_grad } from '../../residuals/gradients/parallel-lines-z-gradient';
import { perpendicular_lines, perpendicular_lines_grad } from '../../residuals/gradients/perpendicular-lines-gradient';
import type { Point3D } from '../../residuals/gradients/gradient-types';

/** The residuals are undefined for a line shorter than this, so such a line contributes nothing. */
const MIN_LINE_LENGTH = 1e-10;

interface LineEndpointInfo {
  indices: readonly [number, number, number];
  getPosition: (variables: Float64Array) => Point3D;
}

/** The end points of the two lines, line A first. The lines may share a point. */
type LinePairEndpoints = readonly [LineEndpointInfo, LineEndpointInfo, LineEndpointInfo, LineEndpointInfo];

type LinePairValue = (pA: Point3D, pB: Point3D, pC: Point3D, pD: Point3D, scale: number) => number;
type LinePairGradient = (pA: Point3D, pB: Point3D, pC: Point3D, pD: Point3D, scale: number) => {
  dpA: Point3D;
  dpB: Point3D;
  dpC: Point3D;
  dpD: Point3D;
};

function hasLength(p: Point3D, q: Point3D): boolean {
  return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > MIN_LINE_LENGTH;
}

function createLinePairProvider(
  endpoints: LinePairEndpoints,
  scale: number,
  valueOf: LinePairValue,
  gradientOf: LinePairGradient
): AnalyticalResidualProvider {
  const variableIndices = [...new Set(endpoints.flatMap(e => [...e.indices]).filter(i => i >= 0))];
  const slots = endpoints.map(e => e.indices.map(i => variableIndices.indexOf(i)));

  const positionsAt = (variables: Float64Array) => {
    const [pA, pB, pC, pD] = endpoints.map(e => e.getPosition(variables));
    return hasLength(pA, pB) && hasLength(pC, pD) ? ([pA, pB, pC, pD] as const) : null;
  };

  return {
    variableIndices,

    computeResidual(variables: Float64Array): number {
      const positions = positionsAt(variables);
      return positions ? valueOf(...positions, scale) : 0;
    },

    computeGradient(variables: Float64Array): Float64Array {
      const gradient = new Float64Array(variableIndices.length);
      const positions = positionsAt(variables);
      if (!positions) return gradient;

      const { dpA, dpB, dpC, dpD } = gradientOf(...positions, scale);
      [dpA, dpB, dpC, dpD].forEach((d, endpoint) => {
        const [x, y, z] = slots[endpoint];
        if (x >= 0) gradient[x] += d.x;
        if (y >= 0) gradient[y] += d.y;
        if (z >= 0) gradient[z] += d.z;
      });
      return gradient;
    },
  };
}

export function createParallelLinesProviders(
  endpoints: LinePairEndpoints,
  scale: number
): AnalyticalResidualProvider[] {
  return [
    createLinePairProvider(endpoints, scale, parallel_lines_x, parallel_lines_x_grad),
    createLinePairProvider(endpoints, scale, parallel_lines_y, parallel_lines_y_grad),
    createLinePairProvider(endpoints, scale, parallel_lines_z, parallel_lines_z_grad),
  ];
}

export function createPerpendicularLinesProvider(
  endpoints: LinePairEndpoints,
  scale: number
): AnalyticalResidualProvider {
  return createLinePairProvider(endpoints, scale, perpendicular_lines, perpendicular_lines_grad);
}
