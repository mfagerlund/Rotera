/**
 * What gives a project its absolute scale, and how the scale reaches a world anchor of unknown size.
 *
 * The corners of an anchor of unknown size are locked at an arbitrary edge, so that the solver has a fixed
 * world to work in. Once a length is known somewhere, the locked corners are scaled to agree with it.
 */

import { DistanceConstraint } from '../entities/constraints/distance-constraint';
import { FixedPointConstraint } from '../entities/constraints/fixed-point-constraint';
import type { ArucoMarker } from '../entities/aruco-marker';
import type { Project } from '../entities/project';
import { Serialization } from '../entities/Serialization';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { distance } from '../utils/vec3';
import { scaleScene } from './initialization-phases';
import { meanSide, solvedCornerPositions } from './marker-pose';
import { log } from './optimization-logger';

/** A length the user stated, and the same length as solved */
interface ScaleSource {
  target: number;
  /** For each thing it is measured on, the photos that show it */
  photos: ReadonlyArray<readonly Viewpoint[]>;
  /** Null while it is not solved */
  measure: () => number | null;
}

function photosOf(point: WorldPoint): Viewpoint[] {
  return Array.from(point.imagePoints, ip => ip.viewpoint as Viewpoint);
}

/** Anchors whose locked corners have an arbitrary scale */
function unsizedAnchors(project: Project): ArucoMarker[] {
  return Array.from(project.arucoMarkers).filter(marker => marker.size === null && marker.isAnchored);
}

/** Coordinates the user stated in world units, so not the arbitrary ones of an anchor of unknown size. */
function statedCoordinates(project: Project): Array<{ point: WorldPoint; xyz: readonly (number | null)[] }> {
  const arbitrary = new Set(unsizedAnchors(project).flatMap(marker => [...marker.corners]));
  const locked = Array.from(project.worldPoints)
    .filter(point => !arbitrary.has(point))
    .map(point => ({ point, xyz: point.lockedXyz }));
  const fixed = Array.from(project.constraints)
    .filter((constraint): constraint is FixedPointConstraint => constraint instanceof FixedPointConstraint)
    .map(constraint => ({ point: constraint.point, xyz: constraint.targetXyz }));
  return [...locked, ...fixed];
}

function statedDistances(project: Project): ScaleSource[] {
  const between = (target: number, a: WorldPoint, b: WorldPoint): ScaleSource => ({
    target,
    photos: [a, b].map(photosOf),
    measure: () => (a.optimizedXyz && b.optimizedXyz ? distance(a.optimizedXyz, b.optimizedXyz) : null),
  });
  const lines = Array.from(project.lines).map(line => between(line.targetLength ?? 0, line.pointA, line.pointB));
  const constraints = Array.from(project.constraints)
    .filter((constraint): constraint is DistanceConstraint => constraint instanceof DistanceConstraint)
    .map(constraint => between(constraint.targetDistance, constraint.pointA, constraint.pointB));
  const markers = Array.from(project.arucoMarkers).map((marker): ScaleSource => ({
    target: marker.size ?? 0,
    photos: marker.corners.map(photosOf),
    measure: () => {
      const corners = solvedCornerPositions(marker.corners);
      return corners && meanSide(corners);
    },
  }));
  // The last solved radius, which a radius entered since then has not replaced
  const circles = Array.from(project.circles).filter(circle => circle.clicks.size > 0).map((circle): ScaleSource => ({
    target: circle.radiusOwner.knownRadius ?? 0,
    photos: [circle.viewpoints],
    measure: () => circle.radiusOwner.optimizedRadius,
  }));
  return [...lines, ...constraints, ...markers, ...circles].filter(source => source.target > 0);
}

/** True when some length in the project is known, so that solved distances are in the world unit. */
export function hasAbsoluteScale(project: Project): boolean {
  if (statedDistances(project).length > 0) return true;
  // An anchor of unknown size still fixes the origin, so one coordinate away from it is a length
  const hasOrigin = unsizedAnchors(project).length > 0;
  const coordinates = statedCoordinates(project);
  return [0, 1, 2].some(axis => {
    const values = coordinates.flatMap(({ xyz }) => xyz[axis] ?? []);
    return new Set(hasOrigin ? [0, ...values] : values).size > 1;
  });
}

