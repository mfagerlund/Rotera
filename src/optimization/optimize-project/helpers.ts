/**
 * Helper functions for optimize-project.
 * Contains scale/translate, free solve, late PnP, stage1 optimization, and outlier handling.
 */

import { Project } from '../../entities/project';
import { ConstraintSystem, SolverResult } from '../constraint-system';
import { Viewpoint } from '../../entities/viewpoint';
import { WorldPoint } from '../../entities/world-point';
import type { Circle } from '../../entities/circle';
import { ImagePoint } from '../../entities/imagePoint';
import { Line } from '../../entities/line';
import { Constraint } from '../../entities/constraints';
import { initializeCameraWithPnP } from '../pnp';
import { initializeSingleCameraPoints } from '../single-camera-initialization';
import type { IOptimizableCamera } from '../IOptimizable';
import { log, logProgress } from '../optimization-logger';
import type { OutlierInfo } from '../outlier-detection';
import { worldPointSavedInferredXyz } from '../state-reset';
import { addPointsAndCameras } from '../known-geometry';
import { applyScaleFromAxisLines, translateToAnchorPoint } from '../initialization-phases';
import { canCirclesPlace } from '../circle-camera';
import type { Sheet } from '../marker-pose';

/** What PnP needs for a pose without doubt */
const MIN_PNP_POINTS = 4;

/**
 * Snapshot of solver state that can be restored if optimization diverges.
 */
export interface SolverStateSnapshot {
  worldPoints: Map<WorldPoint, [number, number, number] | undefined>;
  cameras: Map<Viewpoint, {
    position: [number, number, number];
    rotation: [number, number, number, number];
    focalLength: number;
    principalPointX: number;
    principalPointY: number;
    aspectRatio: number;
    skewCoefficient: number;
  }>;
  circles: Map<Circle, { normal: [number, number, number] | null; radius: number | null }>;
  residual: number;
}

/**
 * Take a snapshot of current solver state (world point positions, camera poses and circles).
 */
export function snapshotSolverState(
  worldPoints: WorldPoint[],
  viewpoints: Viewpoint[],
  circles: Iterable<Circle>,
  residual: number
): SolverStateSnapshot {
  const snapshot: SolverStateSnapshot = {
    worldPoints: new Map(),
    cameras: new Map(),
    circles: new Map(),
    residual,
  };

  for (const wp of worldPoints) {
    snapshot.worldPoints.set(wp, wp.optimizedXyz ? [...wp.optimizedXyz] as [number, number, number] : undefined);
  }

  for (const vp of viewpoints) {
    snapshot.cameras.set(vp, {
      position: [...vp.position] as [number, number, number],
      rotation: [...vp.rotation] as [number, number, number, number],
      focalLength: vp.focalLength,
      principalPointX: vp.principalPointX,
      principalPointY: vp.principalPointY,
      aspectRatio: vp.aspectRatio,
      skewCoefficient: vp.skewCoefficient,
    });
  }

  for (const circle of circles) {
    snapshot.circles.set(circle, { normal: circle.optimizedNormal, radius: circle.optimizedRadius });
  }

  return snapshot;
}

/**
 * Restore solver state from a snapshot.
 */
export function restoreSolverState(snapshot: SolverStateSnapshot): void {
  for (const [wp, pos] of snapshot.worldPoints) {
    wp.optimizedXyz = pos ? [...pos] as [number, number, number] : undefined;
  }

  for (const [vp, state] of snapshot.cameras) {
    vp.position = [...state.position] as [number, number, number];
    vp.rotation = [...state.rotation] as [number, number, number, number];
    vp.focalLength = state.focalLength;
    vp.principalPointX = state.principalPointX;
    vp.principalPointY = state.principalPointY;
    vp.aspectRatio = state.aspectRatio;
    vp.skewCoefficient = state.skewCoefficient;
  }

  for (const [circle, { normal, radius }] of snapshot.circles) circle.setOptimized(normal, radius);
}

/**
 * Apply scale and translation for test solves (e.g., alignment quality callback).
 * Delegates to canonical functions in initialization-phases.ts.
 */
