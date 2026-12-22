/**
 * Iterative camera initialization using PnP with bundle adjustment refinement.
 *
 * Provides initializeCameraWithPnP for robust camera pose estimation from
 * known 3D-2D correspondences with multi-directional initialization.
 */

import type { IViewpoint, IWorldPoint } from '../../entities/interfaces';
import type { Viewpoint } from '../../entities/viewpoint';
import type { WorldPoint } from '../../entities/world-point';
import type { Project } from '../../entities/project';
import { ConstraintSystem } from '../constraint-system';
import { addPointsAndCameras } from '../known-geometry';
import { projectPointToPixel } from '../analytical/project-point-plain';
import { viewpointIntrinsics } from '../../utils/projection';
import { log, logOnce } from '../optimization-logger';
import { add, cross, dot, magnitude, normalize, subtract } from '../../utils/vec3';
import { quaternionInverse, quaternionMultiply, quaternionRotateVector } from '../../utils/quaternion';

export interface PnPInitializationResult {
  success: boolean;
  reliable: boolean;
  finalReprojectionError?: number;
  reason?: string;
}

/** A camera needs this many points for a reliable centroid. */
const MIN_POINTS = 3;

/** What is known already when a camera is placed after others. */
export interface KnownScene {
  project: Project;
  /** The cameras that have a place. They keep it. */
  cameras: ReadonlySet<Viewpoint>;
}

/**
 * Initialize an additional camera using iterative PnP optimization.
 *
 * Algorithm:
 * 1. Start on each of six sides of the points
 * 2. Refine the camera pose from there. Without a known scene that uses fully constrained points only.
 *    With one it also uses the points other cameras see, or all points when those are too few. They move
 *    along so that they keep fitting those cameras' clicks and the project's lines, markers and constraints.
 * 3. Keep the pose that has the most points in front and then fits best
 *
 * This approach is robust and leverages our existing optimization infrastructure.
 *
 * Returns:
 * - success: true if pose was computed
 * - reliable: true if the result appears reasonable (not a degenerate solution)
 * - finalReprojectionError: the final reprojection error in pixels
 */
