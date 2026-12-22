/**
 * Starting places for the ends of lines that are marked by clicks along their edge.
 *
 * Two clicks along an edge and the camera span a plane that holds the edge, so an end of the line that no photo
 * shows lies on the plane of every photo the edge is clicked in, and on those of every other edge that meets there.
 * Known coordinates, axis directions and rays to an end that one photo does show join in. All ends are found
 * together by linear least squares.
 */
import type { CurveClick } from '../entities/curve-click';
import type { Line } from '../entities/line';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { pixelToWorldRay } from '../utils/projection';
import { add, alongFirst, cross, distance, dot, magnitude, normalize, scale, subtract } from '../utils/vec3';
import type { Vec3Array } from '../utils/vec3';
import { DampedCholesky } from './analytical/damped-cholesky';
import { log } from './optimization-logger';

const AXIS_VECTORS: Readonly<Record<string, Vec3Array>> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** The axes along which both ends of a line with this direction have the same coordinate */
const SHARED_AXES: Readonly<Record<string, readonly number[]>> = {
  free: [], x: [1, 2], y: [0, 2], z: [0, 1], xy: [2], xz: [1], yz: [0],
};

/** Weight of a first guess against a plane: it only decides what the planes leave open */
const GUESS_WEIGHT = 1e-4;

/** Rays closer together than this (sine of the angle) do not tell which plane they span */
const MIN_SPREAD = 1e-3;

interface Plane {
  normal: Vec3Array;
  through: Vec3Array;
}

interface Ray {
  from: Vec3Array;
  direction: Vec3Array;
}

const rayOf = ({ viewpoint, u, v }: CurveClick): Ray =>
  ({ from: viewpoint.position, direction: pixelToWorldRay(u, v, viewpoint) });

/**
 * Places the ends of lines with edge clicks that fewer than two of the placed cameras show.
 *
 * `placedOtherwise` are points that get their place from something else, like marker corners and circle centers.
 * `inWorldFrame` tells whether coordinates and axis directions mean anything yet: cameras that were placed
 * relative to each other still have to be turned.
 *
 * Returns the ends whose place follows from the clicks; other hidden ends get a place somewhere along their edge.
 */