export function applyScaleAndTranslateForTest(
  axisConstrainedLines: Line[],
  pointArray: WorldPoint[],
  viewpointArray: Viewpoint[],
  lockedPoints: WorldPoint[]
): void {
  applyScaleFromAxisLines(axisConstrainedLines, pointArray, viewpointArray);
  translateToAnchorPoint(lockedPoints, pointArray, viewpointArray);
}

export function runFreeSolve(
  project: Project,
  pointArray: WorldPoint[],
  lineArray: Line[],
  constraintArray: Constraint[],
  lockedPoints: WorldPoint[],
  tolerance: number,
  damping: number
): void {
  const savedLockedXyz = new Map<WorldPoint, [number | null, number | null, number | null]>();
  for (const wp of lockedPoints) {
    savedLockedXyz.set(wp, [...wp.lockedXyz] as [number | null, number | null, number | null]);
    wp.lockedXyz = [null, null, null];
    worldPointSavedInferredXyz.set(wp, [...wp.inferredXyz] as [number | null, number | null, number | null]);
    wp.inferredXyz = [null, null, null];
  }

  try {
    const freeSystem = new ConstraintSystem({
      tolerance,
      maxIterations: 200,
      damping,
      verbose: false,
      optimizeCameraIntrinsics: false,
    });

    pointArray.forEach(p => freeSystem.addPoint(p));
    project.arucoMarkers.forEach(marker => freeSystem.addMarker(marker));
    lineArray.forEach(l => freeSystem.addLine(l));
    // Only add enabled viewpoints
    const vpArray = (Array.from(project.viewpoints) as Viewpoint[]).filter(vp => vp.enabledInSolve);
    vpArray.forEach(v => freeSystem.addCamera(v));
    for (const ip of project.imagePoints) {
      const ipConcrete = ip as ImagePoint;
      if (ipConcrete.viewpoint.enabledInSolve) {
        freeSystem.addImagePoint(ipConcrete);
      }
    }
    for (const c of constraintArray) {
      freeSystem.addConstraint(c);
    }

    const freeResult = freeSystem.solve();
    logProgress('FreeSolve', freeResult.residual, `conv=${freeResult.converged} iter=${freeResult.iterations}`);
  } finally {
    for (const [wp, lockedXyz] of savedLockedXyz) {
      wp.lockedXyz = lockedXyz;
      const savedInferred = worldPointSavedInferredXyz.get(wp);
      if (savedInferred) {
        wp.inferredXyz = savedInferred;
        worldPointSavedInferredXyz.delete(wp);
      }
    }
  }
}

/**
 * Places the cameras that nothing has placed yet, one at a time, each against everything known so far:
 * the cameras that have a place already, and the lines, markers and constraints. Returns the ones it placed.
 */
export function runLatePnPInitialization(
  project: Project,
  placedBefore: ReadonlySet<Viewpoint>,
  freeSheets: readonly Sheet[]
): Viewpoint[] {
  // A sheet that nothing holds has a size but no place yet. A first camera placed by one takes over its guessed
  // turn, which disagrees with the circles in the same photo: there the circles place the camera instead.
  const unplacedCorners = new Set(freeSheets.flatMap(sheet => sheet.corners));
  const isLeftToCircles = (vp: Viewpoint): boolean =>
    canCirclesPlace(vp, project.circles) &&
    Array.from(vp.imagePoints).filter(ip => !unplacedCorners.has(ip.worldPoint as WorldPoint)).length < MIN_PNP_POINTS;
  const cameras = new Set(placedBefore);
  const added: Viewpoint[] = [];
  let waiting = (Array.from(project.viewpoints) as Viewpoint[])
    .filter(vp => vp.enabledInSolve && !cameras.has(vp) && vp.imagePoints.size > 0);
  // A camera that fails may have a place once another one is there
  for (let addedBefore = -1; added.length > addedBefore;) {
    addedBefore = added.length;
    waiting = waiting.filter(vp => {
      if (cameras.size === 0 && isLeftToCircles(vp)) return true;
      const result = initializeCameraWithPnP(vp, project.worldPoints, { project, cameras });
      if (result.success && result.reliable) {
        cameras.add(vp);
        added.push(vp);
        log(`[Init] ${vp.name} via late PnP`);
        return false;
      }
      if (result.success) {
        log(`[Init] ${vp.name} late PnP unreliable: ${result.reason}`);
        vp.position = [0, 0, 0];
        vp.rotation = [1, 0, 0, 0];
      }
      return true;
    });
  }
  return added;
}

