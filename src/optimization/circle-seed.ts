/**
 * Start values for circles seen by cameras that are already placed.
 *
 * Every view of a circle gives two candidates (circle-view.ts) along a ray from its camera. The size comes from a
 * known radius, a circle it shares its radius with, a known center, or a second view. Which candidate is right is
 * decided for circles that hang together (a cylinder's two rims, circles on one line) as a group, by how well all
 * their clicks are met.
 */

import type { Circle } from '../entities/circle';
import type { Line } from '../entities/line';
import type { ImagePoint } from '../entities/imagePoint';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { quaternionInverse, quaternionRotateVector } from '../utils/quaternion';
import { pixelToWorldRay } from '../utils/projection';
import { add, angleBetween, distance, dot, normalize, scale, sqrMagnitude, subtract } from '../utils/vec3';
import type { Vec3Array } from '../utils/vec3';
import { projectPointToPixel } from './analytical/project-point-plain';
import { cameraPoseOf } from './camera-pose';
import { nearestAngleFinder, solvedCircleShape } from './circle-geometry';
import type { CircleShape } from './circle-geometry';
import { circleViewFacing, circleViews, MIN_CLICKS_TO_PLACE } from './circle-view';
import { scaleScene } from './initialization-phases';
import { log } from './optimization-logger';

/** A candidate as one camera sees it: center = from + radius * toCenter */
interface WorldCandidate {
  from: Vec3Array;
  toCenter: Vec3Array;
  normal: Vec3Array;
}

const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const satisfies Record<string, Vec3Array>;

/** Views used for candidates; the other views still take part in choosing between them */
const MAX_CANDIDATE_VIEWS = 3;
/** Circles of one group whose two candidates are both followed up: 2^3 combinations */
const MAX_BRANCHING_CIRCLES = 3;
/** Two normals closer than this are the same candidate seen from different cameras */
const SAME_NORMAL_DEGREES = 10;
/** Squared pixels for a click no part of the circle is visible for */
const INVISIBLE = 1e8;
/** Equally good candidates go to the one whose normal is closest to a world axis; it takes this much to outweigh that */
const TIE_FACTOR = 0.05;
const TIE_SQUARED_PIXELS = 0.01;

/** Whether one of the viewpoints alone shows enough of the circle to place it */
export function isPlaceable(circle: Circle, viewpoints: ReadonlySet<Viewpoint>): boolean {
  return circle.viewpoints.some(vp => viewpoints.has(vp) && circle.clicksIn(vp).length >= MIN_CLICKS_TO_PLACE);
}

/** The line a circle's normal runs along, if it does. */
export function normalLine(circle: Circle): Line | null {
  return circle.normalAlong !== null && typeof circle.normalAlong !== 'string' ? circle.normalAlong : null;
}

export function knownPosition(point: WorldPoint): Vec3Array | null {
  const [x, y, z] = point.getEffectiveXyz();
  return x !== null && y !== null && z !== null ? [x, y, z] : null;
}

/** The direction of the normal when the project says it, up to its sign; null when it has to be solved for. */
export function fixedNormal(circle: Circle): Vec3Array | null {
  const along = circle.normalAlong;
  if (along === null) return null;
  if (typeof along === 'string') return AXES[along];
  const a = knownPosition(along.pointA);
  const b = knownPosition(along.pointB);
  if (a && b && distance(a, b) > 0) return normalize(subtract(b, a));
  const { direction } = along;
  return direction === 'x' || direction === 'y' || direction === 'z' ? AXES[direction] : null;
}

/** Sum of squared pixel distances from a circle's clicks to where a shape of it would appear */
type ShapeError = (circle: Circle, shape: CircleShape) => number;

/** The squared shape error in views that stay where they are, computed once for every shape */
function rememberedShapeError(placed: ReadonlySet<Viewpoint>): ShapeError {
  const known = new Map<Circle, Map<string, number>>();
  return (circle, shape) => {
    const errors = known.get(circle) ?? new Map<string, number>();
    known.set(circle, errors);
    const key = [...shape.center, ...shape.normal, shape.radius].join();
    const error = errors.get(key) ?? squaredShapeError(circle, shape, placed);
    errors.set(key, error);
    return error;
  };
}