export function seedEdgeEnds(
  lines: Iterable<Line>,
  placedOtherwise: ReadonlySet<WorldPoint>,
  placed: ReadonlySet<Viewpoint>,
  inWorldFrame: boolean
): Set<WorldPoint> {
  const allLines = Array.from(lines);
  const clicksOf = new Map<Line, CurveClick[]>();
  for (const line of allLines) {
    const clicks = Array.from(line.clicks).filter(click => placed.has(click.viewpoint));
    if (clicks.length > 0) clicksOf.set(line, clicks);
  }
  const determined = new Set<WorldPoint>();
  if (clicksOf.size === 0) return determined;

  const placedClicks = (point: WorldPoint) => Array.from(point.imagePoints).filter(ip => placed.has(ip.viewpoint as Viewpoint));
  const isOpen = (point: WorldPoint): boolean =>
    !point.isFullyConstrained() && placedClicks(point).length < 2 && !placedOtherwise.has(point);
  const open = Array.from(new Set(Array.from(clicksOf.keys()).flatMap(line => [line.pointA, line.pointB]))).filter(isOpen);
  if (open.length === 0) return determined;
  const indexOf = new Map(open.map((point, i) => [point, i * 3]));

  const n = open.length * 3;
  const matrix = new Float64Array(n * n);
  const rhs = new Float64Array(n);
  const addEquation = (terms: ReadonlyArray<readonly [index: number, factor: number]>, value: number, weight = 1): void => {
    for (const [i, a] of terms) {
      rhs[i] += weight * a * value;
      for (const [j, b] of terms) matrix[i * n + j] += weight * a * b;
    }
  };
  const addPlane = (point: WorldPoint, { normal, through }: Plane): void => {
    const at = indexOf.get(point);
    if (at !== undefined) addEquation(normal.map((c, axis) => [at + axis, c] as const), dot(normal, through));
  };

  const guesses = new Map<WorldPoint, Vec3Array>();
  const depth = typicalDepth(allLines, placed, indexOf);
  for (const [line, clicks] of clicksOf) {
    const planes = edgePlanes(line, clicks, inWorldFrame);
    for (const plane of planes) {
      addPlane(line.pointA, plane);
      addPlane(line.pointB, plane);
    }
    const ends = [line.pointA, line.pointB].map(end => indexOf.has(end) ? null : end.optimizedXyz ?? null);
    const [a, b] = clickedStretch(line, clicks, planes, ends, inWorldFrame, depth);
    if (!guesses.has(line.pointA)) guesses.set(line.pointA, a);
    if (!guesses.has(line.pointB)) guesses.set(line.pointB, b);
  }

  for (const [point, at] of indexOf) {
    for (const ip of placedClicks(point)) {
      const viewpoint = ip.viewpoint as Viewpoint;
      const direction = pixelToWorldRay(ip.u, ip.v, viewpoint);
      const side = perpendicularTo(direction);
      addPlane(point, { normal: side, through: viewpoint.position });
      addPlane(point, { normal: cross(direction, side), through: viewpoint.position });
    }
    if (inWorldFrame) {
      point.getEffectiveXyz().forEach((value, axis) => {
        if (value !== null) addEquation([[at + axis, 1]], value);
      });
    }
    guesses.get(point)!.forEach((value, axis) => addEquation([[at + axis, 1]], value, GUESS_WEIGHT));
  }
  if (inWorldFrame) {
    for (const { pointA, pointB, direction } of allLines) {
      const a = indexOf.get(pointA);
      const b = indexOf.get(pointB);
      for (const axis of SHARED_AXES[direction]) {
        if (a !== undefined && b !== undefined) addEquation([[a + axis, 1], [b + axis, -1]], 0);
        else if (a !== undefined && pointB.optimizedXyz) addEquation([[a + axis, 1]], pointB.optimizedXyz[axis]);
        else if (b !== undefined && pointA.optimizedXyz) addEquation([[b + axis, 1]], pointA.optimizedXyz[axis]);
      }
    }
  }

  const solver = new DampedCholesky(n);
  const solution = new Float64Array(n);
  if (!solver.solve(matrix, 0, rhs, solution)) return determined;
  const column = new Float64Array(n);
  const unit = new Float64Array(n);
  for (const [point, at] of indexOf) {
    // What only the guess holds has a variance of 1 / GUESS_WEIGHT
    let looseness = 0;
    for (let axis = 0; axis < 3; axis++) {
      unit.fill(0);
      unit[at + axis] = 1;
      solver.solve(matrix, 0, unit, column);
      looseness = Math.max(looseness, column[at + axis] * GUESS_WEIGHT);
    }
    if (looseness < 0.2) determined.add(point);
    // An end that one photo shows already has a place, which is worth more than a guess
    if (looseness < 0.2 || placedClicks(point).length === 0 || !point.optimizedXyz) {
      point.optimizedXyz = [solution[at], solution[at + 1], solution[at + 2]];
    }
  }
  if (inWorldFrame) placeByLength(clicksOf.keys(), indexOf, determined);
  log(`[Edges] ${clicksOf.size} clicked lines: ${determined.size} of ${open.length} hidden ends follow from their edges`);
  return determined;
}

/** The planes through an edge: one for every photo with two clicks on it, or with one if its direction is known */
function edgePlanes(line: Line, clicks: CurveClick[], inWorldFrame: boolean): Plane[] {
  const planes: Plane[] = [];
  const axis = inWorldFrame ? AXIS_VECTORS[line.direction] : undefined;
  for (const viewpoint of new Set(clicks.map(click => click.viewpoint))) {
    const rays = clicks.filter(click => click.viewpoint === viewpoint).map(click => rayOf(click).direction);
    let widest: Vec3Array = [0, 0, 0];
    for (let i = 0; i < rays.length; i++) {
      for (const other of rays.slice(i + 1)) {
        const normal = cross(rays[i], other);
        if (magnitude(normal) > magnitude(widest)) widest = normal;
      }
    }
    if (magnitude(widest) < MIN_SPREAD && axis) widest = cross(rays[0], axis);
    if (magnitude(widest) >= MIN_SPREAD) planes.push({ normal: normalize(widest), through: viewpoint.position });
  }
  return planes;
}