/** The points clicked in two or more of these cameras, and those clicked in just one. */
export function splitByCameraCount(points: WorldPoint[], cameras: ReadonlySet<Viewpoint>) {
  const multiCameraPoints = new Set<WorldPoint>();
  const singleCameraPoints = new Set<WorldPoint>();
  for (const wp of points) {
    const count = Array.from(wp.imagePoints)
      .filter(ip => cameras.has((ip as ImagePoint).viewpoint as Viewpoint))
      .length;
    if (count >= 2) multiCameraPoints.add(wp);
    else if (count === 1) singleCameraPoints.add(wp);
  }
  return { multiCameraPoints, singleCameraPoints };
}

/** Solves the points and cameras without the circles, first with the focal lengths held, then with them free. */
export function settlePoints(
  project: Project,
  points: ReadonlySet<WorldPoint>,
  cameras: ReadonlySet<Viewpoint>,
  findsFocalLength: (vp: IOptimizableCamera) => boolean,
  tolerance: number,
  maxIterations: number,
  damping: number
): void {
  for (const optimizeCameraIntrinsics of [false, findsFocalLength]) {
    const system = new ConstraintSystem({ tolerance, maxIterations, damping, verbose: false, optimizeCameraIntrinsics });
    addPointsAndCameras(system, project, points, cameras);
    const result = system.solve();
    log(`[Settle] Points before circles: res=${result.residual.toFixed(3)} iter=${result.iterations}`);
  }
}

export function runStage1Optimization(
  project: Project,
  multiCameraPoints: Set<WorldPoint>,
  singleCameraPoints: Set<WorldPoint>,
  initializedViewpointSet: Set<Viewpoint>,
  worldPointArray: WorldPoint[],
  tolerance: number,
  maxIterations: number,
  damping: number,
  verbose: boolean
): number {
  // Stage1: optimize multi-camera points (single-camera points handled in stage2). A single-camera
  // point whose place is known takes part too: without it nothing may hold the scale, the scene
  // shrinks, and the point ends up behind its camera.
  const stage1Points = new Set(multiCameraPoints);
  for (const wp of singleCameraPoints) {
    if (!wp.isFullyConstrained()) continue;
    wp.optimizedXyz = wp.getEffectiveXyz() as [number, number, number];
    stage1Points.add(wp);
  }
  const stage1System = new ConstraintSystem({
    tolerance,
    maxIterations,
    damping,
    verbose,
    optimizeCameraIntrinsics: false,
    regularizationWeight: 0.5,
  });

  const { lines: stage1Lines, imagePoints: stage1ImagePoints } =
    addPointsAndCameras(stage1System, project, stage1Points, initializedViewpointSet);
  project.circles.forEach(circle => stage1System.addCircle(circle));

  if (verbose) {
    log(`[Stage1] WP positions BEFORE:`);
    for (const wp of stage1Points) {
      const pos = wp.optimizedXyz;
      if (pos) {
        const dist = Math.sqrt(pos[0]**2 + pos[1]**2 + pos[2]**2);
        log(`  ${wp.name}: dist=${dist.toFixed(1)}, pos=[${pos.map(x => x.toFixed(1)).join(', ')}]`);
      }
    }
  }

  const stage1Result = stage1System.solve();
  logProgress('Stage1', stage1Result.residual, `WP:${stage1Points.size} L:${stage1Lines} IP:${stage1ImagePoints} conv=${stage1Result.converged} iter=${stage1Result.iterations}`);

  if (verbose) {
    log(`[Stage1] WP positions AFTER:`);
    for (const wp of stage1Points) {
      const pos = wp.optimizedXyz;
      if (pos) {
        const dist = Math.sqrt(pos[0]**2 + pos[1]**2 + pos[2]**2);
        if (dist > 100) {
          log(`  ${wp.name}: dist=${dist.toFixed(1)} [DIVERGED!]`);
        }
      }
    }
  }

  if (singleCameraPoints.size > 0) {
    // A point whose place is known stays there; its lines and rays could only move it off its lock.
    for (const wp of singleCameraPoints) {
      if (!stage1Points.has(wp)) wp.optimizedXyz = undefined;
    }

    const initResult = initializeSingleCameraPoints(
      worldPointArray,
      Array.from(project.lines),
      Array.from(project.constraints),
      initializedViewpointSet,
      { verbose: false }
    );
    log(`[Stage2] Single-cam init: ${initResult.initialized} ok, ${initResult.failed} failed`);
  }

  return stage1Result.residual;
}

