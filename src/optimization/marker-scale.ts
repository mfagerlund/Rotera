/**
 * The scale of a project whose world anchor is an ArUco marker of unknown size.
 *
 * Such an anchor fixes the origin and the axes, and its locked corners stand at a provisional edge length.
 * Everything else that knows a length would contradict them, so the scene is first solved on a copy with those
 * lengths released. How large they come out next to the provisional edge gives the real edge.
 */

import { Project } from '../entities/project';
import type { WorldPoint } from '../entities/world-point';
import { type ArucoMarker, PROVISIONAL_EDGE } from '../entities/aruco-marker';
import type { Circle } from '../entities/circle';
import { DistanceConstraint } from '../entities/constraints/distance-constraint';
import { FixedPointConstraint } from '../entities/constraints/fixed-point-constraint';
import { Serialization } from '../entities/Serialization';
import { isPlaceable } from './circle-seed';
import { meanSide } from './marker-pose';
import type { OptimizeProjectOptions, OptimizeProjectResult } from './optimize-project/types';

type Vec3 = [number, number, number];

/** A length the user gave: along a line, between two points, of a marker's edge, of a circle's radius, or of a coordinate from the anchor */
interface ScaleSource {
  known: number;
  /** False when the photos leave the measured points free along a ray, so that the length says nothing */
  usable: boolean;
  measure(): number | null;
  release(): void;
}

const SAME_COORDINATE = 1e-9;

/** The anchored marker of unknown size, whose locked corners stand at a provisional edge length */
export function findUnsizedAnchor(project: Project): ArucoMarker | undefined {
  return Array.from(project.arucoMarkers).find(marker => marker.isAnchored && marker.size === null);
}

function distance(a: WorldPoint, b: WorldPoint): number | null {
  const [p, q] = [a.optimizedXyz, b.optimizedXyz];
  return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) : null;
}

function scaleSources(project: Project, anchor: ArucoMarker): ScaleSource[] {
  const reference = anchor.corners[2].getEffectiveXyz() as Vec3;
  const isScaleFree = (value: number | null, axis: number) =>
    value !== null && Math.abs(value - reference[axis]) < SAME_COORDINATE;

  // Two photos place a point; one is enough when something that does not depend on the scale holds it too
  const isPlaced = (point: WorldPoint): boolean => {
    if (anchor.corners.includes(point)) return true;
    const photos = new Set(Array.from(point.imagePoints, ip => ip.viewpoint).filter(vp => vp.enabledInSolve)).size;
    return photos >= 2 || (photos === 1 && (
      point.lockedXyz.some(isScaleFree)
      || Array.from(project.lines).some(line => line.direction !== 'free' && (line.pointA === point || line.pointB === point))));
  };

  const isCirclePlaced = (circle: Circle): boolean => {
    const photos = circle.clicks.viewpoints.filter(vp => vp.enabledInSolve && isPlaceable(circle, new Set([vp]))).length;
    return photos >= 2 || (photos === 1 && isPlaced(circle.center));
  };

  const sources: ScaleSource[] = [];
  for (const line of project.lines) {
    if (line.targetLength === undefined || line.targetLength <= 0) continue;
    sources.push({
      known: line.targetLength,
      usable: isPlaced(line.pointA) && isPlaced(line.pointB),
      measure: () => distance(line.pointA, line.pointB),
      release: () => { line.targetLength = undefined; },
    });
  }

  for (const constraint of project.constraints) {
    if (constraint instanceof DistanceConstraint) {
      const { pointA, pointB, targetDistance } = constraint;
      sources.push({
        known: targetDistance,
        usable: isPlaced(pointA) && isPlaced(pointB),
        measure: () => distance(pointA, pointB),
        release: () => project.removeConstraint(constraint),
      });
    } else if (constraint instanceof FixedPointConstraint) {
      const { point, targetXyz } = constraint;
      targetXyz.forEach((value, axis) => sources.push({
        known: value - reference[axis],
        usable: !isScaleFree(value, axis) && isPlaced(point),
        measure: () => point.optimizedXyz ? point.optimizedXyz[axis] - reference[axis] : null,
        release: () => project.removeConstraint(constraint),
      }));
    }
  }

  for (const marker of project.arucoMarkers) {
    if (marker.size === null) continue;
    sources.push({
      known: marker.size,
      usable: marker.corners.every(isPlaced),
      measure: () => {
        const [tl, tr, br, bl] = marker.corners.map(corner => corner.optimizedXyz);
        return tl && tr && br && bl ? meanSide([tl, tr, br, bl]) : null;
      },
      release: () => marker.setSize(null),
    });
  }

  for (const owner of project.circles) {
    if (owner.knownRadius === null) continue;
    sources.push({
      known: owner.knownRadius,
      usable: Array.from(project.circles).some(circle => circle.radiusOwner === owner && isCirclePlaced(circle)),
      measure: () => owner.radius,
      release: () => owner.setKnownRadius(null),
    });
  }

  for (const point of project.worldPoints) {
    if (anchor.corners.includes(point)) continue;
    point.lockedXyz.forEach((value, axis) => {
      if (value === null || isScaleFree(value, axis)) return;
      sources.push({
        known: value - reference[axis],
        usable: isPlaced(point),
        measure: () => point.optimizedXyz ? point.optimizedXyz[axis] - reference[axis] : null,
        release: () => {
          const [x, y, z] = point.lockedXyz.map((old, i) => (i === axis ? null : old));
          point.lockedXyz = [x, y, z];
        },
      });
    });
  }
  return sources;
}