export function initializeCameraWithPnP(
  viewpoint: IViewpoint,
  allWorldPoints: Set<IWorldPoint>,
  known?: KnownScene
): PnPInitializationResult {
  const vpConcrete = viewpoint as Viewpoint;

  const isSeenOrLocked = (wp: WorldPoint): boolean => wp.isFullyConstrained() ||
    (known !== undefined && Array.from(wp.imagePoints).some(ip => known.cameras.has(ip.viewpoint as Viewpoint)));
  const clickedPoints = Array.from(vpConcrete.imagePoints, ip => ip.worldPoint as WorldPoint).filter(wp => wp.optimizedXyz);

  // With too few points that are locked or seen by a placed camera, the lines and constraints between the others must do
  const usesAllPoints = known !== undefined && clickedPoints.filter(isSeenOrLocked).length < MIN_POINTS;
  const isKnown = (wp: WorldPoint): boolean => usesAllPoints || isSeenOrLocked(wp);

  const reliableWorldPoints = new Set(clickedPoints.filter(isKnown));
  const constrainedPoints = Array.from(reliableWorldPoints, wp => wp.optimizedXyz!);

  // The points that take part in the search, and where each attempt starts them
  const solvedPoints = new Set(reliableWorldPoints);
  if (known) {
    for (const wp of known.project.worldPoints) {
      if (wp.optimizedXyz && isKnown(wp)) solvedPoints.add(wp);
    }
  }
  const startPositions = new Map(Array.from(solvedPoints, wp => [wp, wp.optimizedXyz!] as const));
  const putPoints = (positions: ReadonlyMap<WorldPoint, [number, number, number]>): void =>
    positions.forEach((xyz, wp) => { wp.optimizedXyz = [...xyz]; });

  if (constrainedPoints.length < MIN_POINTS) {
    const pointType = known ? 'triangulated' : 'constrained';
    logOnce(`PnP: Camera ${vpConcrete.name} has only ${constrainedPoints.length} ${pointType} points (need ${MIN_POINTS})`);
    return { success: false, reliable: false, reason: `Not enough ${pointType} points (have ${constrainedPoints.length}, need ${MIN_POINTS})` };
  }

  // Use constrained points for centroid (reliable positions)
  const centroid: [number, number, number] = [0, 0, 0];
  for (const pt of constrainedPoints) {
    centroid[0] += pt[0];
    centroid[1] += pt[1];
    centroid[2] += pt[2];
  }
  centroid[0] /= constrainedPoints.length;
  centroid[1] /= constrainedPoints.length;
  centroid[2] /= constrainedPoints.length;

  let maxDist = 0;
  for (const pt of constrainedPoints) {
    const dx = pt[0] - centroid[0];
    const dy = pt[1] - centroid[1];
    const dz = pt[2] - centroid[2];
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    maxDist = Math.max(maxDist, dist);
  }

  const cameraDistance = Math.max(maxDist * 2.5, 10);
  // Compact: centroid, maxDist, camDist on one line
  log(`  ${constrainedPoints.length} pts, centroid=[${centroid.map(x => x.toFixed(2)).join(',')}], maxD=${maxDist.toFixed(2)}, camD=${cameraDistance.toFixed(2)}`);

  interface Attempt {
    /** How badly everything in the search fits, for ranking the attempts. */
    residual: number;
    /** Mean distance between this camera's clicks and its points, in pixels. */
    error: number;
    pointsInFront: number;
    position: [number, number, number];
    rotation: [number, number, number, number];
    points: Map<WorldPoint, [number, number, number]>;
    iterations: number;
  }

  function runPnPFromDirection(position: [number, number, number], rotation: [number, number, number, number]): Attempt {
    vpConcrete.position = position;
    vpConcrete.rotation = rotation;
    putPoints(startPositions);

    const system = new ConstraintSystem({
      maxIterations: 100,
      tolerance: 1e-6,
      damping: 10.0,
      verbose: false,
    });

    if (known) {
      addPointsAndCameras(system, known.project, solvedPoints, new Set([...known.cameras, vpConcrete]), known.cameras);
    } else {
      solvedPoints.forEach(wp => system.addPoint(wp));
      system.addCamera(vpConcrete);
      for (const ip of vpConcrete.imagePoints) {
        if (solvedPoints.has(ip.worldPoint as WorldPoint)) system.addImagePoint(ip);
      }
    }

    const result = system.solve();

    // Renormalize quaternion to prevent drift during optimization
    const [w, x, y, z] = vpConcrete.rotation;
    const mag = Math.sqrt(w * w + x * x + y * y + z * z);
    if (mag > 1e-6) {
      const invMag = 1.0 / mag;
      vpConcrete.rotation = [w * invMag, x * invMag, y * invMag, z * invMag];
    }

    return {
      residual: result.residual,
      error: computeReprojectionError(vpConcrete, reliableWorldPoints),
      pointsInFront: countPointsInFront(),
      position: [...vpConcrete.position] as [number, number, number],
      rotation: [...vpConcrete.rotation] as [number, number, number, number],
      points: new Map(Array.from(solvedPoints, wp => [wp, [...wp.optimizedXyz!]])),
      iterations: result.iterations
    };
  }

  // Points the camera can see from here, where the attempt left them
  function countPointsInFront(): number {
    const intrinsics = viewpointIntrinsics(vpConcrete);
    return Array.from(reliableWorldPoints)
      .filter(wp => projectPointToPixel(wp.optimizedXyz!, vpConcrete.position, vpConcrete.rotation, intrinsics))
      .length;
  }

  const initialError = computeReprojectionError(vpConcrete);
  const sides: Array<{ offset: [number, number, number]; rotation: [number, number, number, number] }> = [
    { offset: [0, 0, -cameraDistance], rotation: LOOK_ALONG_PLUS_Z },
    { offset: [0, 0, cameraDistance], rotation: rollHalfTurn([0, 0, 1, 0]) },
    { offset: [-cameraDistance, 0, 0], rotation: rollHalfTurn([0.707, 0, -0.707, 0]) },
    { offset: [cameraDistance, 0, 0], rotation: rollHalfTurn([0.707, 0, 0.707, 0]) },
    { offset: [0, -cameraDistance, 0], rotation: rollHalfTurn([0.707, 0.707, 0, 0]) },
    { offset: [0, cameraDistance, 0], rotation: rollHalfTurn([0.707, -0.707, 0, 0]) },
  ];
  const better = (a: Attempt, b: Attempt): Attempt =>
    b.pointsInFront > a.pointsInFront || (b.pointsInFront === a.pointsInFront && b.residual < a.residual) ? b : a;
  let result = sides
    .map(({ offset, rotation }) => runPnPFromDirection(add(centroid, offset), rotation))
    .reduce(better);

  // Points in one plane, or near it, look much the same when the plane tilts the other way, and the search may have ended there
  const twin = tiltedTheOtherWay(Array.from(reliableWorldPoints, wp => result.points.get(wp)!), centroid, result.position, result.rotation);
  if (twin) result = better(result, runPnPFromDirection(twin.position, twin.rotation));

  const finalError = result.error;
  vpConcrete.position = result.position;
  vpConcrete.rotation = result.rotation;
  putPoints(result.points);

  log(`PnP: ${vpConcrete.name} (${constrainedPoints.length} pts): err ${initialError.toFixed(0)}→${finalError.toFixed(1)}px, ${result.iterations} iters, pos=[${vpConcrete.position.map(x => x.toFixed(1)).join(',')}]`);

  // Validate the result to detect degenerate solutions
  // A degenerate solution typically has:
  // 1. Camera drifted far from initial estimate (placed very far away)
  // 2. Final error that's still too high to be useful
  // 3. Points behind the camera
  // 4. Degenerate quaternion (magnitude far from 1)

  let reliable = true;
  let reason: string | undefined;

  // Check 0: Verify quaternion is well-normalized (detect degenerate solutions)
  // A degenerate quaternion has |q| far from 1, which produces invalid rotations
  const [qw, qx, qy, qz] = vpConcrete.rotation;
  const quatMag = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
  if (quatMag < 0.5 || quatMag > 2.0) {
    reliable = false;
    reason = `Degenerate quat |q|=${quatMag.toFixed(2)}`;
    vpConcrete.rotation = [1, 0, 0, 0];
  } else if (Math.abs(quatMag - 1.0) > 0.01) {
    const invMag = 1.0 / quatMag;
    vpConcrete.rotation = [qw * invMag, qx * invMag, qy * invMag, qz * invMag];
  }

  // Check 1: Verify camera didn't drift too far from initial position estimate
  // A degenerate solution often places the camera very far away where all points
  // project to nearly the same location, achieving low reprojection error incorrectly.
  const finalDx = vpConcrete.position[0] - centroid[0];
  const finalDy = vpConcrete.position[1] - centroid[1];
  const finalDz = vpConcrete.position[2] - centroid[2];
  const finalDistFromCentroid = Math.sqrt(finalDx * finalDx + finalDy * finalDy + finalDz * finalDz);
  const distanceRatio = finalDistFromCentroid / cameraDistance;

  // Check: camera too close to centroid (inside the point cloud).
  // PnP can converge to centroid where no points project validly, giving 0px error.
  const minDistanceRatio = 0.1;
  if (distanceRatio < minDistanceRatio && reliable) {
    reliable = false;
    reason = `Camera inside point cloud (dist=${finalDistFromCentroid.toFixed(1)} vs scene=${cameraDistance.toFixed(1)})`;
    log(`  WARN: ${reason} - resetting to initial`);
    vpConcrete.position = [centroid[0], centroid[1], centroid[2] - cameraDistance];
    vpConcrete.rotation = LOOK_ALONG_PLUS_Z;
  }

  const maxDistanceRatio = 15.0; // Allow up to 15x the initial estimate (generous because heuristic is rough)
  if (distanceRatio > maxDistanceRatio) {
    reliable = false;
    reason = `Camera drifted ${distanceRatio.toFixed(0)}x (${finalDistFromCentroid.toFixed(0)} vs expected ${cameraDistance.toFixed(0)})`;
    log(`  WARN: ${reason} - resetting to initial`);

    // Reset to initial position since the optimization diverged
    vpConcrete.position = [centroid[0], centroid[1], centroid[2] - cameraDistance];
    vpConcrete.rotation = LOOK_ALONG_PLUS_Z;
  }

  // Check 2: If final error is still very high, the result is unreliable
  const maxAcceptableError = 80; // pixels
  if (finalError > maxAcceptableError && reliable) {
    reliable = false;
    reason = `Final error ${finalError.toFixed(0)}px > ${maxAcceptableError}px`;
  }

  // Check 3: Verify that most constrained points are in front of the camera
  if (result.pointsInFront < constrainedPoints.length * 0.5 && reliable) {
    reliable = false;
    reason = `Only ${result.pointsInFront}/${constrainedPoints.length} points in front of camera`;
    log(`  WARNING: ${reason}`);
  }

  if (!reliable) putPoints(startPositions);

  return {
    success: true,
    reliable,
    finalReprojectionError: finalError,
    reason
  };
}

