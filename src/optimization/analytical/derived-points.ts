/**
 * Points without coordinates of their own: the corners of a solved marker, and clicks on a curve.
 *
 * Providers are written for points with three coordinates. A derived point hands them placeholder indices, and its
 * gradient is carried over to the variables it follows from here, in one place for every kind of residual.
 */

import { circle_point_dot_grad } from '../residuals/gradients/circle-point-dot-gradient';
import { marker_arm_dot_grad } from '../residuals/gradients/marker-arm-dot-gradient';
import { circlePoint } from '../circle-geometry';
import { quatRotate } from './quat-rotate';
import type { AnalyticalResidualProvider, DerivedPoint, VariableLayout } from './types';

type Xyz = { x: number; y: number; z: number };
type Indices3 = readonly [number, number, number];
type Getter<T> = (variables: Float64Array) => T;

/** A corner of a marker: position + edge * rotate(rotation / |rotation|, offset), the offset being for an edge of 1. */
export function markerCornerPoint(
  indices: Indices3,
  offset: Xyz,
  /** Its variable holds the log of the edge; -1 when the edge is known */
  edge: { index: number; get: Getter<number> },
  position: { indices: Indices3; get: Getter<Xyz> },
  rotation: { indices: readonly [number, number, number, number]; get: Getter<Xyz & { w: number }> }
): DerivedPoint {
  return {
    indices,
    variableIndices: [...position.indices, ...rotation.indices, edge.index],
    getPosition(variables) {
      const centre = position.get(variables);
      const q = rotation.get(variables);
      const arm = quatRotate(q, offset);
      // quatRotate scales by |q|^2; a marker keeps its size at any quaternion length
      const scale = edge.get(variables) / (q.w ** 2 + q.x ** 2 + q.y ** 2 + q.z ** 2);
      return { x: centre.x + arm.x * scale, y: centre.y + arm.y * scale, z: centre.z + arm.z * scale };
    },
    pullBack(variables, g) {
      const length = edge.get(variables);
      const arm = { x: offset.x * length, y: offset.y * length, z: offset.z * length };
      // The arm is its own derivative by the log of the edge
      const { value, dq } = marker_arm_dot_grad(arm, rotation.get(variables), g);
      return [g.x, g.y, g.z, dq.w, dq.x, dq.y, dq.z, value];
    },
  };
}

/** The normal of a circle as a function of the variables; its length does not matter. */
export interface NormalSource {
  readonly variableIndices: readonly number[];
  get: Getter<Xyz>;
  /** Gradient for variableIndices, given the gradient for the normal */
  pullBack(dn: Xyz): readonly number[];
}

/** A point at an angle along a circle, the angle being a variable of its own. */
export function circleCurvePoint(
  indices: Indices3,
  center: { indices: Indices3; get: Getter<Xyz> },
  normal: NormalSource,
  reference: Xyz,
  radius: { index: number; get: Getter<number> },
  angleIndex: number
): DerivedPoint {
  return {
    indices,
    variableIndices: [...center.indices, ...normal.variableIndices, radius.index, angleIndex],
    getPosition: variables =>
      circlePoint(center.get(variables), normal.get(variables), reference, radius.get(variables), variables[angleIndex]),
    pullBack(variables, g) {
      const { dn, dr, dt } =
        circle_point_dot_grad(normal.get(variables), reference, radius.get(variables), variables[angleIndex], g);
      return [g.x, g.y, g.z, ...normal.pullBack(dn), dr, dt];
    },
  };
}

/** Replaces the placeholder indices of derived points by the variables the points follow from. */
export function expressDerivedPoints(
  providers: AnalyticalResidualProvider[],
  layout: VariableLayout
): AnalyticalResidualProvider[] {
  if (layout.derivedPoints.length === 0) return providers;

  const coordinateAt = new Map<number, { point: DerivedPoint; axis: number }>();
  for (const point of layout.derivedPoints) {
    point.indices.forEach((index, axis) => coordinateAt.set(index, { point, axis }));
  }
  const express = (provider: AnalyticalResidualProvider): AnalyticalResidualProvider =>
    provider.variableIndices.some(index => index >= layout.numVariables)
      // Again, since a point can follow from another derived point: a marker corner as the center of a circle
      ? express(expressOnce(provider, coordinateAt))
      : provider;
  return providers.map(express);
}

function expressOnce(
  provider: AnalyticalResidualProvider,
  coordinateAt: ReadonlyMap<number, { point: DerivedPoint; axis: number }>
): AnalyticalResidualProvider {
  const variableIndices: number[] = [];
  const slotOf = (index: number): number => {
    if (index < 0) return -1;
    const existing = variableIndices.indexOf(index);
    return existing >= 0 ? existing : variableIndices.push(index) - 1;
  };

  /** [index in the provider's own gradient, slot in the resulting gradient] */
  const passedOn: Array<[number, number]> = [];
  /** Per derived point used: where each axis sits in the provider's own gradient */
  const sourcesOf = new Map<DerivedPoint, Array<[number, number]>>();
  provider.variableIndices.forEach((index, i) => {
    if (index < 0) return;
    const found = coordinateAt.get(index);
    if (!found) {
      passedOn.push([i, slotOf(index)]);
      return;
    }
    const sources = sourcesOf.get(found.point) ?? [];
    sources.push([i, found.axis]);
    sourcesOf.set(found.point, sources);
  });
  const chained = [...sourcesOf].map(([point, sources]) =>
    ({ point, sources, slots: point.variableIndices.map(slotOf) }));

  return {
    variableIndices,
    owner: provider.owner,
    computeResidual: variables => provider.computeResidual(variables),
    computeGradient(variables) {
      const own = provider.computeGradient(variables);
      const gradient = new Float64Array(variableIndices.length);
      for (const [source, slot] of passedOn) gradient[slot] += own[source];
      for (const { point, sources, slots } of chained) {
        const g = [0, 0, 0];
        for (const [source, axis] of sources) g[axis] += own[source];
        const carried = point.pullBack(variables, { x: g[0], y: g[1], z: g[2] });
        slots.forEach((slot, i) => { if (slot >= 0) gradient[slot] += carried[i]; });
      }
      return gradient;
    },
  };
}
