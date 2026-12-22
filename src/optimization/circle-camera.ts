/**
 * Places cameras that see too few ordinary points by the circles in their images.
 *
 * One circle fixes a camera up to a mirror, the side it looks from, a turn about the circle's axis and, when the
 * focal length is unknown, that too. All of these are tried: other circles tell the mirrors and focal lengths apart
 * (two rims of a can do), and points off the axis settle the turn. The most promising poses are solved briefly.
 */

import type { Circle } from '../entities/circle';
import type { Constraint } from '../entities/constraints';
import type { ImagePoint } from '../entities/imagePoint';
import type { Line } from '../entities/line';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { quaternionInverse, quaternionMultiply, quaternionRotateVector } from '../utils/quaternion';
import { pixelToWorldRay } from '../utils/projection';
import { add, alongFirst, cross, distance, dot, normalize, scale, subtract } from '../utils/vec3';
import type { Vec3Array } from '../utils/vec3';
import { projectPointToPixel } from './analytical/project-point-plain';
import { cameraPoseOf } from './camera-pose';
import { circleViews, MIN_CLICKS_TO_PLACE } from './circle-view';
import type { UnitCircleView } from './circle-view';
import { solvedCircleShape } from './circle-geometry';
import type { CircleShape } from './circle-geometry';
import {
  degreesBetweenAxes,
  fixedNormal,
  imagePointsIn,
  isPlaceable,
  knownPosition,
  normalLine,
  seedCircles,
  squaredClickError,
  squaredPointError,
  squaredShapeError,
} from './circle-seed';
import type { CircleAnchor } from './circle-seed';
import { ConstraintSystem } from './constraint-system';
import { log } from './optimization-logger';
import { restoreSolverState, snapshotSolverState } from './optimize-project/helpers';
import { initializeSingleCameraPoints } from './single-camera-initialization';
import { triangulateRayRay } from './triangulation';

export interface CircleScene {
  circles: readonly Circle[];
  points: WorldPoint[];
  lines: Line[];
  constraints: Constraint[];
  /** Whether the solve finds this camera's focal length; otherwise the one it has is taken as right */
  findsFocalLength: (viewpoint: Viewpoint) => boolean;
}

interface Pose {
  position: Vec3Array;
  rotation: [number, number, number, number];
  focalLength: number;
  /** Of the anchor circle, which sets how far away the camera is */
  radius: number;
  /** Where that puts the anchor circle */
  center: Vec3Array;
}

interface Hypothesis {
  pose: Pose;
  cost: number;
}

/** Focal lengths to try, in longer image sides: from a wide phone lens to a short telephoto */
const FOCAL_LADDER = [0.6, 0.75, 0.95, 1.2, 1.5, 1.9, 2.4, 3.2];
const SPIN_STEPS = 72;
/** Poses worth scanning for the turn about the axis, and those worth solving */
const MAX_SCANNED = 8;
const MAX_SOLVED = 6;
/** Squared pixels a single wrong point can cost, so that it does not decide the turn alone */
const MAX_SQUARED_POINT_ERROR = 200 ** 2;
const UP: Vec3Array = [0, 1, 0];

export function canCirclesPlace(viewpoint: Viewpoint, circles: Iterable<Circle>): boolean {
  return Array.from(circles).some(circle => circle.clicks.in(viewpoint).length >= MIN_CLICKS_TO_PLACE);
}

/** Places the cameras in `waiting` that show a circle well enough, and returns those it placed. */
export function placeCamerasByCircles(
  scene: CircleScene,
  alreadyPlaced: ReadonlySet<Viewpoint>,
  waiting: readonly Viewpoint[]
): Viewpoint[] {
  const placed = new Set(alreadyPlaced);
  const clickCount = (vp: Viewpoint): number =>
    scene.circles.reduce((sum, circle) => {
      const count = circle.clicks.in(vp).length;
      return sum + (count >= MIN_CLICKS_TO_PLACE ? 1000 + count : 0);
    }, 0);
  const queue = waiting.filter(vp => canCirclesPlace(vp, scene.circles)).sort((a, b) => clickCount(b) - clickCount(a));
  const added: Viewpoint[] = [];
  const createsFrame = placed.size === 0;

  while (queue.length > 0) {
    // A camera joins the others through a circle they have already placed
    const next = placed.size === 0 ? 0 : queue.findIndex(vp => anchorShapes(vp, scene.circles, placed).length > 0);
    if (next < 0) break;
    const [viewpoint] = queue.splice(next, 1);
    if (!placeCamera(viewpoint, scene, placed)) continue;
    placed.add(viewpoint);
    added.push(viewpoint);
    log(`[Circles] Placed ${viewpoint.name}: f=${viewpoint.focalLength.toFixed(0)}`);
  }
  if (added.length === 0) return added;

  placePoints(scene, alreadyPlaced, placed);
  if (createsFrame) fitFrame(scene, placed);
  return added;
}