/**
 * The other pose from which points in one plane give nearly the same image: the plane's normal, seen from the
 * camera, mirrored in the line of sight to the centroid. For points a little off the plane it is where to look
 * for the other minimum. Null when the points are in line, or further than a tenth of their extent from one plane:
 * those have no such twin.
 */
function tiltedTheOtherWay(
  points: Array<[number, number, number]>,
  centroid: [number, number, number],
  position: [number, number, number],
  rotation: [number, number, number, number]
): { position: [number, number, number]; rotation: [number, number, number, number] } | null {
  const arms = points.map(point => subtract(point, centroid));
  const extent = Math.max(...arms.map(magnitude));
  let normal: [number, number, number] = [0, 0, 0];
  for (const arm of arms) {
    const candidate = cross(arms[0], arm);
    if (magnitude(candidate) > magnitude(normal)) normal = candidate;
  }
  if (magnitude(normal) < 1e-3 * extent * extent) return null;
  normal = normalize(normal);
  if (arms.some(arm => Math.abs(dot(arm, normal)) > 0.1 * extent)) return null;

  const toCentroid = quaternionRotateVector(rotation, subtract(centroid, position));
  if (magnitude(toCentroid) < 1e-9) return null;

  // Half a turn about the normal, then half a turn about the line of sight
  const sight = normalize(toCentroid);
  const twin = quaternionMultiply([0, ...sight], quaternionMultiply(rotation, [0, ...normal]));
  return { position: subtract(centroid, quaternionRotateVector(quaternionInverse(twin), toCentroid)), rotation: twin };
}

