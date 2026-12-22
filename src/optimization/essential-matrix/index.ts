/**
 * Essential Matrix estimation and decomposition for two-view geometry initialization.
 *
 * References:
 * - Hartley & Zisserman "Multiple View Geometry in Computer Vision" (2004)
 * - Chapter 9: Epipolar Geometry and the Fundamental Matrix
 */

import type { Viewpoint } from '../../entities/viewpoint';
import type { ImagePoint } from '../../entities/imagePoint';
import type { Correspondence, RansacResult } from './types';
import { rotationMatrixToQuaternion } from './matrix-utils';
import { pixelToCameraRay } from '../analytical/project-point-plain';
import { viewpointIntrinsics } from '../../utils/projection';
import { ransacEssentialMatrix } from './validation';
import { log } from '../optimization-logger';
import { resetIntrinsics } from '../state-reset';

export type { Correspondence, EssentialMatrixResult, DecomposedEssentialMatrix, CameraPose, RansacResult } from './types';

/**
 * Focal lengths to try, relative to the longest side of the image. A wrong one can lead the solver away from
 * the solution, and the right one makes the shared points fit a camera pair best.
 */
const FOCAL_SCALES = [0.7, 1, 1.4, 2];

/** Random groups of seven shared points to try for each focal length */
const SAMPLES = 100;

interface CameraPair extends RansacResult {
  focalScale: number;
}

/** The last ranking per first camera: every candidate of a solve asks for the same one, and it takes longer than a rough solve. */
const lastRankings = new WeakMap<Viewpoint, { key: string; pairs: CameraPair[] }>();

/** The best camera pair for each focal length, the one that fits the shared points best first. */
function rankCameraPairs(vp1: Viewpoint, vp2: Viewpoint, sharedPoints: { ip1: ImagePoint; ip2: ImagePoint }[]): CameraPair[] {
  const rankings = FOCAL_SCALES.map(focalScale => {
    resetIntrinsics(vp1, focalScale);
    resetIntrinsics(vp2, focalScale);
    const correspondences: Correspondence[] = sharedPoints.map(({ ip1, ip2 }) => {
      const [x1, y1] = pixelToCameraRay(ip1.u, ip1.v, viewpointIntrinsics(vp1));
      const [x2, y2] = pixelToCameraRay(ip2.u, ip2.v, viewpointIntrinsics(vp2));
      return { x1, y1, x2, y2 };
    });
    return { focalScale, correspondences };
  });
  const key = JSON.stringify(rankings);
  let ranking = lastRankings.get(vp1);
  if (ranking?.key !== key) {
    const pairs = rankings.flatMap(({ focalScale, correspondences }) => {
      const pair = ransacEssentialMatrix(correspondences, SAMPLES, 0.01);
      return pair ? [{ ...pair, focalScale }] : [];
    });
    // Errors are squares of ray coordinates, and a pixel is a smaller part of a longer focal length
    const squaredPixels = (pair: CameraPair) => pair.totalError * pair.focalScale ** 2;
    pairs.sort((a, b) => b.cheiralityScore - a.cheiralityScore || squaredPixels(a) - squaredPixels(b));
    ranking = { key, pairs };
    lastRankings.set(vp1, ranking);
  }
  return ranking.pairs;
}

/**
 * Places two cameras from the points they share, with the focal length that fits those best.
 * `pairRank` takes the next best focal length instead.
 */
export function initializeCamerasWithEssentialMatrix(
  vp1: Viewpoint,
  vp2: Viewpoint,
  pairRank: number,
  baselineScale: number = 1.0
): { success: boolean; error?: string } {
  const sharedPoints = [...vp1.imagePoints].flatMap(ip1 =>
    [...vp2.imagePoints].filter(ip2 => ip2.worldPoint === ip1.worldPoint).map(ip2 => ({ ip1, ip2 })));

  if (sharedPoints.length < 7) {
    return {
      success: false,
      error: `Need at least 7 correspondences, found ${sharedPoints.length}`
    };
  }

  const pairs = rankCameraPairs(vp1, vp2, sharedPoints);
  if (pairs.length === 0) {
    return {
      success: false,
      error: 'No camera pair has most of the points in front of both cameras. Try adding more shared points with better spatial distribution.'
    };
  }
  const best = pairs[Math.min(pairRank, pairs.length - 1)];
  resetIntrinsics(vp1, best.focalScale);
  resetIntrinsics(vp2, best.focalScale);

  const tNorm = Math.sqrt(
    best.t[0] * best.t[0] +
    best.t[1] * best.t[1] +
    best.t[2] * best.t[2]
  );

  if (tNorm < 1e-10) {
    return { success: false, error: 'Translation norm is too small (degenerate configuration)' };
  }

  const tScaled = [
    best.t[0] / tNorm * baselineScale,
    best.t[1] / tNorm * baselineScale,
    best.t[2] / tNorm * baselineScale
  ];

  vp1.position = [0, 0, 0];
  vp1.rotation = [1, 0, 0, 0];

  // The Essential Matrix decomposition gives us R and t where:
  //   x2 = R * x1 + t  (point transformation from cam1 to cam2 coords)
  //   P2 = K * [R | t] (projection matrix)
  //
  // The camera CENTER C2 in world coordinates is: C2 = -R^T * t
  // (since t = -R * C2, we solve for C2)
  const R = best.R;
  const RT = [
    [R[0][0], R[1][0], R[2][0]],
    [R[0][1], R[1][1], R[2][1]],
    [R[0][2], R[1][2], R[2][2]]
  ];
  const camera2Center = [
    -(RT[0][0] * tScaled[0] + RT[0][1] * tScaled[1] + RT[0][2] * tScaled[2]),
    -(RT[1][0] * tScaled[0] + RT[1][1] * tScaled[1] + RT[1][2] * tScaled[2]),
    -(RT[2][0] * tScaled[0] + RT[2][1] * tScaled[1] + RT[2][2] * tScaled[2])
  ];

  const quat = rotationMatrixToQuaternion(best.R);
  vp2.position = [camera2Center[0], camera2Center[1], camera2Center[2]];
  vp2.rotation = [quat[0], quat[1], quat[2], quat[3]];

  log(`[EssentialMatrix] ${sharedPoints.length} pts, t=[${tScaled.map(v => v.toFixed(2)).join(',')}]`);

  return { success: true };
}
