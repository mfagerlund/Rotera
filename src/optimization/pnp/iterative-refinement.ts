/**
 * Iterative camera initialization using PnP with bundle adjustment refinement.
 *
 * Provides initializeCameraWithPnP for robust camera pose estimation from
 * known 3D-2D correspondences with multi-directional initialization.
 */

import type { IViewpoint, IWorldPoint } from '../../entities/interfaces';
import type { Viewpoint } from '../../entities/viewpoint';
import type { WorldPoint } from '../../entities/world-point';
import { ConstraintSystem } from '../constraint-system';
import { projectPointToPixel } from '../analytical/project-point-plain';
import { viewpointIntrinsics } from '../../utils/projection';
import { log, logOnce } from '../optimization-logger';
import { cross, dot, magnitude, normalize, subtract } from '../../utils/vec3';
import { quaternionInverse, quaternionMultiply, quaternionRotateVector } from '../../utils/quaternion';
import { quaternionToMatrix } from './math-utils';

export interface PnPInitializationResult {
  success: boolean;
  reliable: boolean;
  finalReprojectionError?: number;
  reason?: string;
}

export interface PnPOptions {
  /**
   * If true, use any point with optimizedXyz for PnP, not just fully constrained ones.
   * Use this for "late PnP" cases where points have been triangulated from other cameras.
   * Default: false (only use fully constrained points)
   */
  useTriangulatedPoints?: boolean;

  /**
   * Set of initialized camera names. When provided along with useTriangulatedPoints,
   * only use points visible in 2+ of these cameras (truly triangulated) rather than
   * any point with optimizedXyz (which may include single-camera positions).
   */
  initializedCameraNames?: Set<string>;
}