export function handleOutliersAndRerun(
  project: Project,
  outliers: OutlierInfo[],
  rmsError: number,
  camerasInitializedViaLatePnP: Set<Viewpoint>,
  camerasInitializedViaVP: Set<Viewpoint>,
  excludedCameras: Set<Viewpoint>,
  excludedCameraNames: string[],
  tolerance: number,
  maxIterations: number,
  damping: number,
  verbose: boolean,
  shouldOptimizeIntrinsics: (vp: IOptimizableCamera) => boolean,
  outlierThreshold: number
): { result: SolverResult; outliers: OutlierInfo[]; rmsError: number; medianError: number } | null {
  // Mark outliers and show compact summary
  for (const outlier of outliers) {
    outlier.imagePoint.isOutlier = true;
  }

  // Show as range with worst 3
  const sorted = [...outliers].sort((a, b) => b.error - a.error);
  const worst3 = sorted.slice(0, 3).map(o => `${o.worldPointName}@${o.viewpointName.substring(0, 8)}:${o.error.toFixed(0)}px`).join(', ');
  const minErr = sorted[sorted.length - 1]?.error.toFixed(0) ?? '0';
  const maxErr = sorted[0]?.error.toFixed(0) ?? '0';
  log(`[Outliers] ${outliers.length} found (${minErr}-${maxErr}px, rms=${rmsError.toFixed(1)}px): ${worst3}${outliers.length > 3 ? '...' : ''}`);

  const outliersByCamera = new Map<Viewpoint, number>();
  for (const outlier of outliers) {
    const vp = outlier.imagePoint.viewpoint as Viewpoint;
    outliersByCamera.set(vp, (outliersByCamera.get(vp) || 0) + 1);
  }

  const camerasToExclude: Viewpoint[] = [];
  for (const [vp, outlierCount] of outliersByCamera) {
    if (camerasInitializedViaLatePnP.has(vp) && !excludedCameras.has(vp) && vp.imagePoints) {
      const totalImagePoints = Array.from(vp.imagePoints).filter(ip => !excludedCameras.has(ip.viewpoint as Viewpoint)).length;
      if (outlierCount === totalImagePoints && totalImagePoints > 0) {
        log(`[WARN] ${vp.name}: 100% outliers - failed late PnP`);
        camerasToExclude.push(vp);
      }
    }
  }

  if (camerasToExclude.length === 0) {
    return null;
  }

  // CRITICAL: Do NOT automatically disable viewpoints when they fail!
  // That's cheating - it hides failure by removing the problematic data.
  // Instead, return a failure result so the solver can try a different approach.
  //
  // If late PnP failed, the solve failed. Period.
  log(`[ERROR] Late PnP cameras failed: ${camerasToExclude.map(c => c.name).join(', ')}`);
  log(`[ERROR] Solve cannot succeed - returning failure instead of cheating by disabling cameras`);

  // Return failure immediately - do not rerun with cameras excluded
  return {
    result: {
      converged: false,
      iterations: 0,
      residual: Infinity,
      error: `Late PnP failed for cameras: ${camerasToExclude.map(c => c.name).join(', ')}`,
    },
    outliers,
    rmsError,
    medianError: rmsError,
  };
}