/** Sum of squared pixel distances from the clicks in the placed views to the circles they are on */
export function squaredClickError(
  circles: Iterable<Circle>,
  placed: ReadonlySet<Viewpoint>,
  shapeError: ShapeError = (circle, shape) => squaredShapeError(circle, shape, placed)
): number {
  let total = 0;
  for (const circle of circles) {
    const shape = solvedCircleShape(circle);
    if (shape) total += shapeError(circle, shape);
    else for (const click of circle.clicks) if (placed.has(click.viewpoint)) total += INVISIBLE;
  }
  return total;
}

/** Sum of squared pixel distances from a point's image points in the placed views to where it projects */
export function squaredPointError(point: WorldPoint, placed: ReadonlySet<Viewpoint>): number {
  const position = point.optimizedXyz;
  if (!position) return 0;
  let total = 0;
  for (const { viewpoint, u, v } of imagePointsIn(point, placed)) {
    const camera = cameraPoseOf(viewpoint);
    const pixel = projectPointToPixel(position, camera.position, camera.rotation, camera.intrinsics);
    total += pixel ? (pixel[0] - u) ** 2 + (pixel[1] - v) ** 2 : INVISIBLE;
  }
  return total;
}

export function imagePointsIn(point: WorldPoint, viewpoints: ReadonlySet<Viewpoint>): ImagePoint[] {
  return (Array.from(point.imagePoints) as ImagePoint[]).filter(ip => viewpoints.has(ip.viewpoint));
}

/** A circle whose place is given, with the others to be seeded around it */
export interface CircleAnchor {
  circle: Circle;
  shape: CircleShape;
}

/** Places every circle the viewpoints show well enough, and returns the squared pixel error of the placed ones. */
export function seedCircles(
  circles: Iterable<Circle>,
  placed: ReadonlySet<Viewpoint>,
  anchor: CircleAnchor | null = null
): number {
  const all = Array.from(circles);
  const placeable = all.filter(circle => isPlaceable(circle, placed));
  const centers = new Set(placeable.map(circle => circle.center));
  let total = 0;
  for (const group of groupsOf(placeable)) total += seedGroup(group, placed, centers, anchor);
  return total;
}

/**
 * Scale the scene so that circles of known radius get their size where two placed photos show them.
 *
 * @returns The scale factor applied, or 1 if no circle tells
 */
export function applyScaleFromCircles(
  circles: Iterable<Circle>,
  points: WorldPoint[],
  viewpoints: Viewpoint[],
  placed: ReadonlySet<Viewpoint>
): number {
  const ratios: number[] = [];
  for (const circle of circles) {
    if (!circle.radiusIsKnown || !circle.radius) continue;
    const views = circle.viewpoints.filter(vp => placed.has(vp)).flatMap(viewpoint => {
      // The mirror candidates have nearly the same center, so either will do for its distance
      const [view] = circleViews(circle.clicksIn(viewpoint), viewpoint);
      if (!view) return [];
      const direction = quaternionRotateVector(quaternionInverse(viewpoint.rotation), normalize(view.center));
      return [{ position: viewpoint.position, direction, distanceInRadii: Math.hypot(...view.center) }];
    });
    for (const here of views) {
      for (const there of views) {
        if (here === there) continue;
        const along = alongFirst(here.position, here.direction, there.position, there.direction);
        if (along !== null && along > 0) ratios.push(circle.radius * here.distanceInRadii / along);
      }
    }
  }
  if (ratios.length === 0) return 1;

  const factor = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 2)];
  log(`[Scale] Circles: scale=${factor.toFixed(3)} from ${ratios.length} pairs of photos`);
  scaleScene(factor, points, viewpoints);
  return factor;
}

/** Circles that share a radius or a line belong together, whether directly or through others. */
function groupsOf(circles: Circle[]): Circle[][] {
  const groups: Array<{ circles: Circle[]; keys: Set<unknown> }> = [];
  for (const circle of circles) {
    const line = normalLine(circle);
    const merged = { circles: [circle], keys: new Set<unknown>([circle.radiusOwner, circle.center]) };
    if (line) for (const key of [line, line.pointA, line.pointB]) merged.keys.add(key);
    for (let i = groups.length - 1; i >= 0; i--) {
      if (![...groups[i].keys].some(key => merged.keys.has(key))) continue;
      const [group] = groups.splice(i, 1);
      merged.circles.unshift(...group.circles);
      group.keys.forEach(key => merged.keys.add(key));
    }
    groups.push(merged);
  }
  return groups.map(group => group.circles);
}