/**
 * Initialize an additional camera using iterative PnP optimization.
 *
 * Algorithm:
 * 1. Use geometric heuristic for initial guess
 * 2. Refine camera pose using bundle adjustment (world points fixed)
 * 3. Return reprojection error for diagnostics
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
  options: PnPOptions = {}
): PnPInitializationResult {
  const { useTriangulatedPoints = false, initializedCameraNames } = options;
  const vpConcrete = viewpoint as Viewpoint;

  // Helper to check if point is visible in 2+ initialized cameras (truly triangulated)
  // - size===0: No cameras initialized yet (e.g. single-camera late PnP). All points come
  //   from unified initialization (locked/inferred), so allow all.
  // - size===1: Only 1 camera VP-initialized. Phase 6 may have placed remaining points
  //   randomly. Only use fully constrained points to avoid garbage centroids.
  // - size>=2: Check if visible in 2+ initialized cameras (truly triangulated).
  const isTrulyTriangulated = (wp: WorldPoint): boolean => {
    if (!initializedCameraNames || initializedCameraNames.size === 0) {
      return true;
    }
    if (initializedCameraNames.size === 1) {
      return wp.isFullyConstrained();
    }
    let visibleCount = 0;
    for (const ip of wp.imagePoints) {
      if (initializedCameraNames.has(ip.viewpoint.name)) {
        visibleCount++;
        if (visibleCount >= 2) return true;
      }
    }
    return false;
  };

  // Relaxed filter: visible in at least one initialized camera
  const isVisibleInInitializedCamera = (wp: WorldPoint): boolean => {
    if (!initializedCameraNames || initializedCameraNames.size === 0) return true;
    for (const ip of wp.imagePoints) {
      if (initializedCameraNames.has(ip.viewpoint.name)) return true;
    }
    return false;
  };

  // Filter to only use reliably-known world points for PnP.
  // CRITICAL: The solver must ONLY use these points, not all points with optimizedXyz.
  // Points from single-camera initialization have unreliable depth and will poison PnP.
  const constrainedPoints: [number, number, number][] = [];
  const reliableWorldPoints = new Set<WorldPoint>();

  for (const ip of vpConcrete.imagePoints) {
    const wp = ip.worldPoint as WorldPoint;

    let canUsePoint: boolean;
    if (useTriangulatedPoints) {
      canUsePoint = wp.optimizedXyz !== undefined && wp.optimizedXyz !== null;
      // If we have initialized camera info, only use truly triangulated points
      if (canUsePoint && initializedCameraNames) {
        canUsePoint = isTrulyTriangulated(wp);
      }
    } else {
      canUsePoint = wp.optimizedXyz !== undefined && wp.isFullyConstrained();
    }

    if (canUsePoint && wp.optimizedXyz) {
      constrainedPoints.push(wp.optimizedXyz);
      reliableWorldPoints.add(wp);
    }
  }

  // Fallback: if strict filter gives < 3 points, try relaxed filter
  // This handles cases like Crossing where only 1 point is fully constrained
  // but other points are visible in the initialized camera and have optimizedXyz.
  if (constrainedPoints.length < 3 && useTriangulatedPoints && initializedCameraNames) {
    constrainedPoints.length = 0;
    reliableWorldPoints.clear();
    for (const ip of vpConcrete.imagePoints) {
      const wp = ip.worldPoint as WorldPoint;
      if (wp.optimizedXyz && isVisibleInInitializedCamera(wp)) {
        constrainedPoints.push(wp.optimizedXyz);
        reliableWorldPoints.add(wp);
      }
    }
  }

  // Need at least 3 points for reliable centroid
  if (constrainedPoints.length < 3) {
    const pointType = useTriangulatedPoints ? 'triangulated' : 'constrained';
    logOnce(`PnP: Camera ${vpConcrete.name} has only ${constrainedPoints.length} ${pointType} points (need 3)`);
    return { success: false, reliable: false, reason: `Not enough ${pointType} points (have ${constrainedPoints.length}, need 3)` };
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

  // Helper to run PnP optimization with given initial position/rotation.
  // ONLY uses reliableWorldPoints to prevent unreliable single-camera positions from
  // corrupting the pose estimation.
  function runPnPFromDirection(
    position: [number, number, number],
    rotation: [number, number, number, number]
  ): { error: number; position: [number, number, number]; rotation: [number, number, number, number]; iterations: number } {
    vpConcrete.position = position;
    vpConcrete.rotation = rotation;

    const system = new ConstraintSystem({
      maxIterations: 100,
      tolerance: 1e-6,
      damping: 10.0,
      verbose: false,
    });

    for (const wp of reliableWorldPoints) {
      system.addFixedPoint(wp);
    }
    system.addCamera(vpConcrete);

    for (const ip of vpConcrete.imagePoints) {
      const wp = ip.worldPoint as WorldPoint;
      if (reliableWorldPoints.has(wp)) {
        system.addImagePoint(ip);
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

    const error = computeReprojectionError(vpConcrete, reliableWorldPoints);

    return {
      error,
      position: [...vpConcrete.position] as [number, number, number],
      rotation: [...vpConcrete.rotation] as [number, number, number, number],
      iterations: result.iterations
    };
  }

  // First try the standard direction: negative Z from centroid, looking along +Z, world +Y up
  const initialPosition: [number, number, number] = [centroid[0], centroid[1], centroid[2] - cameraDistance];

  const initialError = computeReprojectionError(vpConcrete);
  let result = runPnPFromDirection(initialPosition, LOOK_ALONG_PLUS_Z);
  let finalError = result.error;
  let bestIterations = result.iterations;

  // Helper to count points in front of camera
  function countPointsInFrontForPose(position: [number, number, number], rotation: [number, number, number, number]): number {
    const R = quaternionToMatrix(rotation);
    let count = 0;
    for (const pt of constrainedPoints) {
      const rel = [pt[0] - position[0], pt[1] - position[1], pt[2] - position[2]];
      const camZ = R[2][0] * rel[0] + R[2][1] * rel[1] + R[2][2] * rel[2];
      if (camZ > 0) count++;
    }
    return count;
  }

  // Check if first direction has valid solution (low error AND points in front)
  let pointsInFrontForBest = countPointsInFrontForPose(result.position, result.rotation);
  const isFirstDirectionValid = finalError < 50 && pointsInFrontForBest >= constrainedPoints.length * 0.5;

  // If first direction gave poor results (high error OR points behind), try other directions
  if (!isFirstDirectionValid) {

    const otherDirections: { name: string; offset: [number, number, number]; rotation: [number, number, number, number] }[] = [
      { name: '+Z', offset: [0, 0, cameraDistance], rotation: rollHalfTurn([0, 0, 1, 0]) },
      { name: '-X', offset: [-cameraDistance, 0, 0], rotation: rollHalfTurn([0.707, 0, 0.707, 0]) },
      { name: '+X', offset: [cameraDistance, 0, 0], rotation: rollHalfTurn([0.707, 0, -0.707, 0]) },
      { name: '-Y', offset: [0, -cameraDistance, 0], rotation: rollHalfTurn([0.707, -0.707, 0, 0]) },
      { name: '+Y', offset: [0, cameraDistance, 0], rotation: rollHalfTurn([0.707, 0.707, 0, 0]) },
    ];

    for (const dir of otherDirections) {
      const pos: [number, number, number] = [
        centroid[0] + dir.offset[0],
        centroid[1] + dir.offset[1],
        centroid[2] + dir.offset[2]
      ];

      const dirResult = runPnPFromDirection(pos, dir.rotation);
      const dirPointsInFront = countPointsInFrontForPose(dirResult.position, dirResult.rotation);

      // A solution is better if: (1) more points in front, or (2) same points in front but lower error
      const isBetter = dirPointsInFront > pointsInFrontForBest ||
        (dirPointsInFront === pointsInFrontForBest && dirResult.error < finalError);

      if (isBetter) {
        finalError = dirResult.error;
        result = dirResult;
        bestIterations = dirResult.iterations;
        pointsInFrontForBest = dirPointsInFront;
      }

      // Early exit if we found a good solution (low error AND points in front)
      if (finalError < 10 && pointsInFrontForBest >= constrainedPoints.length * 0.5) break;
    }
  }

  // Points in one plane, or near it, look much the same when the plane tilts the other way, and the search may have ended there
  const twin = tiltedTheOtherWay(constrainedPoints, centroid, result.position, result.rotation);
  if (twin) {
    const twinResult = runPnPFromDirection(twin.position, twin.rotation);
    const twinPointsInFront = countPointsInFrontForPose(twinResult.position, twinResult.rotation);
    if (twinPointsInFront >= pointsInFrontForBest && twinResult.error < finalError) {
      finalError = twinResult.error;
      result = twinResult;
      bestIterations = twinResult.iterations;
      pointsInFrontForBest = twinPointsInFront;
    }
  }

  // Use the best result
  vpConcrete.position = result.position;
  vpConcrete.rotation = result.rotation;

  log(`PnP: ${vpConcrete.name} (${constrainedPoints.length} pts): err ${initialError.toFixed(0)}→${finalError.toFixed(1)}px, ${bestIterations} iters, pos=[${vpConcrete.position.map(x => x.toFixed(1)).join(',')}]`);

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
  function countPointsInFront(rotation: [number, number, number, number]): number {
    const R = quaternionToMatrix(rotation);
    let count = 0;
    for (const pt of constrainedPoints) {
      const rel = [
        pt[0] - vpConcrete.position[0],
        pt[1] - vpConcrete.position[1],
        pt[2] - vpConcrete.position[2]
      ];
      const camZ = R[2][0] * rel[0] + R[2][1] * rel[1] + R[2][2] * rel[2];
      if (camZ > 0) count++;
    }
    return count;
  }

  let pointsInFront = countPointsInFront(vpConcrete.rotation);

  // If most/all points are behind the camera, PnP found the "flipped" solution
  // Try rotating 180° around X axis to flip the view direction
  if (pointsInFront < constrainedPoints.length * 0.5) {

    // 180° rotation around X axis: quaternion [0, 1, 0, 0]
    // q_new = q_old * q_flip (right multiply for local rotation)
    const [w, x, y, z] = vpConcrete.rotation;
    const flippedRotation: [number, number, number, number] = [
      -x,  // w' = w*0 - x*1 - y*0 - z*0 = -x
      w,   // x' = w*1 + x*0 + y*0 - z*0 = w
      z,   // y' = w*0 - x*0 + y*0 + z*1 = z
      -y   // z' = w*0 + x*0 - y*1 + z*0 = -y
    ];

    const flippedPointsInFront = countPointsInFront(flippedRotation);
    log(`  After flip: ${flippedPointsInFront}/${constrainedPoints.length} points in front`);

    if (flippedPointsInFront > pointsInFront) {
      // Mirror the position through the centroid
      // If camera was at P and centroid at C, new position is 2C - P
      const mirroredPosition: [number, number, number] = [
        2 * centroid[0] - vpConcrete.position[0],
        2 * centroid[1] - vpConcrete.position[1],
        2 * centroid[2] - vpConcrete.position[2]
      ];
      log(`  Mirrored position through centroid: [${mirroredPosition.map(x => x.toFixed(3)).join(', ')}]`);

      // Apply flip and mirror WITHOUT re-optimization
      // Bundle adjustment will refine the pose later
      vpConcrete.position = mirroredPosition;
      vpConcrete.rotation = flippedRotation;
      pointsInFront = flippedPointsInFront;

      // Recompute error with flipped orientation (only using reliable points)
      finalError = computeReprojectionError(vpConcrete, reliableWorldPoints);
      log(`  Applied flip - now ${pointsInFront}/${constrainedPoints.length} points in front, error=${finalError.toFixed(2)} px`);
    }
  }

  if (pointsInFront < constrainedPoints.length * 0.5 && reliable) {
    reliable = false;
    reason = `Only ${pointsInFront}/${constrainedPoints.length} points in front of camera`;
    log(`  WARNING: ${reason}`);
  }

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
