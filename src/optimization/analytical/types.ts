/**
 * Types for analytical gradient computation.
 *
 * These types support direct accumulation into J^T J and J^T r,
 * never materializing the full Jacobian matrix.
 */

import type { ArucoMarker } from '../../entities/aruco-marker';
import type { WorldPoint } from '../../entities/world-point/WorldPoint';

/**
 * Owner info for mapping residuals back to entities after solve.
 * Each provider knows which entity it belongs to and which residual
 * index it corresponds to within that entity's lastResiduals array.
 */
export interface ResidualOwner {
  /** The entity that owns this residual */
  entity: unknown;
  /** Index of this residual within the entity's lastResiduals array */
  residualIndex: number;
}

/**
 * A provider computes one residual and its gradient.
 * Knows which variables it depends on (sparse pattern).
 *
 * Example: A reprojection residual depends on ~10 variables:
 * - World point [x, y, z] → 3 variables
 * - Camera position [x, y, z] → 3 variables
 * - Camera quaternion [w, x, y, z] → 4 variables
 *
 * The provider's gradient is length 10, and it contributes
 * a 10×10 block to J^T J (not a 10×N dense row).
 */
export interface AnalyticalResidualProvider {
  /**
   * Variable indices this residual depends on.
   * These are indices into the flat variable array.
   * -1 indicates a locked variable (not in the array).
   *
   * Example: [0, 1, 2, 7, 8, 9, 10, 11, 12, 13] for a reprojection
   * where world point is at indices 0-2 and camera at 7-13.
   */
  readonly variableIndices: readonly number[];

  /**
   * Compute residual value (plain number, not Value).
   * This is the error: (predicted - observed) or similar.
   */
  computeResidual(variables: Float64Array): number;

  /**
   * Compute gradient w.r.t. each variable in variableIndices.
   * Returns array of same length as variableIndices.
   *
   * gradient[i] = d(residual) / d(variables[variableIndices[i]])
   */
  computeGradient(variables: Float64Array): Float64Array;

  /**
   * Optional owner info for mapping residuals back to entities after solve.
   * Set during buildAnalyticalProviders() to track which entity
   * each residual belongs to for populating lastResiduals.
   */
  owner?: ResidualOwner;
}

/** The pose variables of a marker that is solved for, and the corners that follow from them. */
export interface MarkerPoseVariables {
  readonly marker: ArucoMarker;
  /** Variable holding the log of the edge length, shared by markers of the same unknown size; -1 when the edge is fixed */
  readonly edgeIndex: number;
  readonly getEdge: (variables: Float64Array) => number;
  readonly positionIndices: readonly [number, number, number];
  /** Quaternion [w, x, y, z] from the marker frame to the world */
  readonly rotationIndices: readonly [number, number, number, number];
  readonly corners: ReadonlyArray<{
    /** The corner in the marker frame, for an edge length of 1 */
    readonly offset: { x: number; y: number; z: number };
    /** What getWorldPointIndices returns for the corner: placeholders at or beyond numVariables */
    readonly indices: readonly [number, number, number];
  }>;
}

/**
 * Maps entities to variable indices in the flat optimization array.
 * Built once at solve() start, immutable during optimization.
 *
 * Locked variables get index -1 and are not included in the array.
 * The provider is responsible for using the locked value directly
 * when computing residuals.
 */
export interface VariableLayout {
  /** Total number of free (non-locked) variables */
  readonly numVariables: number;

  /** Initial values for all variables */
  readonly initialValues: Float64Array;

  /**
   * Returns indices for a world point's [x, y, z].
   * -1 for any locked coordinate.
   * A corner of a solved marker has no variables of its own: its indices are at or beyond numVariables,
   * and residuals that use them must go through expressOnMarkerPoses.
   * Takes a WorldPoint object (not string) to handle duplicate names.
   */
  getWorldPointIndices(point: WorldPoint): readonly [number, number, number];

  /** Returns a function that reads a world point's position from the variables, wherever it comes from. */
  getWorldPointGetter(point: WorldPoint): (variables: Float64Array) => { x: number; y: number; z: number };

  /** The markers whose pose is solved for. */
  readonly markerPoses: readonly MarkerPoseVariables[];

  /**
   * Returns indices for camera position [x, y, z].
   * -1 for any locked coordinate.
   */
  getCameraPosIndices(cameraId: string): readonly [number, number, number];

  /**
   * Returns indices for camera quaternion [w, x, y, z].
   * Quaternions are never partially locked.
   */
  getCameraQuatIndices(cameraId: string): readonly [number, number, number, number];

  /**
   * Get the locked value for a world point coordinate.
   * Used when computing residuals for locked variables.
   * Takes a WorldPoint object (not string) to handle duplicate names.
   */
  getLockedWorldPointValue(point: WorldPoint, axis: 'x' | 'y' | 'z'): number | undefined;

  /**
   * Get the locked value for a camera position coordinate.
   */
  getLockedCameraPosValue(cameraId: string, axis: 'x' | 'y' | 'z'): number | undefined;

  /**
   * Returns indices for camera intrinsics.
   * -1 for any non-optimized parameter (uses locked value).
   */
  getCameraIntrinsicsIndices(cameraId: string): CameraIntrinsicsIndices | undefined;

  /**
   * Get the locked/initial value for camera intrinsics.
   * Used when computing residuals for locked intrinsics parameters.
   */
  getCameraIntrinsicsValues(cameraId: string): CameraIntrinsicsValues | undefined;
}

/**
 * Camera intrinsics variable indices.
 * -1 indicates a locked parameter (not optimized).
 */
export interface CameraIntrinsicsIndices {
  focalLength: number;
  aspectRatio: number;
  principalPointX: number;
  principalPointY: number;
  skew: number;
  k1: number;
  k2: number;
  k3: number;
  p1: number;
  p2: number;
}

/**
 * Camera intrinsics values (for locked parameters).
 */
export interface CameraIntrinsicsValues {
  focalLength: number;
  aspectRatio: number;
  principalPointX: number;
  principalPointY: number;
  skew: number;
  k1: number;
  k2: number;
  k3: number;
  p1: number;
  p2: number;
}