/** True when the world is anchored to a marker of unknown size and nothing else tells how large it is */
export function isScaleUnknown(project: Project): boolean {
  const anchor = findUnsizedAnchor(project);
  return anchor !== undefined && !scaleSources(project, anchor).some(source => source.usable);
}

/** The anchor's edge length according to the known lengths, by least squares; null when they do not tell */
async function measureAnchorEdge(
  project: Project,
  options: OptimizeProjectOptions,
  optimize: (project: Project, options: OptimizeProjectOptions) => Promise<OptimizeProjectResult>
): Promise<number | null> {
  const copy = Serialization.deserialize(Serialization.serialize(project));
  const anchor = findUnsizedAnchor(copy);
  if (!anchor) return null;
  anchor.setProvisionalEdge(PROVISIONAL_EDGE);
  const sources = scaleSources(copy, anchor);
  sources.forEach(source => source.release());
  copy.propagateInferences();
  await optimize(copy, options);

  let known = 0;
  let measured = 0;
  for (const source of sources) {
    const length = source.usable ? source.measure() : null;
    if (length === null) continue;
    known += source.known * length;
    measured += length * length;
  }
  const edge = PROVISIONAL_EDGE * known / measured;
  return edge > 0 && Number.isFinite(edge) ? edge : null;
}

/**
 * Stands an anchor of unknown size at the edge length the rest of the project gives it, or at the provisional one.
 * Returns a line for the log, and whether the scale is unknown; null when the project has no such anchor.
 */
export async function setAnchorScale(
  project: Project,
  options: OptimizeProjectOptions,
  optimize: (project: Project, options: OptimizeProjectOptions) => Promise<OptimizeProjectResult>
): Promise<{ scaleUnknown: boolean; message: string } | null> {
  const anchor = findUnsizedAnchor(project);
  if (!anchor) return null;
  const edge = isScaleUnknown(project) ? null : await measureAnchorEdge(project, options, optimize);
  anchor.setProvisionalEdge(edge ?? PROVISIONAL_EDGE);
  project.propagateInferences();
  return edge === null
    ? { scaleUnknown: true, message: `[Scale] Unknown: nothing gives a length, so the edge of ${anchor.name} counts as ${PROVISIONAL_EDGE} ${project.worldUnit}` }
    : { scaleUnknown: false, message: `[Scale] The known lengths give ${anchor.name} an edge of ${edge.toFixed(4)} ${project.worldUnit}` };
}