/** Circles in an image that are already placed by other cameras */
function anchorShapes(
  viewpoint: Viewpoint,
  circles: readonly Circle[],
  placed: ReadonlySet<Viewpoint>
): CircleAnchor[] {
  return circles.flatMap(circle => {
    const shape = solvedCircleShape(circle);
    return shape && circle.clicks.in(viewpoint).length >= MIN_CLICKS_TO_PLACE && isPlaceable(circle, placed)
      ? [{ circle, shape }]
      : [];
  });
}

/** Where the first camera's circle is put: as the project says, and otherwise upright at the origin with radius one */
function firstAnchor(viewpoint: Viewpoint, circles: readonly Circle[]): CircleAnchor {
  const isPinned = (circle: Circle): boolean =>
    knownPosition(circle.center) !== null || axisMateFor(circle, viewpoint, circles) !== null;
  // Among circles that are pinned alike, the one with the most clicks shows its shape best
  const certainty = (circle: Circle): number =>
    (circle.radiusIsKnown ? 2000 : 0) + (isPinned(circle) ? 1000 : 0) + circle.clicks.in(viewpoint).length;
  const [circle] = circles
    .filter(candidate => candidate.clicks.in(viewpoint).length >= MIN_CLICKS_TO_PLACE)
    .sort((a, b) => certainty(b) - certainty(a));
  return {
    circle,
    shape: {
      center: knownPosition(circle.center) ?? [0, 0, 0],
      normal: fixedNormal(circle) ?? UP,
      radius: circle.radiusIsKnown && circle.radius ? circle.radius : 1,
    },
  };
}

function placeCamera(viewpoint: Viewpoint, scene: CircleScene, placed: ReadonlySet<Viewpoint>): boolean {
  const isFirst = placed.size === 0;
  const joining = anchorShapes(viewpoint, scene.circles, placed)
    .sort((a, b) => b.circle.clicks.in(viewpoint).length - a.circle.clicks.in(viewpoint).length);
  const anchor = isFirst ? firstAnchor(viewpoint, scene.circles) : joining[0];
  const offAxis = joining.filter(other => !turnsInPlace(other.shape, anchor.shape));
  const views = new Set([...placed, viewpoint]);
  const start = snapshotSolverState(scene.points, [...views], scene.circles, 0);

  // Only what the first circle's place and size are certain for can be compared with known positions
  const mate = isFirst ? axisMateFor(anchor.circle, viewpoint, scene.circles) : null;
  const inWorldFrame = !isFirst || mate !== null ||
    (anchor.circle.radiusIsKnown && knownPosition(anchor.circle.center) !== null);
  const seenPoints = scene.points.filter(point => imagePointsIn(point, new Set([viewpoint])).length > 0);

  const costOf = (pose: Pose): number => {
    setPose(viewpoint, pose);
    if (!isFirst) return squaredShapeErrors(joining.filter(other => turnsInPlace(other.shape, anchor.shape)), viewpoint);
    return seedCircles(scene.circles, new Set([viewpoint]), {
      circle: anchor.circle,
      shape: { ...anchor.shape, center: pose.center, radius: pose.radius },
    });
  };

  const tried = poses(viewpoint, anchor, mate, scene.findsFocalLength(viewpoint))
    .map(pose => ({ pose, cost: costOf(pose) + preferenceCost(pose, viewpoint, start.cameras.get(viewpoint)?.focalLength) }))
    .sort((a, b) => a.cost - b.cost);
  const promising: Hypothesis[] = [];
  for (const hypothesis of tried) {
    const alike = promising.filter(other =>
      degreesBetweenViews(other.pose, hypothesis.pose) < 25 &&
      dot(subtract(other.pose.position, other.pose.center), subtract(hypothesis.pose.position, hypothesis.pose.center)) > 0);
    if (alike.length < 2) promising.push(hypothesis);
    if (promising.length === MAX_SCANNED) break;
  }

  const candidates = promising
    .flatMap(({ pose, cost }) =>
      spins(pose, anchor.shape, spun => pointsError(viewpoint, spun, seenPoints, placed, inWorldFrame, offAxis))
        .map(spun => ({ pose: spun.pose, cost: cost + spun.cost })))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, MAX_SOLVED);

  let best: { cost: number; state: ReturnType<typeof snapshotSolverState> } | null = null;
  for (const { pose } of candidates) {
    restoreSolverState(start);
    costOf(pose);
    if (isFirst) {
      if (inWorldFrame) for (const point of seenPoints) point.optimizedXyz = knownPosition(point) ?? point.optimizedXyz;
    } else {
      setPose(viewpoint, pose);
      seedCircles(scene.circles.filter(circle => !isPlaceable(circle, placed)), views);
    }
    const shared = pointsForSolve(scene.points, views, inWorldFrame);
    solveBriefly(scene, views, viewpoint, shared, inWorldFrame);
    let error = squaredClickError(scene.circles.filter(circle => isPlaceable(circle, views)), views);
    for (const point of shared) error += squaredPointError(point, views);
    const cost = error + preferenceCost(pose, viewpoint, start.cameras.get(viewpoint)?.focalLength);
    if (Number.isFinite(cost) && (!best || cost < best.cost)) {
      best = { cost, state: snapshotSolverState(scene.points, [...views], scene.circles, cost) };
    }
  }
  restoreSolverState(best?.state ?? start);
  return best !== null;
}