/** Every stated length, measured in a world whose origin an anchor fixes. */
function scaleSources(project: Project): ScaleSource[] {
  const coordinates = statedCoordinates(project).flatMap(({ point, xyz }) => xyz.flatMap((target, axis): ScaleSource[] =>
    (target ? [{ target, photos: [photosOf(point)], measure: () => point.optimizedXyz?.[axis] ?? null }] : [])));
  return [...statedDistances(project), ...coordinates];
}

/** The factor from solved to stated lengths; null when none is solved. */
function scaleToSources(sources: readonly ScaleSource[]): number | null {
  // What only one photo shows has no depth of its own, so its length says little
  const located = sources.filter(source =>
    source.photos.every(photos => new Set(photos.filter(viewpoint => viewpoint.enabledInSolve)).size >= 2));
  let numerator = 0;
  let denominator = 0;
  for (const source of located.length > 0 ? located : sources) {
    const measured = source.measure();
    if (measured === null) continue;
    numerator += source.target * measured;
    denominator += measured * measured;
  }
  const factor = numerator / denominator;
  return factor > 1e-9 && Number.isFinite(factor) ? factor : null;
}

/** Leaves the project's shape but no length, except the arbitrary ones of its anchors. */
function removeStatedLengths(project: Project): void {
  for (const { point } of statedCoordinates(project)) {
    // Zero is zero at any scale
    const [x, y, z] = point.lockedXyz.map(value => (value === 0 ? 0 : null));
    point.lockedXyz = [x, y, z];
  }
  for (const line of project.lines) line.targetLength = undefined;
  for (const constraint of Array.from(project.constraints)) {
    if (constraint instanceof DistanceConstraint || constraint instanceof FixedPointConstraint) project.removeConstraint(constraint);
  }
  for (const marker of project.arucoMarkers) marker.setSize(null);
  // Not on a circle that shares a radius: it has none of its own to remove
  for (const circle of project.circles) if (circle.knownRadius !== null) circle.setKnownRadius(null);
  project.propagateInferences();
}

function scaleAnchors(project: Project, anchors: readonly ArucoMarker[], factor: number): void {
  for (const anchor of anchors) anchor.scaleLockedCorners(factor);
  project.propagateInferences();
}

/**
 * Before a full solve: scales the locked corners of an anchor of unknown size to the lengths the project states.
 * They are compared with a solve of a copy without any, since the arbitrary edge would contradict them.
 *
 * @returns The factor applied, or null when there was nothing to do
 */
export async function fitAnchorToStatedLengths(
  project: Project,
  solve: (copy: Project) => Promise<unknown>
): Promise<number | null> {
  const anchors = unsizedAnchors(project);
  if (anchors.length === 0 || scaleSources(project).length === 0) return null;

  const copy = Serialization.deserialize(Serialization.serialize(project));
  const sources = scaleSources(copy);
  removeStatedLengths(copy);
  try {
    await solve(copy);
  } catch (error) {
    // The stated lengths may be what makes it solvable; the real solve then reports what is missing
    log(`[Scale] Could not solve without the stated lengths: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
  const factor = scaleToSources(sources);
  if (factor !== null) scaleAnchors(project, anchors, factor);
  return factor;
}

/** Before a fine-tune, which starts from a solved scene: scales that scene to the lengths the project states. */
export function scaleSolvedSceneToStatedLengths(project: Project): void {
  const anchors = unsizedAnchors(project);
  const factor = anchors.length > 0 ? scaleToSources(scaleSources(project)) : null;
  if (factor === null) return;
  scaleAnchors(project, anchors, factor);
  scaleScene(factor, Array.from(project.worldPoints), Array.from(project.viewpoints));
  for (const circle of project.circles) {
    if (circle.optimizedRadius !== null) circle.setOptimized(circle.optimizedNormal, circle.optimizedRadius * factor);
  }
  log(`[Scale] Anchor marker of unknown size: scale=${factor.toFixed(4)}`);
}
