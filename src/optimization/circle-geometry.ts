/**
 * Points along a circle in space, by angle.
 *
 * Angle zero lies along a reference direction made perpendicular to the normal, the same parametrisation as
 * circle-point-dot.gs, whose generated gradient the solver uses.
 */

import type { Circle } from '../entities/circle';
import { cross, dot, normalize, scale, subtract } from '../utils/vec3';
import type { Vec3Array } from '../utils/vec3';
import { projectPointToPixel } from './analytical/project-point-plain';
import type { CameraPose } from './camera-pose';

type Xyz = { x: number; y: number; z: number };

export interface CircleShape {
  center: Vec3Array;
  /** Of any length but zero */
  normal: Vec3Array;
  radius: number;
}

/** What a circle starts a solve from; null while its center, normal or radius is unknown. */
export function solvedCircleShape(circle: Circle): CircleShape | null {
  const center = circle.center.optimizedXyz ?? circle.center.getEffectiveXyz();
  const [x, y, z] = center;
  const { normal, radius } = circle;
  return x !== null && y !== null && z !== null && normal && radius ? { center: [x, y, z], normal, radius } : null;
}

/** The world axis furthest from the normal: a reference direction that stays valid while the normal turns up to 45 degrees or so. */
export function referenceFor(normal: Vec3Array): Xyz {
  const [x, y, z] = normal.map(Math.abs);
  if (x <= y && x <= z) return { x: 1, y: 0, z: 0 };
  return y <= z ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
}

export function circlePoint(center: Xyz, normal: Xyz, reference: Xyz, radius: number, angle: number): Xyz {
  const k = normalize([normal.x, normal.y, normal.z]);
  const ref: Vec3Array = [reference.x, reference.y, reference.z];
  const u = normalize(subtract(ref, scale(k, dot(ref, k))));
  const v = cross(k, u);
  const c = radius * Math.cos(angle);
  const s = radius * Math.sin(angle);
  return { x: center.x + c * u[0] + s * v[0], y: center.y + c * u[1] + s * v[1], z: center.z + c * u[2] + s * v[2] };
}

/** The circle in an image as `count` + 1 points, the first repeated at the end; null where it is behind the camera. */
export function projectCircle(shape: CircleShape, camera: CameraPose, count: number): Array<[number, number] | null> {
  const pixelAt = pixelsAlong(shape, camera);
  return Array.from({ length: count + 1 }, (_, i) => pixelAt((2 * Math.PI * (i % count)) / count));
}

/**
 * Finds, for a pixel, the angle of the point of the circle that appears closest to it and its squared pixel distance;
 * null when the circle is not visible. Make it once per circle and camera: all clicks there share the coarse outline.
 */
export function nearestAngleFinder(
  shape: CircleShape,
  camera: CameraPose
): (pixel: readonly [number, number]) => { angle: number; squaredDistance: number } | null {
  const SAMPLES = 72;
  const pixelAt = pixelsAlong(shape, camera);
  const outline = Array.from({ length: SAMPLES }, (_, i) => pixelAt((2 * Math.PI * i) / SAMPLES));

  return pixel => {
    let best = { angle: 0, squaredDistance: Infinity };
    const consider = (angle: number, at: [number, number] | null): void => {
      const squaredDistance = at ? (at[0] - pixel[0]) ** 2 + (at[1] - pixel[1]) ** 2 : Infinity;
      if (squaredDistance < best.squaredDistance) best = { angle, squaredDistance };
    };
    let step = (2 * Math.PI) / SAMPLES;
    outline.forEach((at, i) => consider(i * step, at));
    if (best.squaredDistance === Infinity) return null;
    // Halve the step: 12 rounds bring 5 degrees down to well under a thousandth of one
    for (let round = 0; round < 12; round++) {
      step /= 2;
      const { angle } = best;
      consider(angle - step, pixelAt(angle - step));
      consider(angle + step, pixelAt(angle + step));
    }
    return best;
  };
}

function pixelsAlong(shape: CircleShape, camera: CameraPose): (angle: number) => [number, number] | null {
  const reference = referenceFor(shape.normal);
  const xyz = ([x, y, z]: Vec3Array): Xyz => ({ x, y, z });
  const center = xyz(shape.center);
  const normal = xyz(shape.normal);
  return angle => {
    const point = circlePoint(center, normal, reference, shape.radius, angle);
    return projectPointToPixel([point.x, point.y, point.z], camera.position, camera.rotation, camera.intrinsics);
  };
}
