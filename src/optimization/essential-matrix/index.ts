/**
 * Essential Matrix estimation and decomposition for two-view geometry initialization.
 *
 * References:
 * - Hartley & Zisserman "Multiple View Geometry in Computer Vision" (2004)
 * - Chapter 9: Epipolar Geometry and the Fundamental Matrix
 */

import type { Viewpoint } from '../../entities/viewpoint';
import type { Correspondence } from './types';
import { rotationMatrixToQuaternion } from './matrix-utils';
import { pixelToCameraRay } from '../analytical/project-point-plain';
import { viewpointIntrinsics } from '../../utils/projection';
import { ransacEssentialMatrix } from './validation';
import { log } from '../optimization-logger';

export type { Correspondence, EssentialMatrixResult, DecomposedEssentialMatrix, CameraPose, RansacResult } from './types';

export function initializeCamerasWithEssentialMatrix(
  vp1: Viewpoint,
  vp2: Viewpoint,
  baselineScale: number = 1.0
): { success: boolean; error?: string } {
  const correspondences: Correspondence[] = [];

  for (const ip1 of vp1.imagePoints) {
    for (const ip2 of vp2.imagePoints) {
      if (ip1.worldPoint === ip2.worldPoint) {
        const [x1, y1] = pixelToCameraRay(ip1.u, ip1.v, viewpointIntrinsics(vp1));
        const [x2, y2] = pixelToCameraRay(ip2.u, ip2.v, viewpointIntrinsics(vp2));

        correspondences.push({ x1, y1, x2, y2 });
      }
    }
  }

  if (correspondences.length < 7) {
    return {
      success: false,
      error: `Need at least 7 correspondences, found ${correspondences.length}`
    };
  }

  const best = ransacEssentialMatrix(correspondences, 100, 0.01);
  if (!best) {
    return {
      success: false,
      error: 'No camera pair has most of the points in front of both cameras. Try adding more shared points with better spatial distribution.'
    };
  }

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

  log(`[EssentialMatrix] ${correspondences.length} pts, t=[${tScaled.map(v => v.toFixed(2)).join(',')}]`);

  return { success: true };
}
