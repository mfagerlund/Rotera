/**
 * What one image of a circle says about it. Rays through the outline form a cone; the planes that cut that cone
 * in circles have two possible normals (the mirror ambiguity), and the circle's size and distance are only known
 * together. So a view gives two candidates, each for a circle of radius one, or a single one when the normal is known.
 */

import type { CurveClick } from '../entities/curve-click';
import type { Viewpoint } from '../entities/viewpoint';
import { viewpointIntrinsics } from '../utils/projection';
import { add, cross, dot, normalize, scale, sqrMagnitude, subtract } from '../utils/vec3';
import type { Vec3Array } from '../utils/vec3';
import { pixelToCameraRay } from './analytical/project-point-plain';
import { jacobiEigenDecomposition } from './essential-matrix/svd';
import { invert3x3, matrixMultiply3x3, matrixVectorMultiply, transpose3x3 } from './math-utils-common';

/** An ellipse has five degrees of freedom, so fewer clicks in an image do not place a circle. */
export const MIN_CLICKS_TO_PLACE = 5;

/** A circle of radius one in the camera frame. For another radius the center moves along its ray in proportion. */
export interface UnitCircleView {
  center: Vec3Array;
  /** Unit normal, facing the camera */
  normal: Vec3Array;
}

const vec3 = (v: number[]): Vec3Array => [v[0], v[1], v[2]];

/** The two circles that look like an ellipse through the clicks; empty when the clicks do not form one. */
export function circleViews(clicks: readonly CurveClick[], viewpoint: Viewpoint): UnitCircleView[] {
  if (clicks.length < MIN_CLICKS_TO_PLACE) return [];
  const intrinsics = viewpointIntrinsics(viewpoint);
  const cone = coneThrough(clicks.map(click => {
    const ray = pixelToCameraRay(click.u, click.v, intrinsics);
    return [ray[0] / ray[2], ray[1] / ray[2]];
  }));
  return cone ? circularSections(cone) : [];
}

/**
 * The circle through the clicks when its normal is known, given in the camera frame. Seen from straight above its plane
 * the outline is a true circle: three unknowns instead of an ellipse's five, and no mirror candidate. Null when the
 * plane is seen from the edge.
 */
