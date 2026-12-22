/**
 * State management and reset functions for optimization.
 * Handles resetting entities to clean state before optimization runs.
 */

import { Project } from '../entities/project';
import { Viewpoint } from '../entities/viewpoint';
import { WorldPoint } from '../entities/world-point';
import { ImagePoint } from '../entities/imagePoint';
import { Line } from '../entities/line';
import type { InferenceBranch } from './inference-branching';

// WeakMaps for temporary storage during optimization (avoid polluting entity objects)
export const viewpointInitialVps = new WeakMap<Viewpoint, Record<string, { u: number; v: number }>>();
export const worldPointSavedInferredXyz = new WeakMap<WorldPoint, [number | null, number | null, number | null]>();

/**
 * Reset all cached optimization state on project entities.
 * Call this before each solve to ensure no stale data is reused.
 */
export function resetOptimizationState(project: Project): void {
  // Reset world points
  // NOTE: Do NOT clear optimizedXyz here - tests and callers may provide initial values.
  // The auto-initialization pipeline will overwrite if autoInitializeWorldPoints is true.
  for (const wp of project.worldPoints) {
    const point = wp as WorldPoint;
    point.inferredXyz = [null, null, null];
    point.lastResiduals = [];
  }

  // Reset viewpoints (cameras)
  // NOTE: Do NOT clear position/rotation here - tests and callers may provide initial values.
  // The auto-initialization pipeline will overwrite if autoInitializeCameras is true.
  for (const vp of project.viewpoints) {
    const viewpoint = vp as Viewpoint;
    viewpoint.lastResiduals = [];
    // NOTE: Do NOT reset isPoseLocked here - it's user-facing state (set explicitly),
    // not stale optimization state. The orchestrator saves/restores it when lockVPCameras is used.
    // Clear hidden VP cache
    viewpointInitialVps.delete(viewpoint);
  }

  // Reset image points
  for (const ip of project.imagePoints) {
    const imagePoint = ip as ImagePoint;
    imagePoint.lastResiduals = [];
    imagePoint.isOutlier = false;
    imagePoint.reprojectedU = undefined;
    imagePoint.reprojectedV = undefined;
  }

  // Reset clicks on circles and along edges
  for (const { clicks } of [...project.circles, ...project.lines]) {
    for (const click of clicks) click.lastResiduals = [];
  }

  // Reset lines
  for (const line of project.lines) {
    (line as Line).lastResiduals = [];
  }

  // Reset constraints
  for (const constraint of project.constraints) {
    constraint.lastResiduals = [];
  }

  // Re-run inference propagation to rebuild inferredXyz from constraints
  // CRITICAL: This MUST run synchronously before optimization starts
  project.propagateInferences();
}

/**
 * Focal length and principal point before anything is known about the lens.
 * `focalScale` is the guessed focal length relative to the longest side of the image.
 */
export function resetIntrinsics(viewpoint: Viewpoint, focalScale: number): void {
  viewpoint.focalLength = focalScale * Math.max(viewpoint.imageWidth, viewpoint.imageHeight);
  viewpoint.principalPointX = viewpoint.imageWidth / 2;
  viewpoint.principalPointY = viewpoint.imageHeight / 2;
}

/**
 * Reset cameras and world points for a fresh initialization.
 * Called when autoInitializeCameras is true.
 */
export function resetCamerasForInitialization(project: Project): void {
  const viewpointArray = Array.from(project.viewpoints);

  for (const vp of viewpointArray) {
    const v = vp as Viewpoint;
    // Reset pose - always reset when autoInitializeCameras is true
    v.position = [0, 0, 0];
    v.rotation = [1, 0, 0, 0];
    // Reset intrinsics that could be garbage from a previous failed solve
    v.skewCoefficient = 0;
    v.aspectRatio = 1;
    v.radialDistortion = [0, 0, 0];
    v.tangentialDistortion = [0, 0];

    // The user never sets focal length or principal point, so any other value was solved by an earlier run.
    // Starting from it would place the camera differently than the first solve did.
    resetIntrinsics(v, 1);
  }

  // BUG FIX: Clear optimizedXyz on ALL world points, not just unconstrained
  // Stale optimizedXyz from previous solve can poison initialization
  const wpArray = Array.from(project.worldPoints) as WorldPoint[];
  for (const wp of wpArray) {
    wp.optimizedXyz = undefined;
  }

  for (const circle of project.circles) {
    circle.optimizedNormal = null;
    circle.optimizedRadius = null;
  }
  for (const { clicks } of [...project.circles, ...project.lines]) {
    for (const click of clicks) click.optimizedXyz = null;
  }
}

/**
 * Apply branch coordinates to inferredXyz on world points.
 * This overrides the default inference with specific sign choices.
 */
export function applyBranchToInferredXyz(project: Project, branch: InferenceBranch): void {
  for (const wp of project.worldPoints) {
    const point = wp as WorldPoint;
    const coords = branch.coordinates.get(point);
    if (coords) {
      // Override inferredXyz with branch coordinates
      point.inferredXyz = [...coords] as [number | null, number | null, number | null];
    }
  }
}
