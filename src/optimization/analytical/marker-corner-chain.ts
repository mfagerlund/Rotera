/**
 * Residuals on the corners of a solved marker, expressed on the marker's pose.
 *
 * Providers are written for points with three coordinates of their own. A marker corner is
 * `position + edge * rotate(rotation / |rotation|, offset)`, so its gradient is carried over to the pose variables
 * and, for a marker of unknown size, to the edge.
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
    edge: pose.edge,
    edgeSlot: pose.edge.index >= 0 ? slotOf(pose.edge.index) : null,
    positionSlots: pose.positionIndices.map(slotOf),
    rotationSlots: pose.rotationIndices.map(slotOf),
  }));

  return {
    variableIndices,
    owner: provider.owner,
    computeResidual: variables => provider.computeResidual(variables),
    computeGradient(variables) {
      const own = provider.computeGradient(variables);
      const gradient = new Float64Array(variableIndices.length);
      for (const [source, slot] of passedOn) gradient[slot] += own[source];
      for (const { sources, offset, getRotation, edge, edgeSlot, positionSlots, rotationSlots } of chained) {
        const g = [0, 0, 0];
        for (const [source, axis] of sources) g[axis] += own[source];
        const edgeLength = edgeSlot === null ? edge.initial : variables[edge.index];
        const { dedge, dq } = marker_arm_dot_grad(offset, edgeLength, getRotation(variables), { x: g[0], y: g[1], z: g[2] });
        if (edgeSlot !== null) gradient[edgeSlot] += dedge;
        for (let axis = 0; axis < 3; axis++) gradient[positionSlots[axis]] += g[axis];
        gradient[rotationSlots[0]] += dq.w;
        gradient[rotationSlots[1]] += dq.x;
        gradient[rotationSlots[2]] += dq.y;
        gradient[rotationSlots[3]] += dq.z;
      }
      return gradient;
    },
  };
}
