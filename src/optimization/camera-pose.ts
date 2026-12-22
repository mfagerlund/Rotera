import type { Viewpoint } from '../entities/viewpoint';
import { viewpointIntrinsics } from '../utils/projection';
import type { PlainCameraIntrinsics } from './analytical/project-point-plain';

/** What projecting through a camera takes, as plain numbers. */
export interface CameraPose {
  position: [number, number, number];
  rotation: [number, number, number, number];
  intrinsics: PlainCameraIntrinsics;
}

export function cameraPoseOf(viewpoint: Viewpoint): CameraPose {
  return { position: viewpoint.position, rotation: viewpoint.rotation, intrinsics: viewpointIntrinsics(viewpoint) };
}