function seedGroup(
  group: Circle[],
  placed: ReadonlySet<Viewpoint>,
  centers: ReadonlySet<WorldPoint>,
  anchor: CircleAnchor | null
): number {
  // The circles whose size can be told first: the others take theirs from them
  const certainty = (circle: Circle): number =>
    (circle === anchor?.circle ? 1000 : 0) +
    (circle.radiusIsKnown ? 100 : 0) +
    (circle.center.isFullyConstrained() ? 50 : 0) +
    circle.viewpoints.filter(vp => placed.has(vp)).length;
  // Of equally certain ones the best-clicked: a short arc tells its size and tilt poorly
  const clicks = (circle: Circle): number => [...circle.clicks].filter(click => placed.has(click.viewpoint)).length;
  const ordered = [...group].sort((a, b) => certainty(b) - certainty(a) || clicks(b) - clicks(a));

  let best: { cost: number; shapes: CircleShape[] } | null = null;
  const chosen: CircleShape[] = [];

  // The same circle comes up in every combination
  const shapeError = rememberedShapeError(placed);
  const ownByCircle = new Map<Circle, Map<number | null, CircleShape[]>>();
  const ownShapes = (circle: Circle, radius: number | null): CircleShape[] => {
    const byRadius = ownByCircle.get(circle) ?? new Map<number | null, CircleShape[]>();
    ownByCircle.set(circle, byRadius);
    const shapes = byRadius.get(radius) ?? candidateShapes(circle, placed, radius, shapeError);
    byRadius.set(radius, shapes);
    return shapes;
  };

  const assign = (circle: Circle, shape: CircleShape): void => {
    circle.center.optimizedXyz = shape.center;
    circle.setOptimized(shape.normal, shape.radius);
    if (circle.sameRadiusAs && !circle.radiusIsKnown) circle.sameRadiusAs.optimizedRadius = shape.radius;
    placeLineEnd(circle, shape, placed, centers);
  };

  const follow = (depth: number): void => {
    if (depth === ordered.length) {
      const points = new Set(ordered.flatMap(circle => {
        const line = normalLine(circle);
        return line ? [circle.center, line.pointA, line.pointB] : [circle.center];
      }));
      let error = squaredClickError(ordered, placed, shapeError);
      for (const point of points) error += squaredPointError(point, placed);
      const preference = chosen.reduce((sum, { normal }) => sum + 1 - Math.max(...normal.map(Math.abs)), 0);
      const cost = error * (1 + TIE_FACTOR * preference) + TIE_SQUARED_PIXELS * preference;
      if (!best || cost < best.cost) best = { cost, shapes: [...chosen] };
      return;
    }
    const circle = ordered[depth];
    const mateRadius = circle.radiusIsKnown || ordered.slice(0, depth).some(mate => mate.radiusOwner === circle.radiusOwner)
      ? circle.radius
      : null;
    const line = normalLine(circle);
    const axisMate = line ? ordered.slice(0, depth).findIndex(mate => normalLine(mate) === line) : -1;
    const shapes = circle === anchor?.circle ? [anchor.shape] : [...ownShapes(circle, mateRadius)];
    if (circle !== anchor?.circle && axisMate >= 0) {
      const onAxis = shapeOnAxis(circle, chosen[axisMate], placed, mateRadius, shapeError);
      // Its own place only competes while the tilt of the axis is still a guess
      if (onAxis) shapes.splice(0, shapes.length, onAxis, ...(fixedNormal(circle) ? [] : shapes.slice(0, 1)));
    }
    for (const shape of depth < MAX_BRANCHING_CIRCLES ? shapes : shapes.slice(0, 1)) {
      chosen.push(shape);
      assign(circle, shape);
      follow(depth + 1);
      chosen.pop();
    }
  };
  follow(0);

  const found = best as { cost: number; shapes: CircleShape[] } | null;
  if (!found) return ordered.reduce((sum, circle) => sum + circle.clicks.size * INVISIBLE, 0);
  found.shapes.forEach((shape, i) => assign(ordered[i], shape));
  ordered.forEach(circle => {
    const { center: { optimizedXyz: at }, radius } = circle;
    log(`[Circle] ${circle.name}: seeded at [${at?.map(v => v.toFixed(1)).join(',')}], radius ${radius?.toFixed(2)}, ` +
      `squared error ${squaredClickError([circle], placed, shapeError).toFixed(1)}`);
  });
  return found.cost;
}

