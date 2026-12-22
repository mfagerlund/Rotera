/**
 * Reprojection Provider
 *
 * Creates residual providers for reprojection constraints.
 * Each image point contributes 2 residuals (U and V).
 *
 * Uses chain rule composition:
 * 1. Transform world point to camera frame: cam = R(q) * (worldPoint - cameraPos)
 * 2. Use dcam gradient for projection: dResidual/dcam
 * 3. Pull dResidual/dcam back to the point and the pose with the generated rotated_dot gradient
 *
 * Supports both fixed and optimized intrinsics:
 * - Fixed intrinsics (index = -1): uses locked values
 * - Variable intrinsics (index >= 0): reads from the variable array
 *
 * Variables affected:
 * - world point (3), camera position (3), quaternion (4) = 10 base variables
 * - focalLength, cx, cy when optimizing intrinsics = up to 3 more
 */

import { AnalyticalResidualProvider } from '../types';
import { quatRotate } from '../quat-rotate';
import { reprojection_u_dcam, reprojection_u_dcam_grad } from '../../residuals/gradients/reprojection-u-dcam-gradient';
import { reprojection_v_dcam, reprojection_v_dcam_grad } from '../../residuals/gradients/reprojection-v-dcam-gradient';
import { rotated_dot_grad } from '../../residuals/gradients/rotated-dot-gradient';

type Point3D = { x: number; y: number; z: number };
type Quaternion = { w: number; x: number; y: number; z: number };

/**
 * Camera intrinsics VALUES (for computing residuals)
 */
export interface CameraIntrinsics {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  k1: number;
  k2: number;
  k3: number;
  p1: number;
  p2: number;
}

/**
 * Camera intrinsics INDICES for optimization
 * -1 means locked (use value from CameraIntrinsics)
 * >= 0 means variable index in optimization array
 */
export interface CameraIntrinsicsIndices {
  focalLength: number; // affects both fx and fy
  cx: number;
  cy: number;
  // aspectRatio, k1, k2, k3, p1, p2 - not optimized for now
}

export interface ReprojectionObservation {
  observedU: number;
  observedV: number;
}

type DcamArgs = [
  camX: number,
  camY: number,
  camZ: number,
  focal: number,
  center: number,
  k1: number,
  k2: number,
  k3: number,
  p1: number,
  p2: number,
  observed: number
];

interface DcamGradient {
  value: number;
  dcamX: number;
  dcamY: number;
  dcamZ: number;
  dfocal: number;
  dcenter: number;
}

/** The generated projection functions of one image axis */
interface ImageAxis {
  readonly isU: boolean;
  readonly residual: (...args: DcamArgs) => number;
  readonly gradient: (...args: DcamArgs) => DcamGradient;
}

const U_AXIS: ImageAxis = { isU: true, residual: reprojection_u_dcam, gradient: reprojection_u_dcam_grad };
const V_AXIS: ImageAxis = { isU: false, residual: reprojection_v_dcam, gradient: reprojection_v_dcam_grad };

// A point closer than the near plane, or behind the camera, is pushed forward by a linear penalty
const NEAR_PLANE = 0.1;
const PENALTY_SCALE = 500;

/**
 * Creates the residual provider of one image axis.
 *
 * Variable order: world point, camera position, quaternion, focal length, then the principal point
 * coordinate of this axis. Locked variables (index -1) are left out.
 */
