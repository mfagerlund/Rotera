/**
 * The camera model: the one projection and the one inverse projection.
 *
 * Camera frame is right-handed (OpenCV): +X right, +Y down, +Z forward.
 *   cam = R(q) * (world - cameraPos)
 *   u = cx + fx * X/Z,  v = cy + fy * Y/Z   (plus lens distortion)
 * Inverse (no distortion): ray = [(u - cx)/fx, (v - cy)/fy, 1]
 *
 * Every other piece of code projects or unprojects through these functions
 * (or, for the solver residuals, the generated gradients they wrap).
 */

import { reprojection_u_dcam } from '../residuals/gradients/reprojection-u-dcam-gradient';
import { reprojection_v_dcam } from '../residuals/gradients/reprojection-v-dcam-gradient';
import { quatRotate } from './quat-rotate';

type Point3D = { x: number; y: number; z: number };
type Quaternion = { w: number; x: number; y: number; z: number };

/**
 * Camera intrinsics for plain-number projection.
 */
export interface PlainCameraIntrinsics {
  fx: number;  // focal length in x
  fy: number;  // focal length in y
  cx: number;  // principal point x
  cy: number;  // principal point y
  k1: number;  // radial distortion k1
  k2: number;  // radial distortion k2
  k3: number;  // radial distortion k3
  p1: number;  // tangential distortion p1
  p2: number;  // tangential distortion p2
}

/**
 * Project a world point to pixel coordinates using plain numbers.
 *
 * @param worldPoint - 3D world coordinates
 * @param cameraPos - Camera position in world coordinates
 * @param cameraRot - Camera rotation as quaternion [w, x, y, z]
 * @param intrinsics - Camera intrinsic parameters
 * @returns [u, v] pixel coordinates, or null if point is behind camera
 */
export function projectPointToPixel(
  worldPoint: [number, number, number],
  cameraPos: [number, number, number],
  cameraRot: [number, number, number, number],
  intrinsics: PlainCameraIntrinsics
): [number, number] | null {
  // Transform to camera frame
  const t: Point3D = {
    x: worldPoint[0] - cameraPos[0],
    y: worldPoint[1] - cameraPos[1],
    z: worldPoint[2] - cameraPos[2],
  };

  const q: Quaternion = {
    w: cameraRot[0],
    x: cameraRot[1],
    y: cameraRot[2],
    z: cameraRot[3],
  };

  const cam = quatRotate(q, t);
  return projectVisibleCameraPoint([cam.x, cam.y, cam.z], intrinsics);
}

/** Project a camera-frame point to pixel coordinates, or null if it is behind the camera. */
export function projectVisibleCameraPoint(
  cam: [number, number, number],
  intrinsics: PlainCameraIntrinsics
): [number, number] | null {
  const NEAR_PLANE = 0.1;
  return cam[2] < NEAR_PLANE ? null : projectCameraPointToPixel(cam, intrinsics);
}

/**
 * Project a camera-frame point (or direction, for a vanishing point) to pixel coordinates.
 * No near-plane check: a direction with Z < 0 has the same vanishing point as its negation.
 */
export function projectCameraPointToPixel(
  cam: [number, number, number],
  intrinsics: PlainCameraIntrinsics
): [number, number] {
  // The dcam functions return (projected - observed); observed = 0 gives the projection.
  const u = reprojection_u_dcam(
    cam[0], cam[1], cam[2],
    intrinsics.fx, intrinsics.cx,
    intrinsics.k1, intrinsics.k2, intrinsics.k3,
    intrinsics.p1, intrinsics.p2,
    0
  );

  const v = reprojection_v_dcam(
    cam[0], cam[1], cam[2],
    intrinsics.fy, intrinsics.cy,
    intrinsics.k1, intrinsics.k2, intrinsics.k3,
    intrinsics.p1, intrinsics.p2,
    0
  );

  return [u, v];
}

/**
 * Inverse projection: the camera-frame ray through pixel (u, v), with Z = 1.
 * Ignores lens distortion (calibration initialisation runs before distortion is known).
 */
export function pixelToCameraRay(
  u: number,
  v: number,
  intrinsics: Pick<PlainCameraIntrinsics, 'fx' | 'fy' | 'cx' | 'cy'>
): [number, number, number] {
  return [(u - intrinsics.cx) / intrinsics.fx, (v - intrinsics.cy) / intrinsics.fy, 1];
}
