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
import { getConstraintPoints } from '../../entities/constraints';
import { canInitializeWithVanishingPoints } from '../vanishing-points';
import { applyScaleFromAxisLines, translateToAnchorPoint } from '../initialization-phases';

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

export function runLatePnPInitialization(
  project: Project,
  camerasInitialized: string[],
  camerasInitializedViaLatePnP: Set<Viewpoint>,
  camerasInitializedViaVP: Set<Viewpoint>,
  tolerance: number,
  damping: number
): void {
  // Only consider enabled viewpoints for late PnP
  const viewpointArray = Array.from(project.viewpoints).filter(vp => vp.enabledInSolve);
  const worldPointSet = new Set(project.worldPoints);

  const stillUninitializedCameras = viewpointArray.filter(vp => {
    return !camerasInitialized.includes(vp.name);
  });

  const camerasNeedingLatePnP = stillUninitializedCameras.filter(vp => {
    const vpConcrete = vp as Viewpoint;
    const hasImagePoints = vpConcrete.imagePoints.size > 0;
    const vpConstrainedPoints = Array.from(vpConcrete.imagePoints).filter(ip =>
      (ip.worldPoint as WorldPoint).isFullyConstrained()
    );
    const canUseVP = canInitializeWithVanishingPoints(vpConcrete, worldPointSet);
    return hasImagePoints && vpConstrainedPoints.length < 3 && !canUseVP;
  });

  let latePnPCamerasCanSelfConstrain = false;
  if (camerasNeedingLatePnP.length >= 2) {
    const worldPointsSeenByLatePnP = new Map<WorldPoint, number>();
    for (const vp of camerasNeedingLatePnP) {
      const vpConcrete = vp as Viewpoint;
      for (const ip of vpConcrete.imagePoints) {
        const wp = ip.worldPoint as WorldPoint;
        const count = worldPointsSeenByLatePnP.get(wp) ?? 0;
        worldPointsSeenByLatePnP.set(wp, count + 1);
      }
    }
    const sharedPoints = Array.from(worldPointsSeenByLatePnP.values()).filter(count => count >= 2).length;
    if (sharedPoints >= 5) {
      latePnPCamerasCanSelfConstrain = true;
      log(`[Prelim] Skip: ${camerasNeedingLatePnP.length} late-PnP cameras share ${sharedPoints} points`);
    }
  }

  if (camerasInitialized.length > 0 && camerasNeedingLatePnP.length > 0 && !latePnPCamerasCanSelfConstrain) {
    log(`[Prelim] ${camerasInitialized.length} init camera(s), ${camerasNeedingLatePnP.length} need late PnP`);
    // Preliminary optimization with initialized cameras only - triangulate shared points
    const prelimSystem = new ConstraintSystem({
      tolerance,
      maxIterations: 500,
      damping,
      verbose: false,
      optimizeCameraIntrinsics: false,
    });

    project.arucoMarkers.forEach(marker => prelimSystem.addMarker(marker));
    project.circles.forEach(circle => prelimSystem.addCircle(circle));

    const worldPointArray = Array.from(project.worldPoints) as WorldPoint[];
    const initializedCameraSet = new Set(camerasInitialized);
    const uninitializedCameraSet = new Set(camerasNeedingLatePnP.map(vp => vp.name));
    const prelimPoints = new Set<WorldPoint>();

    // For prelim, only include points that are visible in BOTH:
    // 1. At least one initialized camera (for triangulation)
    // 2. At least one uninitialized camera (will be used for late PnP)
    // This prevents unshared points from pulling shared points into wrong positions.
    for (const wp of worldPointArray) {
      const visibleInInitialized = Array.from(wp.imagePoints).some(ip =>
        initializedCameraSet.has((ip as ImagePoint).viewpoint.name)
      );
      const visibleInUninitialized = Array.from(wp.imagePoints).some(ip =>
        uninitializedCameraSet.has((ip as ImagePoint).viewpoint.name)
      );
      if (visibleInInitialized && visibleInUninitialized) {
        prelimSystem.addPoint(wp);
        prelimPoints.add(wp);
      }
    }

    for (const line of project.lines) {
      if (prelimPoints.has(line.pointA as WorldPoint) && prelimPoints.has(line.pointB as WorldPoint)) {
        prelimSystem.addLine(line);
      }
    }

    for (const vp of viewpointArray) {
      if (initializedCameraSet.has(vp.name)) {
        prelimSystem.addCamera(vp as Viewpoint);
      }
    }

    for (const ip of project.imagePoints) {
      const ipConcrete = ip as ImagePoint;
      if (ipConcrete.viewpoint.enabledInSolve &&
          prelimPoints.has(ipConcrete.worldPoint as WorldPoint) &&
          initializedCameraSet.has(ipConcrete.viewpoint.name)) {
        prelimSystem.addImagePoint(ipConcrete);
      }
    }

    // Only add constraints whose points are all in prelimPoints
    for (const c of project.constraints) {
      if (getConstraintPoints(c).every(p => prelimPoints.has(p))) {
        prelimSystem.addConstraint(c);
      }
    }

    const prelimResult = prelimSystem.solve();
    logProgress('Prelim', prelimResult.residual, `conv=${prelimResult.converged} iter=${prelimResult.iterations}`);
  }

  // Build set of initialized camera names for triangulation check
  const initializedCameraSet = new Set(camerasInitialized);

  // Save world point positions before the late PnP loop when multiple cameras need PnP.
  // The ConstraintSystem solve inside PnP writes back to all entities (including world points),
  // which would corrupt positions for subsequent late PnP calls.
  const needSaveRestore = stillUninitializedCameras.length > 1;
  let savedPositions: Map<WorldPoint, [number, number, number]> | null = null;
  if (needSaveRestore) {
    savedPositions = new Map();
    for (const wp of worldPointSet) {
      const wpConcrete = wp as WorldPoint;
      if (wpConcrete.optimizedXyz) {
        savedPositions.set(wpConcrete, [...wpConcrete.optimizedXyz] as [number, number, number]);
      }
    }
  }

  for (const vp of stillUninitializedCameras) {
    const vpConcrete = vp as Viewpoint;
    const hasImagePoints = vpConcrete.imagePoints.size > 0;
    const hasTriangulatedPoints = Array.from(vpConcrete.imagePoints).some(ip =>
      (ip.worldPoint as WorldPoint).optimizedXyz !== undefined && (ip.worldPoint as WorldPoint).optimizedXyz !== null
    );

    if (hasImagePoints && hasTriangulatedPoints) {
      // Pass initialized camera names so PnP only uses truly triangulated points
      // (visible in 2+ initialized cameras), not single-camera points with optimizedXyz
      const pnpResult = initializeCameraWithPnP(vpConcrete, worldPointSet, {
        useTriangulatedPoints: true,
        initializedCameraNames: initializedCameraSet,
      });

      // Restore world point positions after PnP (camera pose is kept).
      // Only needed when multiple cameras need PnP to prevent corruption between calls.
      if (savedPositions) {
        for (const [wp, pos] of savedPositions) {
          wp.optimizedXyz = pos;
        }
      }

      if (pnpResult.success && pnpResult.reliable) {
        camerasInitialized.push(vpConcrete.name);
        initializedCameraSet.add(vpConcrete.name);  // Update set for subsequent PnP calls
        camerasInitializedViaLatePnP.add(vpConcrete);
        log(`[Init] ${vpConcrete.name} via late PnP`);
      } else if (pnpResult.success && !pnpResult.reliable) {
        log(`[Init] ${vpConcrete.name} late PnP unreliable: ${pnpResult.reason}`);
        vpConcrete.position = [0, 0, 0];
        vpConcrete.rotation = [1, 0, 0, 0];
      }
    }
  }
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

/** Everything known about these points, as these cameras see them: lines, clicks, markers and constraints. */
function addPointsAndCameras(
  system: ConstraintSystem,
  project: Project,
  points: ReadonlySet<WorldPoint>,
  cameras: ReadonlySet<Viewpoint>
): { lines: number; imagePoints: number } {
  points.forEach(p => system.addPoint(p));
  project.arucoMarkers.forEach(marker => system.addMarker(marker));
  let lines = 0;
  project.lines.forEach(l => {
    if (points.has(l.pointA as WorldPoint) && points.has(l.pointB as WorldPoint)) {
      system.addLine(l);
      lines++;
    }
  });
  for (const vp of project.viewpoints) {
    const vpConcrete = vp as Viewpoint;
    if (vpConcrete.enabledInSolve && cameras.has(vpConcrete)) {
      system.addCamera(vpConcrete);
    }
  }
  let imagePoints = 0;
  project.imagePoints.forEach(ip => {
    const ipConcrete = ip as ImagePoint;
    if (ipConcrete.viewpoint.enabledInSolve &&
        points.has(ipConcrete.worldPoint as WorldPoint) &&
        cameras.has(ipConcrete.viewpoint as Viewpoint)) {
      system.addImagePoint(ipConcrete);
      imagePoints++;
    }
  });
  project.constraints.forEach(c => {
    if (getConstraintPoints(c).every(p => points.has(p))) {
      system.addConstraint(c);
    }
  });
  return { lines, imagePoints };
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
