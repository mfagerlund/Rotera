/**
 * Essential Matrix initialization strategy.
 */

import type { Viewpoint } from '../../entities/viewpoint';
import type { WorldPoint } from '../../entities/world-point';
import { quaternionInverse, quaternionMultiply, quaternionRotateVector } from '../../utils/quaternion';
import { initializeCamerasWithEssentialMatrix } from '../essential-matrix';
import {
  validateVanishingPoints,
  computeRotationsFromVPs,
  flipRotationAxes,
} from '../vanishing-points';
import { triangulateRayRay } from '../triangulation';
import { log } from '../optimization-logger';
import type { EssentialMatrixInitResult } from '../initialization-types';

type Quaternion = [number, number, number, number];

/** The four ways to point three axes along known lines and keep them right-handed. */
const AXIS_SIGNS: [number, number, number][] = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];

/**
 * Vanishing points give the line of each axis, not which way along it is positive. This orders the four
 * possible camera rotations by how well the points both cameras see then agree with their known coordinates.
 *
 * @param base - A rotation of vp1 or vp2 (`camera`) with its axes along the vanishing points
 */
function orderRotationsByKnownPoints(vp1: Viewpoint, vp2: Viewpoint, camera: Viewpoint, base: Quaternion): Quaternion[] {
  const toWorld = quaternionInverse(base);
  const agreement = [0, 0, 0];
  const seen: { known: (number | null)[]; found: number[] }[] = [];

  for (const ip1 of vp1.imagePoints) {
    const ip2 = [...vp2.imagePoints].find(ip => ip.worldPoint === ip1.worldPoint);
    const known = (ip1.worldPoint as WorldPoint).getEffectiveXyz();
    if (!ip2 || known.every(k => k === null)) continue;
    const point = triangulateRayRay(ip1, ip2, vp1, vp2);
    if (!point) continue;
    seen.push({ known, found: quaternionRotateVector(toWorld, quaternionRotateVector(camera.rotation, point.worldPoint)) });
  }

  for (let axis = 0; axis < 3; axis++) {
    for (const [i, a] of seen.entries()) {
      for (const b of seen.slice(i + 1)) {
        const [ka, kb] = [a.known[axis], b.known[axis]];
        if (ka !== null && kb !== null) agreement[axis] += (ka - kb) * (a.found[axis] - b.found[axis]);
      }
    }
  }

  const score = (signs: number[]) => signs.reduce((sum, sign, axis) => sum + sign * agreement[axis], 0);
  return [...AXIS_SIGNS]
    .sort((a, b) => score(b) - score(a))
    .map(([x, y, z]) => flipRotationAxes(base, x < 0, y < 0, z < 0));
}

/**
 * Run Essential Matrix initialization for two cameras.
 *
 * This also applies VP+EM hybrid if cameras have vanishing lines:
 * - Uses VP rotation to align the world frame
 * - Keeps the focal length that fits the shared points: two vanishing points, one of them far away, give a poor one
 *
 * @param vp1 - First camera
 * @param vp2 - Second camera
 * @param skipVPHybrid - If true, skip the VP+EM hybrid step
 * @param pairRank - Which camera pair to take: 0 is the one that fits the shared points best
 * @param alignmentSign - 'negative' takes the axis directions that agree second best with the known points
 * @returns Result with success, cameras, and vpEmHybridApplied flag
 */
export function runEssentialMatrixInitialization(
  vp1: Viewpoint,
  vp2: Viewpoint,
  skipVPHybrid: boolean,
  pairRank: number,
  alignmentSign: 'positive' | 'negative' | undefined
): EssentialMatrixInitResult {
  const result = initializeCamerasWithEssentialMatrix(vp1, vp2, pairRank, 10.0);

  if (!result.success) {
    return {
      success: false,
      error: result.error || 'Unknown error',
      cameras: [],
      vpEmHybridApplied: false,
    };
  }

  log(`[Init] EssentialMatrix: ${vp1.name}=[${vp1.position.map(x => x.toFixed(1)).join(',')}], ${vp2.name}=[${vp2.position.map(x => x.toFixed(1)).join(',')}]`);

  // HYBRID VP+EM: If cameras have vanishing lines, use VP rotation BEFORE triangulation
  // This ensures the coordinate frame is world-axis-aligned from the start
  let vpEmHybridApplied = false;

  if (skipVPHybrid) {
    log(`[VP+EM] Skipping - stepped VP init was reverted`);
  } else {
    log(`[VP+EM] Checking cameras for VP rotation...`);

    for (const vp of [vp1, vp2]) {
      const vpValidation = validateVanishingPoints(vp);
      const vpCount = vpValidation.vanishingPoints ? Object.keys(vpValidation.vanishingPoints).length : 0;
      log(`[VP+EM] ${vp.name}: isValid=${vpValidation.isValid}, vpCount=${vpCount}`);

      if (vpValidation.isValid && vpCount >= 2) {
        const vps = vpValidation.vanishingPoints!;
        const pp = { u: vp.principalPointX, v: vp.principalPointY };

        const vpRotations = computeRotationsFromVPs(vps, vp.focalLength, pp);
        if (vpRotations && vpRotations.length > 0) {
          const ordered = orderRotationsByKnownPoints(vp1, vp2, vp, vpRotations[0]);
          const q_vp = ordered[alignmentSign === 'negative' ? 1 : 0];

          // Rotate the EM world frame so this camera gets its VP rotation.
          // Rotations map world to camera: cam = R_i (x - c_i). With x' = G x and
          // G = q_vp^-1 * q_k, camera k ends at R_k G^-1 = q_vp; every camera i gets
          // R_i' = R_i G^-1 and c_i' = G c_i.
          const q_k = [...vp.rotation] as [number, number, number, number];
          const G = quaternionMultiply(quaternionInverse(q_vp), q_k);
          const G_inv = quaternionInverse(G);
          for (const cam of [vp1, vp2]) {
            cam.rotation = quaternionMultiply(cam.rotation, G_inv);
            cam.position = quaternionRotateVector(G, cam.position);
          }

          log(`[Init] VP+EM hybrid: Applied VP rotation from ${vp.name} to align world frame`);
          log(`[Init] VP+EM: ${vp1.name} rot=[${vp1.rotation.map(x => x.toFixed(3)).join(',')}]`);
          log(`[Init] VP+EM: ${vp2.name} pos=[${vp2.position.map(x => x.toFixed(1)).join(',')}] rot=[${vp2.rotation.map(x => x.toFixed(3)).join(',')}]`);
          vpEmHybridApplied = true;
          break; // Only apply from first camera with good VPs
        }
      }
    }
  }

  return {
    success: true,
    cameras: [vp1, vp2],
    vpEmHybridApplied,
  };
}