/**
 * Rolls a world-to-camera rotation 180 degrees about the camera's optical axis.
 * The camera frame is x right, y down, z forward, so a pose whose image should have
 * world +Y pointing up is the plain look-direction rotation rolled half a turn.
 */
function rollHalfTurn(q: [number, number, number, number]): [number, number, number, number] {
  const [w, x, y, z] = q;
  return [-z, -y, x, w];
}

/** At -Z from the scene, looking along world +Z with world +Y up in the image. */
const LOOK_ALONG_PLUS_Z = rollHalfTurn([1, 0, 0, 0]);

function computeReprojectionError(vp: Viewpoint, reliablePoints?: Set<WorldPoint>): number {
  let totalError = 0;
  let count = 0;

  const intrinsics = viewpointIntrinsics(vp);

  for (const ip of vp.imagePoints) {
    const wp = ip.worldPoint as WorldPoint;
    if (!wp.optimizedXyz) continue;
    if (reliablePoints && !reliablePoints.has(wp)) continue;

    try {
      const projected = projectPointToPixel(
        wp.optimizedXyz,
        vp.position,
        vp.rotation,
        intrinsics
      );

      if (projected) {
        const dx = projected[0] - ip.u;
        const dy = projected[1] - ip.v;
        totalError += Math.sqrt(dx * dx + dy * dy);
        count++;
      }
    } catch (e) {
      log(`Error computing reprojection for ${wp.name} @ ${vp.name}: ${e}`);
    }
  }

  return count > 0 ? totalError / count : Infinity;
}