/** Whether a turn about the axis of the second circle leaves the first one as it is */
function turnsInPlace(circle: CircleShape, about: CircleShape): boolean {
  const axis = normalize(about.normal);
  const between = subtract(circle.center, about.center);
  const offAxis = Math.hypot(...subtract(between, scale(axis, dot(between, axis))));
  return degreesBetweenAxes(circle.normal, axis) < 1 && offAxis < 0.01 * about.radius;
}

function squaredShapeErrors(anchors: readonly CircleAnchor[], viewpoint: Viewpoint): number {
  const view = new Set([viewpoint]);
  return anchors.reduce((sum, { circle, shape }) => sum + squaredShapeError(circle, shape, view), 0);
}

function setPose(viewpoint: Viewpoint, { position, rotation, focalLength }: Pose): void {
  viewpoint.position = position;
  viewpoint.rotation = rotation;
  viewpoint.focalLength = focalLength;
}

/** Every pose that shows the anchor circle as it was clicked, but for the turn about its axis */
function poses(
  viewpoint: Viewpoint,
  { circle, shape }: CircleAnchor,
  mate: Circle | null,
  findsFocalLength: boolean
): Pose[] {
  const original = viewpoint.focalLength;
  const longSide = Math.max(viewpoint.imageWidth, viewpoint.imageHeight);
  const focalLengths = findsFocalLength ? [original, ...FOCAL_LADDER.map(step => step * longSide)] : [original];
  const axis = normalize(shape.normal);
  const clicks = circle.clicks.in(viewpoint);
  const result = focalLengths.flatMap(focalLength => {
    viewpoint.focalLength = focalLength;
    return circleViews(clicks, viewpoint).flatMap(view => {
      const known = mate && knownPosition(mate.center);
      const height = mate && known ? heightInRadii(view, mate, circle, viewpoint) : 0;
      const isRuler = known && height !== 0 && knownPosition(circle.center) !== null;
      const radius = isRuler && !circle.radiusIsKnown ? distance(shape.center, known) / Math.abs(height) : shape.radius;
      return [1, -1].map((side): Pose => {
        const rotation = shortestTurn(axis, scale(view.normal, side));
        const toCenter = quaternionRotateVector(quaternionInverse(rotation), scale(view.center, radius));
        const center = known && !isRuler ? subtract(known, scale(axis, side * height * radius)) : shape.center;
        return { position: subtract(center, toCenter), rotation, focalLength, radius, center };
      });
    });
  });
  viewpoint.focalLength = original;
  return result;
}