function createReprojectionComponentProvider(
  worldPointIndices: readonly [number, number, number],
  cameraPosIndices: readonly [number, number, number],
  quatIndices: readonly [number, number, number, number],
  intrinsics: CameraIntrinsics,
  intrinsicsIndices: CameraIntrinsicsIndices | undefined,
  observed: number,
  getWorldPoint: (variables: Float64Array) => Point3D,
  getCameraPos: (variables: Float64Array) => Point3D,
  getQuat: (variables: Float64Array) => Quaternion,
  axis: ImageAxis
): AnalyticalResidualProvider {
  const focalIdx = intrinsicsIndices?.focalLength ?? -1;
  const centerIdx = (axis.isU ? intrinsicsIndices?.cx : intrinsicsIndices?.cy) ?? -1;

  const activeIndices: number[] = [];
  const slotOf = (index: number): number => (index >= 0 ? activeIndices.push(index) - 1 : -1);
  const [wpX, wpY, wpZ] = worldPointIndices.map(slotOf);
  const [cpX, cpY, cpZ] = cameraPosIndices.map(slotOf);
  const [qW, qX, qY, qZ] = quatIndices.map(slotOf);
  const focalSlot = slotOf(focalIdx);
  const centerSlot = slotOf(centerIdx);

  // The variable is the horizontal focal length; the vertical one follows by the aspect ratio
  const focalScale = axis.isU ? 1 : intrinsics.fy / intrinsics.fx;
  const lockedCenter = axis.isU ? intrinsics.cx : intrinsics.cy;
  const { k1, k2, k3, p1, p2 } = intrinsics;

  const focalOf = (variables: Float64Array): number =>
    (focalIdx >= 0 ? variables[focalIdx] : intrinsics.fx) * focalScale;
  const centerOf = (variables: Float64Array): number =>
    centerIdx >= 0 ? variables[centerIdx] : lockedCenter;

  const inCamera = (variables: Float64Array): Point3D => {
    const wp = getWorldPoint(variables);
    const cp = getCameraPos(variables);
    return quatRotate(getQuat(variables), { x: wp.x - cp.x, y: wp.y - cp.y, z: wp.z - cp.z });
  };

  return {
    variableIndices: activeIndices,

    // One of a click's two residuals speaks for both
    ...(axis.isU && { isBehindCamera: (variables: Float64Array) => inCamera(variables).z < NEAR_PLANE }),

    computeResidual(variables: Float64Array): number {
      const cam = inCamera(variables);

      if (cam.z < NEAR_PLANE) return (NEAR_PLANE - cam.z) * PENALTY_SCALE;

      return axis.residual(
        cam.x, cam.y, cam.z, focalOf(variables), centerOf(variables), k1, k2, k3, p1, p2, observed
      );
    },

    computeGradient(variables: Float64Array): Float64Array {
      const grad = new Float64Array(activeIndices.length);
      const wp = getWorldPoint(variables);
      const cp = getCameraPos(variables);
      const q = getQuat(variables);
      const t = { x: wp.x - cp.x, y: wp.y - cp.y, z: wp.z - cp.z };
      const cam = quatRotate(q, t);

      // Behind the near plane only the penalty on cam.z is left
      let dcam: Point3D = { x: 0, y: 0, z: -PENALTY_SCALE };
      if (cam.z >= NEAR_PLANE) {
        const d = axis.gradient(
          cam.x, cam.y, cam.z, focalOf(variables), centerOf(variables), k1, k2, k3, p1, p2, observed
        );
        dcam = { x: d.dcamX, y: d.dcamY, z: d.dcamZ };

        // The variable is the horizontal focal length, focal = variable * focalScale
        if (focalSlot >= 0) grad[focalSlot] = d.dfocal * focalScale;
        if (centerSlot >= 0) grad[centerSlot] = d.dcenter;
      }

      const { dt, dq } = rotated_dot_grad(t, q, dcam);

      if (wpX >= 0) grad[wpX] = dt.x;
      if (wpY >= 0) grad[wpY] = dt.y;
      if (wpZ >= 0) grad[wpZ] = dt.z;
      if (cpX >= 0) grad[cpX] = -dt.x;
      if (cpY >= 0) grad[cpY] = -dt.y;
      if (cpZ >= 0) grad[cpZ] = -dt.z;

      if (qW >= 0) grad[qW] = dq.w;
      if (qX >= 0) grad[qX] = dq.x;
      if (qY >= 0) grad[qY] = dq.y;
      if (qZ >= 0) grad[qZ] = dq.z;

      return grad;
    },
  };
}

/**
 * Creates a reprojection U residual provider.
 */
export function createReprojectionUProvider(
  worldPointIndices: readonly [number, number, number],
  cameraPosIndices: readonly [number, number, number],
  quatIndices: readonly [number, number, number, number],
  intrinsics: CameraIntrinsics,
  observedU: number,
  getWorldPoint: (variables: Float64Array) => Point3D,
  getCameraPos: (variables: Float64Array) => Point3D,
  getQuat: (variables: Float64Array) => Quaternion,
  intrinsicsIndices?: CameraIntrinsicsIndices
): AnalyticalResidualProvider {
  return createReprojectionComponentProvider(
    worldPointIndices,
    cameraPosIndices,
    quatIndices,
    intrinsics,
    intrinsicsIndices,
    observedU,
    getWorldPoint,
    getCameraPos,
    getQuat,
    U_AXIS
  );
}

/**
 * Creates a reprojection V residual provider.
 */
export function createReprojectionVProvider(
  worldPointIndices: readonly [number, number, number],
  cameraPosIndices: readonly [number, number, number],
  quatIndices: readonly [number, number, number, number],
  intrinsics: CameraIntrinsics,
  observedV: number,
  getWorldPoint: (variables: Float64Array) => Point3D,
  getCameraPos: (variables: Float64Array) => Point3D,
  getQuat: (variables: Float64Array) => Quaternion,
  intrinsicsIndices?: CameraIntrinsicsIndices
): AnalyticalResidualProvider {
  return createReprojectionComponentProvider(
    worldPointIndices,
    cameraPosIndices,
    quatIndices,
    intrinsics,
    intrinsicsIndices,
    observedV,
    getWorldPoint,
    getCameraPos,
    getQuat,
    V_AXIS
  );
}

/**
 * Creates both U and V reprojection providers for a single image point.
 */
export function createReprojectionProviders(
  worldPointIndices: readonly [number, number, number],
  cameraPosIndices: readonly [number, number, number],
  quatIndices: readonly [number, number, number, number],
  intrinsics: CameraIntrinsics,
  observation: ReprojectionObservation,
  getWorldPoint: (variables: Float64Array) => Point3D,
  getCameraPos: (variables: Float64Array) => Point3D,
  getQuat: (variables: Float64Array) => Quaternion,
  intrinsicsIndices?: CameraIntrinsicsIndices
): [AnalyticalResidualProvider, AnalyticalResidualProvider] {
  return [
    createReprojectionUProvider(
      worldPointIndices,
      cameraPosIndices,
      quatIndices,
      intrinsics,
      observation.observedU,
      getWorldPoint,
      getCameraPos,
      getQuat,
      intrinsicsIndices
    ),
    createReprojectionVProvider(
      worldPointIndices,
      cameraPosIndices,
      quatIndices,
      intrinsics,
      observation.observedV,
      getWorldPoint,
      getCameraPos,
      getQuat,
      intrinsicsIndices
    ),
  ];
}
