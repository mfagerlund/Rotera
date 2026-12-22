import type { Viewpoint } from '../entities/viewpoint';
import type { PlainCameraIntrinsics } from './analytical/project-point-plain';

/** What projecting through a camera takes, as plain numbers. */
export interface CameraPose {
  position: [number, number, number];
  rotation: [number, number, number, number];
  intrinsics: PlainCameraIntrinsics;
}

export function viewpointIntrinsics(viewpoint: Viewpoint): PlainCameraIntrinsics {
  const [k1, k2, k3] = viewpoint.radialDistortion;
  const [p1, p2] = viewpoint.tangentialDistortion;
  return {
    fx: viewpoint.focalLength,
    fy: viewpoint.focalLength * viewpoint.aspectRatio,
    cx: viewpoint.principalPointX,
    cy: viewpoint.principalPointY,
    k1, k2, k3, p1, p2,
  };
}

export function cameraPoseOf(viewpoint: Viewpoint): CameraPose {
  return { position: viewpoint.position, rotation: viewpoint.rotation, intrinsics: viewpointIntrinsics(viewpoint) };
}
