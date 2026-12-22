/**
 * Residuals on the corners of a solved marker, expressed on the marker's pose.
 *
 * Providers are written for points with three coordinates of their own. A marker corner is
 * `position + edge * rotate(rotation / |rotation|, offset)`, so its gradient is carried over to the seven pose
 * variables, and to the log of the edge length when that is unknown.
 */

import { marker_arm_dot_grad } from '../residuals/gradients/marker-arm-dot-gradient';
import { createQuaternionGetter } from './variable-layout';
import type { AnalyticalResidualProvider, MarkerPoseVariables, VariableLayout } from './types';

/** Replaces the placeholder indices of marker corners by the pose variables of their marker. */
export function expressOnMarkerPoses(
  providers: AnalyticalResidualProvider[],
  layout: VariableLayout
): AnalyticalResidualProvider[] {
  if (layout.markerPoses.length === 0) return providers;

  const cornerAt = new Map<number, { pose: MarkerPoseVariables; corner: number; axis: number }>();
  for (const pose of layout.markerPoses) {
    pose.corners.forEach(({ indices }, corner) =>
      indices.forEach((index, axis) => cornerAt.set(index, { pose, corner, axis })));
  }

  return providers.map(provider =>
    provider.variableIndices.some(index => index >= layout.numVariables)
      ? expressOnPoses(provider, cornerAt)
      : provider);
}

function expressOnPoses(
  provider: AnalyticalResidualProvider,
  cornerAt: ReadonlyMap<number, { pose: MarkerPoseVariables; corner: number; axis: number }>
): AnalyticalResidualProvider {
  const variableIndices: number[] = [];
  const slotOf = (index: number): number => {
    const existing = variableIndices.indexOf(index);
    return existing >= 0 ? existing : variableIndices.push(index) - 1;
  };

  /** [index in the provider's own gradient, slot in the resulting gradient] */
  const passedOn: Array<[number, number]> = [];
  /** Per corner used: where each axis sits in the provider's own gradient */
  const corners = new Map<number, { pose: MarkerPoseVariables; corner: number; sources: Array<[number, number]> }>();
  provider.variableIndices.forEach((index, i) => {
    if (index < 0) return;
    const found = cornerAt.get(index);
    if (!found) {
      passedOn.push([i, slotOf(index)]);
      return;
    }
    const { pose, corner, axis } = found;
    const key = pose.corners[corner].indices[0];
    const entry = corners.get(key) ?? { pose, corner, sources: [] };
    entry.sources.push([i, axis]);
    corners.set(key, entry);
  });

  const chained = [...corners.values()].map(({ pose, corner, sources }) => ({
    sources,
    offset: pose.corners[corner].offset,
    getRotation: createQuaternionGetter(pose.rotationIndices, [1, 0, 0, 0]),
    positionSlots: pose.positionIndices.map(slotOf),
    rotationSlots: pose.rotationIndices.map(slotOf),
    getEdge: pose.getEdge,
    edgeSlot: pose.edgeIndex < 0 ? null : slotOf(pose.edgeIndex),
  }));

  return {
    variableIndices,
    owner: provider.owner,
    computeResidual: variables => provider.computeResidual(variables),
    computeGradient(variables) {
      const own = provider.computeGradient(variables);
      const gradient = new Float64Array(variableIndices.length);
      for (const [source, slot] of passedOn) gradient[slot] += own[source];
      for (const { sources, offset, getRotation, positionSlots, rotationSlots, getEdge, edgeSlot } of chained) {
        const g = [0, 0, 0];
        for (const [source, axis] of sources) g[axis] += own[source];
        const edge = getEdge(variables);
        const corner = { x: offset.x * edge, y: offset.y * edge, z: offset.z * edge };
        const { value, dq } = marker_arm_dot_grad(corner, getRotation(variables), { x: g[0], y: g[1], z: g[2] });
        for (let axis = 0; axis < 3; axis++) gradient[positionSlots[axis]] += g[axis];
        gradient[rotationSlots[0]] += dq.w;
        gradient[rotationSlots[1]] += dq.x;
        gradient[rotationSlots[2]] += dq.y;
        gradient[rotationSlots[3]] += dq.z;
        // The corner's arm is its own derivative by the log of the edge
        if (edgeSlot !== null) gradient[edgeSlot] += value;
      }
      return gradient;
    },
  };
}