/**
 * Another circle on the same axis with a known center. It gives the size when only the anchor's center is known too,
 * and the place when only the anchor's radius is.
 */
function axisMateFor(circle: Circle, viewpoint: Viewpoint, circles: readonly Circle[]): Circle | null {
  const line = normalLine(circle);
  if (!line || circle.radiusIsKnown === (knownPosition(circle.center) !== null)) return null;
  return circles.find(other =>
    other.center !== circle.center &&
    (other.center === line.pointA || other.center === line.pointB || line.coincidentPoints.has(other.center)) &&
    knownPosition(other.center) !== null &&
    other.clicks.in(viewpoint).length >= MIN_CLICKS_TO_PLACE) ?? null;
}

/** How far the mate's center is from the circle's along the seen normal, in radii of the circle */
function heightInRadii(view: UnitCircleView, mate: Circle, circle: Circle, viewpoint: Viewpoint): number {
  const across = (v: Vec3Array): Vec3Array => subtract(v, scale(view.normal, dot(v, view.normal)));
  const here = across(view.center);
  const heights = circleViews(mate.clicks.in(viewpoint), viewpoint).map(other => {
    const there = across(other.center);
    // Both centers are on one axis: they differ only along the normal
    const proportion = mate.radiusOwner === circle.radiusOwner ? 1 : dot(here, there) / Math.max(dot(there, there), 1e-12);
    const between = subtract(scale(other.center, proportion), view.center);
    return { height: dot(between, view.normal), apart: distance(here, scale(there, proportion)) };
  });
  const [best] = heights.sort((a, b) => a.apart - b.apart);
  return best?.height ?? 0;
}

/** The rotation that takes one unit vector to another the shortest way */
function shortestTurn(from: Vec3Array, to: Vec3Array): [number, number, number, number] {
  const w = 1 + dot(from, to);
  const axis = w > 1e-9 ? cross(from, to) : normalize(cross(from, Math.abs(from[0]) < 0.8 ? [1, 0, 0] : UP));
  const length = Math.hypot(w > 1e-9 ? w : 0, ...axis);
  return [(w > 1e-9 ? w : 0) / length, axis[0] / length, axis[1] / length, axis[2] / length];
}

function turnAbout(pose: Pose, { center, normal }: CircleShape, angle: number): Pose {
  const axis = scale(normalize(normal), Math.sin(angle / 2));
  const turn: [number, number, number, number] = [Math.cos(angle / 2), axis[0], axis[1], axis[2]];
  return {
    position: add(center, quaternionRotateVector(turn, subtract(pose.position, center))),
    rotation: quaternionMultiply(pose.rotation, quaternionInverse(turn)),
    focalLength: pose.focalLength,
    radius: pose.radius,
    center: pose.center,
  };
}

/** The one or two turns about the anchor's axis that suit the points best; the turn as it is when nothing tells. */
function spins(pose: Pose, shape: CircleShape, costOf: (pose: Pose) => number): Hypothesis[] {
  const scanned = Array.from({ length: SPIN_STEPS }, (_, i) => {
    const turned = turnAbout(pose, shape, (2 * Math.PI * i) / SPIN_STEPS);
    return { pose: turned, cost: costOf(turned) };
  });
  const isMinimum = (i: number): boolean =>
    scanned[i].cost < scanned[(i + SPIN_STEPS - 1) % SPIN_STEPS].cost &&
    scanned[i].cost <= scanned[(i + 1) % SPIN_STEPS].cost;
  const minima = scanned.filter((_, i) => isMinimum(i)).sort((a, b) => a.cost - b.cost);
  return minima.length > 0 ? minima.slice(0, 2) : [scanned[0]];
}