/** The circle put on the axis of one already placed, so that a short arc need not tell its own tilt and center */
function shapeOnAxis(
  circle: Circle,
  { center, normal }: CircleShape,
  placed: ReadonlySet<Viewpoint>,
  radius: number | null,
  shapeError: ShapeError
): CircleShape | null {
  const crossing = reachToKnown(circle.center, center, normal);
  let best: { shape: CircleShape; error: number } | null = null;
  for (const viewpoint of circle.viewpoints) {
    if (!placed.has(viewpoint)) continue;
    for (const { from, toCenter } of worldCandidates(circle, viewpoint, normal)) {
      const reach = crossing ?? alongFirst(center, normal, from, normalize(toCenter));
      if (reach === null) continue;
      const at = add(center, scale(normal, reach));
      const shape = { center: at, normal, radius: radius ?? distance(at, from) / Math.sqrt(sqrMagnitude(toCenter)) };
      const error = shapeError(circle, shape);
      if (!best || error < best.error) best = { shape, error };
    }
  }
  return best && best.shape;
}

/** How far along an axis a point is by the coordinates it has, like the height of the table; null when none tells */
function reachToKnown(point: WorldPoint, from: Vec3Array, direction: Vec3Array): number | null {
  const coordinates = point.getEffectiveXyz();
  const crossed = [0, 1, 2].filter(axis => coordinates[axis] !== null && Math.abs(direction[axis]) > 0.2);
  if (crossed.length === 0) return null;
  const steepest = crossed.reduce((a, b) => (Math.abs(direction[b]) > Math.abs(direction[a]) ? b : a));
  return ((coordinates[steepest] as number) - from[steepest]) / direction[steepest];
}

/** Up to two shapes with different normals, the one that meets this circle's own clicks best first */
function candidateShapes(
  circle: Circle,
  placed: ReadonlySet<Viewpoint>,
  radius: number | null,
  shapeError: ShapeError
): CircleShape[] {
  const normal = fixedNormal(circle);
  const views = circle.viewpoints
    .filter(vp => placed.has(vp))
    .sort((a, b) => circle.clicksIn(b).length - circle.clicksIn(a).length)
    .slice(0, MAX_CANDIDATE_VIEWS)
    .map(viewpoint => ({ viewpoint, candidates: worldCandidates(circle, viewpoint, normal) }));

  const known = circle.center.getEffectiveXyz();
  const scored: Array<{ shape: CircleShape; error: number }> = [];
  views.forEach(({ viewpoint, candidates }, i) => {
    const others = views.filter((_, j) => j !== i).flatMap(view => view.candidates);
    for (const candidate of candidates) {
      const size = radius === null ? radiusEstimates(candidate, known, others) : [radius];
      if (size.length === 0) size.push(radiusFromSurroundings(candidate, viewpoint));
      for (const r of size) {
        const at = add(candidate.from, scale(candidate.toCenter, r));
        const shape: CircleShape = {
          center: [known[0] ?? at[0], known[1] ?? at[1], known[2] ?? at[2]],
          normal: normal ?? candidate.normal,
          radius: r,
        };
        scored.push({ shape, error: shapeError(circle, shape) });
      }
    }
  });
  scored.sort((a, b) => a.error - b.error);

  const distinct: CircleShape[] = [];
  for (const { shape } of scored) {
    const same = distinct.some(other =>
      degreesBetweenAxes(other.normal, shape.normal) < SAME_NORMAL_DEGREES &&
      distance(other.center, shape.center) < 0.2 * shape.radius);
    if (!same) distinct.push(shape);
    if (distinct.length === 2) break;
  }
  return distinct;
}

export function squaredShapeError(circle: Circle, shape: CircleShape, viewpoints: ReadonlySet<Viewpoint>): number {
  let total = 0;
  for (const viewpoint of circle.viewpoints) {
    if (!viewpoints.has(viewpoint)) continue;
    const nearestAngle = nearestAngleFinder(shape, cameraPoseOf(viewpoint));
    for (const click of circle.clicksIn(viewpoint)) {
      total += nearestAngle([click.u, click.v])?.squaredDistance ?? INVISIBLE;
    }
  }
  return total;
}