export function circleViewFacing(clicks: readonly CurveClick[], viewpoint: Viewpoint, normal: Vec3Array): UnitCircleView | null {
  if (clicks.length < MIN_CLICKS_TO_PLACE) return null;
  const intrinsics = viewpointIntrinsics(viewpoint);
  const rays = clicks.map(click => pixelToCameraRay(click.u, click.v, intrinsics)).map(ray => scale(ray, 1 / ray[2]));
  const away = normalize(dot(normal, rays[0]) < 0 ? scale(normal, -1) : normal);
  if (rays.some(ray => dot(away, ray) < 1e-3)) return null;

  // The plane at distance one, with coordinates along it around the middle of the clicks
  const onPlane = rays.map(ray => scale(ray, 1 / dot(away, ray)));
  const middle = scale(onPlane.reduce((sum, at) => add(sum, at)), 1 / rays.length);
  const right = normalize(cross(away, Math.abs(away[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
  const up = cross(away, right);

  // Each round weighs the clicks by how far a pixel reaches at the circle of the round before
  let center = middle;
  let radius = 0;
  let weights = rays.map(() => 1);
  for (let round = 0; round < 10; round++) {
    const matrix = Array.from({ length: 3 }, () => [0, 0, 0]);
    const target = [0, 0, 0];
    onPlane.forEach((at, i) => {
      const from = subtract(at, middle);
      const row = [2 * dot(from, right), 2 * dot(from, up), 1];
      for (let j = 0; j < 3; j++) {
        target[j] += weights[i] * row[j] * sqrMagnitude(from);
        for (let k = 0; k < 3; k++) matrix[j][k] += weights[i] * row[j] * row[k];
      }
    });
    const inverse = invert3x3(matrix);
    if (!inverse) return null;
    const [x, y, rest] = matrixVectorMultiply(inverse, target);
    const squaredRadius = rest + x * x + y * y;
    if (!(squaredRadius > 0)) return null;
    radius = Math.sqrt(squaredRadius);
    center = add(middle, add(scale(right, x), scale(up, y)));
    weights = onPlane.map((at, i) => {
      const out = subtract(at, center);
      const [du, dv] = scale(subtract(out, scale(away, dot(out, at))), 1 / dot(away, rays[i]));
      return 1 / Math.max(du * du + dv * dv, 1e-12);
    });
  }
  return { center: scale(center, 1 / radius), normal: scale(away, -1) };
}

/** Least-squares conic xᵀCx = 0 through points of the plane z = 1 */
function coneThrough(points: ReadonlyArray<readonly [number, number] | number[]>): number[][] | null {
  const n = points.length;
  const mx = points.reduce((sum, p) => sum + p[0], 0) / n;
  const my = points.reduce((sum, p) => sum + p[1], 0) / n;
  const spread = points.reduce((sum, p) => sum + Math.hypot(p[0] - mx, p[1] - my), 0) / n;
  if (!(spread > 1e-9)) return null;
  const s = 1 / spread;

  const normal = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
  for (const p of points) {
    const x = s * (p[0] - mx);
    const y = s * (p[1] - my);
    const row = [x * x, x * y, y * y, x, y, 1];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) normal[i][j] += row[i] * row[j];
  }
  const { eigenvalues, eigenvectors } = jacobiEigenDecomposition(normal, 300, 1e-14);
  const smallest = eigenvalues.indexOf(Math.min(...eigenvalues));
  const [a, b, c, d, e, f] = eigenvectors.map(row => row[smallest]);
  const centered = [[a, b / 2, d / 2], [b / 2, c, e / 2], [d / 2, e / 2, f]];
  const toCentered = [[s, 0, -s * mx], [0, s, -s * my], [0, 0, 1]];
  return matrixMultiply3x3(transpose3x3(toCentered), matrixMultiply3x3(centered, toCentered));
}

function circularSections(cone: number[][]): UnitCircleView[] {
  const size = Math.max(...cone.flat().map(Math.abs));
  let C = cone.map(row => row.map(value => value / size));
  let axes = principalAxes(C);
  if (axes[1].value < 0) {
    C = C.map(row => row.map(value => -value));
    axes = principalAxes(C);
  }
  const [first, second, third] = axes;
  const inverse = invert3x3(C);
  if (!(second.value > 0 && third.value < 0) || !inverse) return [];

  const range = first.value - third.value;
  const along1 = Math.sqrt(Math.max(0, first.value - second.value) / range);
  const along3 = Math.sqrt((second.value - third.value) / range);
  return [1, -1].flatMap(mirror => {
    const normal = normalize(vec3([0, 1, 2].map(i => mirror * along1 * first.vector[i] + along3 * third.vector[i])));
    let center = normalize(vec3(matrixVectorMultiply(inverse, normal)));
    if (center[2] < 0) center = scale(center, -1);
    const inPlane = normalize(cross(normal, Math.abs(normal[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
    const quadratic = (v: Vec3Array): number => dot(v, vec3(matrixVectorMultiply(C, v)));
    const squaredRadius = -quadratic(center) / quadratic(inPlane);
    if (!(squaredRadius > 0)) return [];
    return [{
      center: scale(center, 1 / Math.sqrt(squaredRadius)),
      normal: dot(normal, center) > 0 ? scale(normal, -1) : normal,
    }];
  });
}

/** Eigenvalues of a symmetric 3×3 matrix with their vectors, largest first */
function principalAxes(matrix: number[][]): Array<{ value: number; vector: number[] }> {
  const { eigenvalues, eigenvectors } = jacobiEigenDecomposition(matrix, 100, 1e-15);
  return eigenvalues
    .map((value, i) => ({ value, vector: eigenvectors.map(row => row[i]) }))
    .sort((a, b) => b.value - a.value);
}