/** How badly a turned pose fits what is off the axis: known points, points other cameras see, placed circles */
function pointsError(
  viewpoint: Viewpoint,
  pose: Pose,
  points: readonly WorldPoint[],
  placed: ReadonlySet<Viewpoint>,
  inWorldFrame: boolean,
  offAxis: readonly CircleAnchor[]
): number {
  setPose(viewpoint, pose);
  const camera = cameraPoseOf(viewpoint);
  const view = new Set([viewpoint]);
  let total = 0;
  const compare = (position: Vec3Array, { u, v }: ImagePoint): void => {
    const pixel = projectPointToPixel(position, camera.position, camera.rotation, camera.intrinsics);
    total += pixel
      ? Math.min(MAX_SQUARED_POINT_ERROR, (pixel[0] - u) ** 2 + (pixel[1] - v) ** 2)
      : MAX_SQUARED_POINT_ERROR;
  };

  for (const point of points) {
    const [here] = imagePointsIn(point, view);
    const known = inWorldFrame ? knownPosition(point) : null;
    if (known) {
      compare(known, here);
      continue;
    }
    // Where another camera's ray to the point passes this one's
    for (const there of imagePointsIn(point, placed)) {
      const ray = pixelToWorldRay(there.u, there.v, there.viewpoint);
      const along = alongFirst(
        there.viewpoint.position, ray, viewpoint.position, pixelToWorldRay(here.u, here.v, viewpoint));
      if (along !== null && along > 0) compare(add(there.viewpoint.position, scale(ray, along)), here);
      else total += MAX_SQUARED_POINT_ERROR;
    }
  }
  return total + Math.min(squaredShapeErrors(offAxis, viewpoint), 1e6);
}

/** Tells poses apart that fit equally well: upright, looking from above, with a focal length near the present one */
function preferenceCost({ position, rotation, focalLength }: Pose, viewpoint: Viewpoint, present = focalLength): number {
  const down = quaternionRotateVector(quaternionInverse(rotation), [0, 1, 0]);
  const tilt = (1 + dot(down, UP)) / 2 + (position[1] < 0 ? 0.5 : 0);
  return 0.05 * viewpoint.imageWidth / 1000 * (tilt + 0.2 * Math.abs(Math.log(focalLength / present)));
}

function degreesBetweenViews(a: Pose, b: Pose): number {
  const forward = ({ rotation }: Pose): Vec3Array => quaternionRotateVector(quaternionInverse(rotation), [0, 0, 1]);
  return degreesBetweenAxes(forward(a), forward(b));
}

/** The points that say something about the cameras: at a known position, or seen by two of them */
function pointsForSolve(points: readonly WorldPoint[], views: ReadonlySet<Viewpoint>, inWorldFrame: boolean): WorldPoint[] {
  return points.filter(point => {
    const seen = imagePointsIn(point, views);
    if (seen.length === 0) return false;
    if (inWorldFrame && knownPosition(point)) return true;
    if (seen.length < 2 || knownPosition(point)) return false;
    triangulate(point, views);
    return point.optimizedXyz !== undefined;
  });
}

function triangulate(point: WorldPoint, views: ReadonlySet<Viewpoint>): void {
  const seen = imagePointsIn(point, views);
  for (let j = 1; j < seen.length; j++) {
    const result = triangulateRayRay(seen[0], seen[j], seen[0].viewpoint, seen[j].viewpoint,
      distance(seen[0].viewpoint.position, seen[j].viewpoint.position));
    if (!result) continue;
    point.optimizedXyz = result.worldPoint;
    return;
  }
}

function solveBriefly(
  { circles, lines, findsFocalLength }: CircleScene,
  views: ReadonlySet<Viewpoint>,
  added: Viewpoint,
  points: readonly WorldPoint[],
  inWorldFrame: boolean
): void {
  const system = new ConstraintSystem({
    maxIterations: 30,
    optimizeCameraIntrinsics: camera => camera === added && findsFocalLength(added),
  });
  const involved = circles.filter(circle => isPlaceable(circle, views));
  const members = new Set(points);
  for (const circle of involved) {
    members.add(circle.center);
    const line = normalLine(circle);
    if (line) {
      members.add(line.pointA);
      members.add(line.pointB);
    }
    system.addCircle(circle);
  }
  members.forEach(point => system.addPoint(point));
  views.forEach(viewpoint => system.addCamera(viewpoint));
  for (const point of members) for (const imagePoint of imagePointsIn(point, views)) system.addImagePoint(imagePoint);
  if (inWorldFrame) {
    for (const line of new Set(involved.map(normalLine))) if (line) system.addLine(line);
  }
  system.solve({ centerPrincipalPoint: true });
}