/** The candidates of one view; only one when the normal is known */
function worldCandidates(circle: Circle, viewpoint: Viewpoint, normal: Vec3Array | null): WorldCandidate[] {
  const toWorld = quaternionInverse(viewpoint.rotation);
  const clicks = circle.clicksIn(viewpoint);
  const facing = normal && circleViewFacing(clicks, viewpoint, quaternionRotateVector(viewpoint.rotation, normal));
  return (facing ? [facing] : circleViews(clicks, viewpoint)).map(view => ({
    from: viewpoint.position,
    toCenter: quaternionRotateVector(toWorld, view.center),
    normal: quaternionRotateVector(toWorld, view.normal),
  }));
}

function radiusEstimates(
  candidate: WorldCandidate,
  knownCenter: ReadonlyArray<number | null>,
  others: readonly WorldCandidate[]
): number[] {
  const estimates: number[] = [];

  // The known coordinates of the center tell how far along the ray it is, unless the ray runs across them
  const { from, toCenter } = candidate;
  let along = 0;
  let squared = 0;
  knownCenter.forEach((value, i) => {
    if (value === null) return;
    along += toCenter[i] * (value - from[i]);
    squared += toCenter[i] ** 2;
  });
  if (squared > 0.04 * sqrMagnitude(toCenter)) estimates.push(along / squared);

  // The same radius puts both cameras' centers in one place
  for (const other of others) {
    const spread = subtract(other.toCenter, toCenter);
    const baseline = subtract(from, other.from);
    if (sqrMagnitude(spread) > 1e-6 * sqrMagnitude(toCenter)) estimates.push(dot(baseline, spread) / sqrMagnitude(spread));
  }
  return estimates.filter(radius => radius > 0);
}

/** Nothing tells the size: put the circle as far away as the points around it in the image are. */
function radiusFromSurroundings(candidate: WorldCandidate, viewpoint: Viewpoint): number {
  const distances = (Array.from(viewpoint.imagePoints) as ImagePoint[])
    .map(ip => (ip.worldPoint as WorldPoint).optimizedXyz)
    .filter(position => position !== undefined)
    .map(position => distance(position, viewpoint.position))
    .sort((a, b) => a - b);
  const typical = distances.length > 0 ? distances[Math.floor(distances.length / 2)] : 10;
  return Math.max(typical, 1e-6) / Math.sqrt(sqrMagnitude(candidate.toCenter));
}

/** The far end of a circle's line, when nothing else says where it is */
function placeLineEnd(
  circle: Circle,
  { center, normal, radius }: CircleShape,
  placed: ReadonlySet<Viewpoint>,
  circleCenters: ReadonlySet<WorldPoint>
): void {
  const line = normalLine(circle);
  if (!line) return;
  const ends = [line.pointA, line.pointB].filter(point => point !== circle.center);
  // A line past the circle has two ends that say where it runs; only an end at the center leaves the other one open
  if (ends.length !== 1) return;
  const [end] = ends;
  if (circleCenters.has(end)) return;
  const known = knownPosition(end);
  if (known) {
    end.optimizedXyz = known;
    return;
  }
  const seen = imagePointsIn(end, placed);
  if (seen.length > 1 && end.optimizedXyz) return;
  let reach = line.targetLength ?? 2 * radius;
  if (seen.length > 0) {
    const [{ u, v, viewpoint }] = seen;
    reach = alongFirst(center, normal, viewpoint.position, pixelToWorldRay(u, v, viewpoint)) ?? reach;
  }
  reach = reachToKnown(end, center, normal) ?? reach;
  const coordinates = end.getEffectiveXyz();
  const at = add(center, scale(normal, reach));
  end.optimizedXyz = [coordinates[0] ?? at[0], coordinates[1] ?? at[1], coordinates[2] ?? at[2]];
}

/** How far along the first ray it is closest to the second; both directions are unit vectors. Null for parallel ones. */
export function alongFirst(from1: Vec3Array, dir1: Vec3Array, from2: Vec3Array, dir2: Vec3Array): number | null {
  const cosine = dot(dir1, dir2);
  const denominator = 1 - cosine * cosine;
  if (denominator < 1e-9) return null;
  const between = subtract(from2, from1);
  return (dot(between, dir1) - cosine * dot(between, dir2)) / denominator;
}

export function degreesBetweenAxes(a: Vec3Array, b: Vec3Array): number {
  const angle = (angleBetween(a, b) * 180) / Math.PI;
  return Math.min(angle, 180 - angle);
}