/** Where along the edge the clicks begin and end, the first of the two nearest to the end that is known */
function clickedStretch(
  line: Line,
  clicks: CurveClick[],
  planes: Plane[],
  [knownA, knownB]: ReadonlyArray<Vec3Array | null>,
  inWorldFrame: boolean,
  depth: number
): [Vec3Array, Vec3Array] {
  const edge = edgeInSpace(line, planes, knownA ?? knownB, inWorldFrame);
  const onEdge = clicks.map(rayOf).map(ray => {
    const along = edge && alongFirst(edge.from, edge.direction, ray.from, ray.direction);
    return edge && along !== null
      ? add(edge.from, scale(edge.direction, along))
      : add(ray.from, scale(ray.direction, depth));
  });
  let stretch: [Vec3Array, Vec3Array] = [onEdge[0], onEdge[0]];
  for (const p of onEdge) {
    for (const q of onEdge) if (distance(p, q) > distance(...stretch)) stretch = [p, q];
  }
  if (distance(...stretch) < 1e-6 * depth) {
    // A single click: any length will do as long as the line has one
    const direction = edge?.direction ?? perpendicularTo(rayOf(clicks[0]).direction);
    stretch = [stretch[0], add(stretch[0], scale(direction, 0.1 * depth))];
  }
  const [p, q] = stretch;
  const known = knownA ?? knownB;
  if (!known) return stretch;
  const far = distance(known, p) > distance(known, q) ? p : q;
  return knownA ? [known, far] : [far, known];
}

/** The endless line an edge is on, null if the clicks so far leave it open */
function edgeInSpace(line: Line, planes: Plane[], known: Vec3Array | null, inWorldFrame: boolean): Ray | null {
  const axis = inWorldFrame ? AXIS_VECTORS[line.direction] : undefined;
  if (axis && known) return { from: known, direction: axis };
  let best: [Plane, Plane] | null = null;
  let widest = MIN_SPREAD;
  for (let i = 0; i < planes.length; i++) {
    for (const other of planes.slice(i + 1)) {
      const angle = magnitude(cross(planes[i].normal, other.normal));
      if (angle > widest) {
        widest = angle;
        best = [planes[i], other];
      }
    }
  }
  if (!best) return null;
  const [p, q] = best;
  const direction = normalize(cross(p.normal, q.normal));
  // From the first camera, straight along the first plane to the second one
  const inPlane = cross(p.normal, direction);
  const reach = dot(subtract(q.through, p.through), q.normal) / dot(inPlane, q.normal);
  return { from: known ?? add(p.through, scale(inPlane, reach)), direction };
}

/** An end that can still slide along its edge goes where the length of the line puts it */
function placeByLength(lines: Iterable<Line>, open: ReadonlyMap<WorldPoint, number>, determined: Set<WorldPoint>): void {
  const isPlaced = (point: WorldPoint): boolean => !open.has(point) || determined.has(point);
  for (const line of lines) {
    if (line.targetLength === undefined || isPlaced(line.pointA) === isPlaced(line.pointB)) continue;
    const [from, to] = isPlaced(line.pointA) ? [line.pointA, line.pointB] : [line.pointB, line.pointA];
    if (!from.optimizedXyz || !to.optimizedXyz || distance(from.optimizedXyz, to.optimizedXyz) < 1e-9) continue;
    const direction = normalize(subtract(to.optimizedXyz, from.optimizedXyz));
    to.optimizedXyz = add(from.optimizedXyz, scale(direction, line.targetLength));
  }
}

/** How far the cameras are from what they look at: the median distance to the ends of lines that are placed */
function typicalDepth(lines: Line[], placed: ReadonlySet<Viewpoint>, open: ReadonlyMap<WorldPoint, number>): number {
  const distances: number[] = [];
  for (const point of new Set(lines.flatMap(line => [line.pointA, line.pointB]))) {
    if (open.has(point) || !point.optimizedXyz) continue;
    for (const viewpoint of placed) distances.push(distance(viewpoint.position, point.optimizedXyz));
  }
  if (distances.length === 0) return 10;
  distances.sort((a, b) => a - b);
  return distances[distances.length >> 1] || 1;
}

function perpendicularTo(direction: Vec3Array): Vec3Array {
  const smallest = direction.map(Math.abs).indexOf(Math.min(...direction.map(Math.abs)));
  return normalize(cross(direction, [0, 1, 2].map(axis => axis === smallest ? 1 : 0) as Vec3Array));
}