/** Start positions for the points the new cameras are the first to show, or show from a second side */
function placePoints(scene: CircleScene, before: ReadonlySet<Viewpoint>, views: ReadonlySet<Viewpoint>): void {
  const byCircles = new Set(scene.circles.filter(circle => isPlaceable(circle, views)).flatMap(circle => {
    const line = normalLine(circle);
    return line ? [circle.center, line.pointA, line.pointB] : [circle.center];
  }));
  for (const point of scene.points) {
    if (byCircles.has(point)) continue;
    const seenBefore = imagePointsIn(point, before).length;
    if (before.size > 0 && (seenBefore >= 2 || imagePointsIn(point, views).length === seenBefore)) continue;
    if (seenBefore > 0 && imagePointsIn(point, views).length < 2) continue;
    point.optimizedXyz = before.size > 0 ? knownPosition(point) ?? undefined : undefined;
    if (!point.optimizedXyz) triangulate(point, views);
  }
  initializeSingleCameraPoints(scene.points, scene.lines, scene.constraints, new Set(views), { verbose: false });
  const [anywhere] = byCircles;
  for (const point of scene.points) point.optimizedXyz ??= knownPosition(point) ?? anywhere.optimizedXyz;
}

/** Brings a scene built around one circle to the size and place the project gives it. */
function fitFrame({ circles, points, lines }: CircleScene, views: ReadonlySet<Viewpoint>): void {
  const involved = circles.filter(circle => isPlaceable(circle, views));
  const fixedCenter = involved.map(circle => circle.center).find(center => knownPosition(center));
  const origin = fixedCenter?.optimizedXyz ?? [0, 0, 0];

  const ratio = involved.some(circle => circle.radiusIsKnown) ? 1 : knownSizeRatio(points, lines, views);
  const resize = (position: Vec3Array): Vec3Array => add(origin, scale(subtract(position, origin), ratio));
  let shift: Vec3Array = [0, 0, 0];
  if (!fixedCenter) {
    const anchor = points.find(point => knownPosition(point) && imagePointsIn(point, views).length > 0);
    const known = anchor && knownPosition(anchor);
    if (anchor && known) {
      const seen = imagePointsIn(anchor, views);
      // One view leaves the depth open: take the place on the ray nearest to the circle
      const [{ u, v, viewpoint }] = seen;
      const ray = pixelToWorldRay(u, v, viewpoint);
      const center = involved[0].center.optimizedXyz ?? origin;
      const position = seen.length > 1 && anchor.optimizedXyz
        ? anchor.optimizedXyz
        : add(viewpoint.position, scale(ray, dot(subtract(center, viewpoint.position), ray)));
      shift = subtract(known, resize(position));
    }
  }
  for (const viewpoint of views) viewpoint.position = add(resize(viewpoint.position), shift);
  for (const point of points) {
    if (point.optimizedXyz) point.optimizedXyz = knownPosition(point) ?? add(resize(point.optimizedXyz), shift);
  }
  for (const owner of new Set(circles.map(circle => circle.radiusOwner))) {
    if (owner.optimizedRadius) owner.optimizedRadius *= ratio;
  }
}

function knownSizeRatio(points: readonly WorldPoint[], lines: readonly Line[], views: ReadonlySet<Viewpoint>): number {
  for (const { targetLength, pointA, pointB } of lines) {
    if (!targetLength || !pointA.optimizedXyz || !pointB.optimizedXyz) continue;
    const length = distance(pointA.optimizedXyz, pointB.optimizedXyz);
    if (length > 0) return targetLength / length;
  }
  const known = points.filter(point => knownPosition(point) && point.optimizedXyz && imagePointsIn(point, views).length > 1);
  const [a, b] = [known[0], known[known.length - 1]];
  if (known.length < 2 || !a.optimizedXyz || !b.optimizedXyz) return 1;
  const [knownA, knownB] = [knownPosition(a), knownPosition(b)];
  const length = distance(a.optimizedXyz, b.optimizedXyz);
  return knownA && knownB && length > 0 ? distance(knownA, knownB) / length : 1;
}
