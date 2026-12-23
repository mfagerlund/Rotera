/**
 * Main optimization orchestrator.
 * Coordinates camera initialization, world point initialization, and bundle adjustment.
 */

import { Project } from '../../entities/project';
import { ConstraintSystem, SolverResult } from '../constraint-system';
import { Viewpoint } from '../../entities/viewpoint';
import { WorldPoint } from '../../entities/world-point';
import { ImagePoint } from '../../entities/imagePoint';
import { Line } from '../../entities/line';
import { initializeWorldPoints as unifiedInitialize } from '../unified-initialization/index';
import { canInitializeWithVanishingPoints } from '../vanishing-points';
import { alignSceneToLineDirections, alignSceneToLockedPoints, knownPointsSettleScene, AlignmentQualityCallback, AlignmentResult } from '../coordinate-alignment/index';
import type { IOptimizableCamera } from '../IOptimizable';
import { log, logProgress, clearOptimizationLogs, setVerbosity, getBestResidualSoFar } from '../optimization-logger';
import { initializeCameras } from '../camera-initialization';
import { detectOutliers } from '../outlier-detection';
import type { OutlierInfo } from '../outlier-detection';
import { findSuspectClicks } from './suspect-clicks';
import { QUALITY_THRESHOLDS } from '../quality-thresholds';
import {
  resetOptimizationState,
  resetCamerasForInitialization,
  applyBranchToInferredXyz,
} from '../state-reset';
import { validateProjectConstraints } from '../validation';
import {
  applyScaleFromAxisLines,
  translateToAnchorPoint,
  fixCamerasAtLockedPoints,
  offsetCamerasFromOrigin,
  applyScaleFromLockedPointPairs,
} from '../initialization-phases';
import { applyScaleFromMarkers, correctSheetTilts, seedSheetPoses } from '../marker-pose';
import { findFreeRectangles } from '../../entities/rectangle';
import { setAnchorScale } from '../marker-scale';
import { canCirclesPlace, placeCamerasByCircles } from '../circle-camera';
import { applyScaleFromCircles, seedCircles } from '../circle-seed';
import { seedEdgeEnds } from '../edge-seed';
import type { OptimizeProjectOptions, OptimizeProjectResult } from './types';
import { getSolveQuality } from './types';
import { applyCameraPerturbation, setAttemptSeed } from './multi-attempt';
import { testAllCandidates } from './candidate-testing';
import { assertSolutionInvariants, findClickBehindCamera } from './invariants';
import {
  applyScaleAndTranslateForTest,
  runFreeSolve,
  settlePoints,
  splitByCameraCount,
  runLatePnPInitialization,
  runStage1Optimization,
  handleOutliersAndRerun,
  snapshotSolverState,
  restoreSolverState,
  SolverStateSnapshot,
} from './helpers';

// Version for tracking code updates
const OPTIMIZER_VERSION = '2.6.0-branch-first';
/** Turning markers over changes the cameras a little, which can show another one; more rounds than this find nothing new. */
const MAX_TILT_ROUNDS = 3;
/** Enough for the cameras to settle around a marker on the wrong tilt; the rest of such a solve only crawls. */
const ROUGH_SOLVE_ITERATIONS = 15;

/**
 * Main optimization entry point for the project.
 * Orchestrates camera initialization, world point initialization, and bundle adjustment.
 *
 * If yieldToUI callback is provided, the function runs async with UI updates between phases.
 * Otherwise it runs synchronously for maximum performance.
 */
export async function optimizeProject(
  project: Project,
  options: OptimizeProjectOptions = {}
): Promise<OptimizeProjectResult> {
  const { yieldToUI } = options;
  // GUARD: Ensure we have an actual Project instance, not a plain object
  if (typeof project.propagateInferences !== 'function') {
    throw new Error(
      'optimizeProject received a plain object instead of a Project instance. ' +
      'DO NOT use spread operator on Project or create fake project objects. ' +
      'Pass the actual Project instance from the store.'
    );
  }

  // TOP-LEVEL ENTRY POINT: Reset ALL stale state from previous solves
  // This is the SINGLE place where state is reset. Tests and UI both go through here.
  // Recursive calls (probes, re-runs) skip this because they manage their own state.
  const isTopLevel = !options._skipCandidateTesting && !options._skipBranching && options._attempt === undefined;

  // The candidates are chosen by which points have a known place, so that must be current
  if (isTopLevel) project.propagateInferences();

  // Before the logs are cleared, because this may solve a copy of the project first
  const anchorScale = isTopLevel ? await setAnchorScale(project, options, optimizeProject) : null;

  if (isTopLevel) {
    clearOptimizationLogs();
    setVerbosity(options.verbose ? 'verbose' : 'normal');
    log(`[Optimize] v${OPTIMIZER_VERSION}`);
    log(`[Optimize] WP:${project.worldPoints.size} L:${project.lines.size} VP:${project.viewpoints.size} IP:${project.imagePoints.size} C:${project.constraints.size}`);
    // Log options for debugging test/UI discrepancies
    log(`[Optimize] Options: maxIter=${options.maxIterations ?? 500} maxAttempts=${options.maxAttempts ?? 3} autoInitCam=${options.autoInitializeCameras ?? true} autoInitWP=${options.autoInitializeWorldPoints ?? true}`);
    if (anchorScale) log(anchorScale.message);
  }

  // UNIFIED CANDIDATE TESTING: Replaces multi-attempt, branch-testing, and alignment-retry
  // Tests all combinations (seed × branch × alignment) with lightweight probes, then runs full solve on winner
  const candidateResult = await testAllCandidates(project, options, optimizeProject);
  if (candidateResult) {
    if (isTopLevel) assertSolutionInvariants(project, candidateResult);
    candidateResult.scaleUnknown = anchorScale?.scaleUnknown;
    return candidateResult;
  }

  // The seed is module state and every await lets another solve run, so each phase sets it again. It is set
  // after the await, not inside an async helper: returning from one is another await.
  const startPhase = (): void => setAttemptSeed(options._seed, options._attempt ?? 0);

  const {
    autoInitializeCameras = true,
    autoInitializeWorldPoints = true,
    detectOutliers: shouldDetectOutliers = true,
    outlierThreshold = 3.0,
    tolerance = 1e-6,
    maxIterations = 10000,
    damping = 0.1,
    verbose = false,
    optimizeCameraIntrinsics = 'auto',
    lockVPCameras = false,
    _pairRank: pairRank = 0,
  } = options;

  resetOptimizationState(project);

  // Apply branch coordinates if provided
  if (options._branch) {
    applyBranchToInferredXyz(project, options._branch);
  }

  const startTime = performance.now();

  // Create arrays once from project collections - reuse throughout
  const worldPointArray = Array.from(project.worldPoints) as WorldPoint[];
  const lineArray = Array.from(project.lines) as Line[];
  // Filter to only include viewpoints that are enabled in solve
  const viewpointArray = (Array.from(project.viewpoints) as Viewpoint[]).filter(vp => vp.enabledInSolve);
  const constraintArray = Array.from(project.constraints);
  const worldPointSet = new Set<WorldPoint>(worldPointArray);

  // Log if any viewpoints are disabled
  const disabledCount = project.viewpoints.size - viewpointArray.length;
  if (disabledCount > 0) {
    log(`[Optimize] ${disabledCount} viewpoint(s) disabled, solving with ${viewpointArray.length} viewpoint(s)`);
  }

  const camerasInitialized: string[] = [];
  const camerasInitializedViaLatePnP = new Set<Viewpoint>();
  const camerasInitializedViaVP = new Set<Viewpoint>();
  let usedEssentialMatrix = false;
  let appliedScaleFactor = 1.0;
  let steppedVPInitReverted = false;
  let vpEmHybridApplied = false;
  let camerasFailedToStart = false;

  // PHASE 1: Camera Initialization
  await yieldToUI?.('Phase 1: Camera Initialization');
  startPhase();
  if (autoInitializeCameras || autoInitializeWorldPoints) {
    if (autoInitializeCameras) {
      resetCamerasForInitialization(project);
    }

    const uninitializedCameras = viewpointArray.filter(vp => {
      return vp.position[0] === 0 && vp.position[1] === 0 && vp.position[2] === 0;
    });

    if (uninitializedCameras.length >= 1 && autoInitializeCameras) {
      const lockedPoints = worldPointArray.filter(wp => wp.isFullyConstrained());

      const validation = validateProjectConstraints(project);
      if (!validation.valid) {
        throw new Error(validation.error!);
      }

      const canAnyUninitCameraUseVPStrict = uninitializedCameras.some(vp =>
        canInitializeWithVanishingPoints(vp as Viewpoint, worldPointSet, { allowSinglePoint: false })
      );
      const canAnyUninitCameraUseVPRelaxed = uninitializedCameras.some(vp =>
        canInitializeWithVanishingPoints(vp as Viewpoint, worldPointSet, { allowSinglePoint: true })
      );

      const initResult = initializeCameras({
        uninitializedCameras: uninitializedCameras as Viewpoint[],
        worldPoints: worldPointSet,
        lockedPoints,
        canAnyUseVPStrict: canAnyUninitCameraUseVPStrict,
        canAnyUseVPRelaxed: canAnyUninitCameraUseVPRelaxed,
        pairRank,
        alignmentSign: options._alignmentSign,
        strategy: options._initStrategy,
        circlesCanPlaceCameras: uninitializedCameras.some(vp => canCirclesPlace(vp, project.circles)),
      });

      camerasInitialized.push(...initResult.camerasInitialized);
      for (const vp of initResult.camerasInitializedViaVP) {
        camerasInitializedViaVP.add(vp);
      }
      usedEssentialMatrix = initResult.diagnostics.usedEssentialMatrix;
      steppedVPInitReverted = initResult.diagnostics.steppedVPInitReverted;
      vpEmHybridApplied = initResult.diagnostics.vpEmHybridApplied;
      camerasFailedToStart = uninitializedCameras.length >= 2 && initResult.camerasInitialized.length === 0;

      // Apply camera perturbation on retry attempts
      applyCameraPerturbation(project, options._perturbCameras, usedEssentialMatrix);
    }
  }

  const lockedPointsForCheck = worldPointArray.filter(wp => wp.isFullyConstrained());
  let hasSingleAxisConstraint = false;

  // Helper to build initialized viewpoint set from camera names
  const buildInitializedViewpointSet = () => {
    const set = new Set<Viewpoint>();
    for (const vpName of camerasInitialized) {
      const vp = viewpointArray.find(v => v.name === vpName);
      if (vp) set.add(vp);
    }
    return set;
  };

  // What has its own size or pose gets its start from the photos that are placed so far
  const freeRectangles = findFreeRectangles(project);
  const freeSheets = [...Array.from(project.arucoMarkers).filter(marker => !marker.isAnchored), ...freeRectangles];
  const placedByShape = new Set([
    ...[...project.arucoMarkers, ...freeRectangles].flatMap(sheet => sheet.corners),
    ...Array.from(project.circles, circle => circle.center),
  ]);
  const seedEdges = (placed: ReadonlySet<Viewpoint>, inWorldFrame: boolean): Set<WorldPoint> =>
    seedEdgeEnds(lineArray, placedByShape, placed, inWorldFrame);
  const seedShapes = (placed: ReadonlySet<Viewpoint>): void => {
    seedSheetPoses(freeSheets, placed);
    seedCircles(project.circles, placed);
    seedEdges(placed, true);
  };
  // An anchored marker in only one photo is not triangulated, yet it ties the scene to the world: it is placed
  // from the camera that sees it first.
  const alignToLockedPoints = (lockedPoints: WorldPoint[], placed: ReadonlySet<Viewpoint>): void => {
    const { multiCameraPoints } = splitByCameraCount(worldPointArray, placed);
    const singlePhotoAnchors = Array.from(project.arucoMarkers)
      .filter(marker => marker.isAnchored && !marker.corners.some(corner => multiCameraPoints.has(corner)));
    seedSheetPoses(singlePhotoAnchors, placed);
    alignSceneToLockedPoints(viewpointArray, worldPointArray, lockedPoints);
  };
  const placeCamerasByPoints = (): void => {
    for (const vp of runLatePnPInitialization(project, buildInitializedViewpointSet(), freeSheets)) {
      camerasInitialized.push(vp.name);
      camerasInitializedViaLatePnP.add(vp);
    }
  };
  const applyScaleFromKnownSizes = (placed: ReadonlySet<Viewpoint>): number => {
    const factor = applyScaleFromMarkers(project.arucoMarkers, worldPointArray, viewpointArray, placed);
    return factor !== 1 ? factor : applyScaleFromCircles(project.circles, worldPointArray, viewpointArray, placed);
  };

  // PHASE 2: World Point Initialization
  await yieldToUI?.('Phase 2: World Point Initialization');
  startPhase();
  if (autoInitializeWorldPoints) {
    const initializedViewpointSet = buildInitializedViewpointSet();

    // A line to a point that no photo shows, like the center of a circle, has no direction of its own to compare
    // with yet: it can neither turn the scene nor give it a scale.
    // An end that follows from clicks along the edges that meet there is as good as a clicked one.
    const edgeEnds = seedEdges(initializedViewpointSet, vpEmHybridApplied || !usedEssentialMatrix);
    const isLocated = (point: WorldPoint): boolean => 
      point.imagePoints.size > 0 || point.isFullyConstrained() || edgeEnds.has(point);
    const locatedLines = lineArray.filter(l => isLocated(l.pointA) && isLocated(l.pointB));
    const axisConstrainedLines = locatedLines.filter(l => l.direction && ['x', 'y', 'z'].includes(l.direction));
    const uniqueAxisDirections = new Set(axisConstrainedLines.map(l => l.direction));
    const hasSingleAxisOnly = uniqueAxisDirections.size === 1;

    // Handle camera-at-origin conflict
    if (usedEssentialMatrix && (hasSingleAxisOnly || steppedVPInitReverted)) {
      offsetCamerasFromOrigin(viewpointArray, lockedPointsForCheck, axisConstrainedLines);
    }

    // Three known points turn the scene better than the direction of a line between points that are still guesses
    const useFreeSolve = usedEssentialMatrix &&
      (axisConstrainedLines.length === 0 || (!vpEmHybridApplied && knownPointsSettleScene(worldPointArray)));
    if (useFreeSolve) {
      log('[FreeSolve] The known points place the scene - using free solve then align');
    }

    unifiedInitialize(worldPointArray, lineArray, constraintArray, {
      sceneScale: 10.0,
      verbose: false,
      initializedViewpoints: initializedViewpointSet,
      vpInitializedViewpoints: camerasInitializedViaVP,
      skipLockedPoints: useFreeSolve,
      varyDirections: options._varyDirections,
    });

    if (axisConstrainedLines.length > 0 && !useFreeSolve) {
      // Create quality callback for degenerate Essential Matrix cases
      const qualityCallback: AlignmentQualityCallback | undefined = usedEssentialMatrix
        ? (maxIter: number) => {
            // Apply scale and translation before testing
            applyScaleAndTranslateForTest(axisConstrainedLines, worldPointArray, viewpointArray, lockedPointsForCheck);

            const testSystem = new ConstraintSystem({
              maxIterations: maxIter,
              tolerance: 1e-4,
              verbose: false,
            });
            worldPointArray.forEach(p => testSystem.addPoint(p));
            project.arucoMarkers.forEach(marker => testSystem.addMarker(marker));
            lineArray.forEach(l => testSystem.addLine(l));
            viewpointArray.forEach(v => testSystem.addCamera(v));
            for (const ip of project.imagePoints) {
              testSystem.addImagePoint(ip as ImagePoint);
            }
            for (const c of constraintArray) {
              testSystem.addConstraint(c);
            }
            const testResult = testSystem.solve();
            return testResult.residual ?? Infinity;
          }
        : undefined;

      // Align scene to line directions
      let alignmentResult: AlignmentResult;
      if (vpEmHybridApplied || !usedEssentialMatrix) {
        // Vanishing points and locked points already place cameras in the world frame. Turning the scene
        // to fit a line whose points are only guesses so far would take it away from the locked points.
        log(`[Align] Skipping - the cameras are already in the world frame`);
        alignmentResult = { success: true, ambiguous: false };
      } else {
        // Use forced alignment sign if provided (from candidate testing)
        const forceSign = options._alignmentSign;
        alignmentResult = alignSceneToLineDirections(viewpointArray, worldPointArray, locatedLines, usedEssentialMatrix, qualityCallback, forceSign);
      }

      // Apply scale from axis lines (both Essential Matrix and VP paths can have targetLength lines)
      const linesWithTargetLength = axisConstrainedLines.filter(l => l.targetLength !== undefined);
      log(`[Scale] axisConstrainedLines=${axisConstrainedLines.length}, linesWithTargetLength=${linesWithTargetLength.length}, usedEssentialMatrix=${usedEssentialMatrix}`);
      if (linesWithTargetLength.length > 0) {
        appliedScaleFactor = applyScaleFromAxisLines(locatedLines, worldPointArray, viewpointArray);
      } else if (usedEssentialMatrix || lockedPointsForCheck.length < 2) {
        appliedScaleFactor = applyScaleFromKnownSizes(initializedViewpointSet);
      }

      // Translate to anchor point
      if (usedEssentialMatrix && lockedPointsForCheck.length >= 1) {
        translateToAnchorPoint(lockedPointsForCheck, worldPointArray, viewpointArray);
      }

      if (usedEssentialMatrix && uniqueAxisDirections.size < 2) {
        log('[WARN] Single axis constraint - one rotational DoF unresolved');
        hasSingleAxisConstraint = true;
      }

      // Fix cameras at locked points - only for cameras that are actually initialized
      const initializedCameraSet = new Set(camerasInitialized);
      fixCamerasAtLockedPoints(viewpointArray, lockedPointsForCheck, appliedScaleFactor, initializedCameraSet);

    } else if (useFreeSolve && lockedPointsForCheck.length < 2) {
      log('[WARN] No axis constraints + <2 locked points - orientation arbitrary');
    }

    // Free solve path
    const hasFreeMarker = Array.from(project.arucoMarkers).some(marker => !marker.isAnchored);
    if (useFreeSolve && (constraintArray.length > 0 || hasFreeMarker)) {
      applyScaleFromKnownSizes(initializedViewpointSet);
      seedShapes(initializedViewpointSet);
      runFreeSolve(project, worldPointArray, lineArray, constraintArray, lockedPointsForCheck, tolerance, damping);
    }

    // Apply similarity transform for free-solve path or scale for PnP path
    if (useFreeSolve && lockedPointsForCheck.length >= 1) {
      alignToLockedPoints(lockedPointsForCheck, initializedViewpointSet);
    } else if (!usedEssentialMatrix && lockedPointsForCheck.length >= 2) {
      applyScaleFromLockedPointPairs(lockedPointsForCheck, worldPointArray, viewpointArray);
    }
    seedShapes(initializedViewpointSet);
  }

  // PHASE 3: Late PnP Initialization
  await yieldToUI?.('Phase 3: Late PnP Initialization');
  startPhase();
  if (autoInitializeCameras) {
    placeCamerasByPoints();
  }

  // Build intrinsics optimization function
  const shouldOptimizeIntrinsics = (vp: IOptimizableCamera) => {
    if (typeof optimizeCameraIntrinsics === 'boolean') {
      return optimizeCameraIntrinsics;
    }
    // A VP-initialised camera already has its focal length from its vanishing points.
    // A late-PnP camera only has the default guess, so it must be optimised even with VLs.
    if (vp.vanishingLines.size > 0 && !camerasInitializedViaLatePnP.has(vp as Viewpoint)) {
      return false;
    }
    if (hasSingleAxisConstraint) {
      return false;
    }
    return true;
  };

  // A circle seeded from cameras that are still off pulls them into a wrong solution, so where
  // the points found the cameras, the points settle them (focal lengths included) first.
  if (project.circles.size > 0) {
    const placed = buildInitializedViewpointSet();
    const { multiCameraPoints: shared, singleCameraPoints: single } = splitByCameraCount(worldPointArray, placed);
    // In a single photo, corners of markers and rectangles and points of known place still tell where the camera is
    const sheetCorners = new Set([...project.arucoMarkers, ...freeRectangles].flatMap(sheet => sheet.corners));
    const settling = shared.size >= 4
      ? shared
      : new Set([...shared, ...Array.from(single).filter(wp => sheetCorners.has(wp) || wp.isFullyConstrained())]);
    if (settling.size >= 4) {
      const settle = (): void =>
        settlePoints(project, settling, placed, shouldOptimizeIntrinsics, tolerance, maxIterations, damping);
      settle();
      if (settling !== shared && correctSheetTilts(freeSheets, placed)) settle();
      const lockedPoints = worldPointArray.filter(wp => wp.isFullyConstrained());
      if (lockedPoints.length >= 3 && lockedPoints.filter(wp => settling.has(wp)).length < 3) {
        // The locked points took no part, so nothing held the scene to the world while it settled
        alignToLockedPoints(lockedPoints, placed);
      }
      const hasKnownLength = constraintArray.length > 0 || lineArray.some(line => line.targetLength !== undefined);
      if (lockedPoints.length < 2 && !hasKnownLength) {
        applyScaleFromKnownSizes(placed);
        translateToAnchorPoint(lockedPoints, worldPointArray, viewpointArray);
      }
    }
  }
  seedShapes(buildInitializedViewpointSet());

  // Cameras that see too few points for any of the above may still show a circle
  if (autoInitializeCameras && project.circles.size > 0) {
    const placed = buildInitializedViewpointSet();
    const added = placeCamerasByCircles({
      circles: Array.from(project.circles),
      points: worldPointArray,
      lines: lineArray,
      constraints: constraintArray,
      findsFocalLength: shouldOptimizeIntrinsics,
    }, placed, viewpointArray.filter(vp => !placed.has(vp)));
    camerasInitialized.push(...added.map(vp => vp.name));
    if (added.length > 0 && freeSheets.length > 0) {
      seedSheetPoses(freeSheets, buildInitializedViewpointSet());
      placeCamerasByPoints();
    }
  }
  if (camerasFailedToStart && camerasInitialized.length === 0) {
    throw new Error(
      'No image could be placed. Click 7 or more of the same points in two images, or give more lines ' +
      'in the images a direction (X, Y or Z aligned).'
    );
  }

  const initializedViewpointSet = buildInitializedViewpointSet();

  // PHASE 4: Stage1 Multi-camera Optimization
  await yieldToUI?.('Phase 4: Stage1 Multi-camera Optimization');
  startPhase();
  const { multiCameraPoints, singleCameraPoints } = splitByCameraCount(worldPointArray, initializedViewpointSet);

  const needsStage1 = (singleCameraPoints.size > 0 || usedEssentialMatrix) && multiCameraPoints.size >= 4;
  let stage1Snapshot: SolverStateSnapshot | undefined;
  if (needsStage1) {
    const stage1Residual = runStage1Optimization(
      project,
      multiCameraPoints,
      singleCameraPoints,
      initializedViewpointSet,
      worldPointArray,
      tolerance,
      maxIterations,
      damping,
      verbose
    );
    // The cameras moved, and the hidden ends of edges did not take part
    seedEdges(initializedViewpointSet, true);
    // Snapshot state after Stage1 in case full solve diverges; one with points behind a camera is no solution
    if (!findClickBehindCamera(project, {})) {
      stage1Snapshot = snapshotSolverState(worldPointArray, viewpointArray, project.circles, stage1Residual);
    }
  }

  // PHASE 5: Full Optimization (LM Solver)
  await yieldToUI?.('Phase 5: Running Levenberg-Marquardt solver...');
  startPhase();
  const excludedCameras = new Set<Viewpoint>();
  const excludedCameraNames: string[] = [];

  // Save original isPoseLocked state before potentially overriding for lockVPCameras
  const savedPoseLocks = new Map<Viewpoint, boolean>();
  if (lockVPCameras && camerasInitializedViaVP.size > 0) {
    for (const vp of camerasInitializedViaVP) {
      savedPoseLocks.set(vp, vp.isPoseLocked);
      vp.isPoseLocked = true;
    }
    log(`[Lock] ${camerasInitializedViaVP.size} VP camera(s) pose-locked for final solve`);
  }

  const buildSystem = (
    optimizeCameraIntrinsics: (camera: IOptimizableCamera) => boolean,
    regularizationWeight: number
  ): ConstraintSystem => {
    const system = new ConstraintSystem({
      tolerance,
      maxIterations,
      damping,
      verbose,
      optimizeCameraIntrinsics,
      regularizationWeight,
    });
    project.worldPoints.forEach(p => system.addPoint(p as WorldPoint));
    project.arucoMarkers.forEach(marker => system.addMarker(marker));
    project.circles.forEach(circle => system.addCircle(circle));
    project.lines.forEach(l => system.addLine(l));
    // Only enabled viewpoints and their image points take part
    viewpointArray.forEach(v => system.addCamera(v));
    project.imagePoints.forEach(ip => {
      const ipConcrete = ip as ImagePoint;
      if ((ipConcrete.viewpoint as Viewpoint).enabledInSolve) {
        system.addImagePoint(ipConcrete);
      }
    });
    project.constraints.forEach(c => system.addConstraint(c));
    return system;
  };
  let system = buildSystem(shouldOptimizeIntrinsics, hasSingleAxisConstraint ? 0.1 : 0);

  // A marker or rectangle on the wrong one of its two tilts keeps the solver crawling until it runs out of
  // iterations, so a short solve shows the wrong ones first.
  if (freeSheets.length > 0) {
    const rough = system.solve({ centerPrincipalPoint: true, maxIterations: ROUGH_SOLVE_ITERATIONS });
    const moved = correctSheetTilts(freeSheets, initializedViewpointSet);
    log(`[Solve] Rough solve for tilts: residual=${rough.residual.toFixed(3)} iter=${rough.iterations} moved=${moved}`);
  }

  // A free principal point trades off against rotation and focal length. Freed from a rough start it
  // can run far outside the image and stay there, so it is first held at the image center.
  if (viewpointArray.some(v => v.isPossiblyCropped && shouldOptimizeIntrinsics(v))) {
    const centered = system.solve({ centerPrincipalPoint: true });
    log(`[Solve] Principal point centered: residual=${centered.residual.toFixed(3)} iter=${centered.iterations}`);
  }

  let result: SolverResult = system.solve();
  let divergedResidual: number | undefined;

  // The solve above holds the intrinsics of cameras whose start is too rough to free them (vanishing
  // lines, single axis). From its solution they are safe to free, and so is the regularization to drop.
  if (!options._isProbe && optimizeCameraIntrinsics === 'auto' && viewpointArray.some(v => !shouldOptimizeIntrinsics(v))) {
    system = buildSystem(() => true, 0);
    result = system.solve();
    log(`[Solve] Intrinsics freed: residual=${result.residual.toFixed(3)} iter=${result.iterations}`);
  }

  // With the cameras solved, a marker or rectangle started on the wrong one of its two tilts shows
  for (let round = 0; round < MAX_TILT_ROUNDS; round++) {
    const before = snapshotSolverState(worldPointArray, viewpointArray, project.circles, result.residual);
    if (!correctSheetTilts(freeSheets, initializedViewpointSet)) break;
    const corrected = system.solve();
    log(`[Solve] Tilts corrected: residual=${corrected.residual.toFixed(3)} iter=${corrected.iterations}`);
    if (corrected.residual >= result.residual) {
      restoreSolverState(before);
      break;
    }
    result = corrected;
  }

  // PHASE 7: Outlier Detection
  await yieldToUI?.('Phase 7: Detecting outliers...');
  startPhase();
  let outliers: OutlierInfo[] | undefined;
  let rmsReprojectionError: number | undefined;
  let medianReprojectionError: number | undefined;

  const hasClicks = project.imagePoints.size > 0 || [...project.circles, ...project.lines].some(curve => curve.clicks.size > 0);
  if (shouldDetectOutliers && hasClicks) {
    // Reset outlier flags only for enabled viewpoints
    for (const vp of viewpointArray) {
      for (const ip of vp.imagePoints) {
        (ip as ImagePoint).isOutlier = false;
      }
    }

    const detection = detectOutliers(project, outlierThreshold, viewpointArray);
    outliers = detection.outliers;
    rmsReprojectionError = detection.rmsError;
    medianReprojectionError = detection.medianError;
  }

  // Log solve result with progress tracking
  const camInfo = viewpointArray.map(v => `${v.name}:f=${v.focalLength.toFixed(0)}`).join(' ');
  logProgress('Solve', result.residual, `conv=${result.converged} iter=${result.iterations} rms=${rmsReprojectionError?.toFixed(2) ?? '?'}px | ${camInfo}${result.error ? ` | err=${result.error}` : ''}`);

  // If full solve diverged compared to Stage1, restore Stage1 state
  // This happens when single-camera points or full constraints destabilize the solve
  // A residual this small is a solution, however much smaller the one of Stage1 was
  if (stage1Snapshot && result.residual > Math.max(stage1Snapshot.residual * 10, QUALITY_THRESHOLDS.EXCELLENT)) {
    log(`[Restore] Full solve diverged (${result.residual.toFixed(1)} vs Stage1: ${stage1Snapshot.residual.toFixed(1)}) - restoring Stage1 state`);
    restoreSolverState(stage1Snapshot);
    divergedResidual = result.residual;
    result = {
      converged: true,
      iterations: result.iterations,
      residual: stage1Snapshot.residual,
      error: 'Full solve diverged, restored Stage1 state (single-camera constraints may be violated)',
    };
    // Recalculate outliers with restored state
    if (shouldDetectOutliers && hasClicks) {
      const detection = detectOutliers(project, outlierThreshold, viewpointArray);
      outliers = detection.outliers;
      rmsReprojectionError = detection.rmsError;
      medianReprojectionError = detection.medianError;
    }
  }

  // Handle outliers and potential re-run
  if (outliers && outliers.length > 0) {
    const rerunResult = handleOutliersAndRerun(
      project,
      outliers,
      rmsReprojectionError!,
      camerasInitializedViaLatePnP,
      camerasInitializedViaVP,
      excludedCameras,
      excludedCameraNames,
      tolerance,
      maxIterations,
      damping,
      verbose,
      shouldOptimizeIntrinsics,
      outlierThreshold
    );

    if (rerunResult) {
      result = rerunResult.result;
      divergedResidual = undefined;
      outliers = rerunResult.outliers;
      rmsReprojectionError = rerunResult.rmsError;
      medianReprojectionError = rerunResult.medianError;
    }
  }

  if (!options._isProbe && outliers && rmsReprojectionError! >= QUALITY_THRESHOLDS.EXCELLENT) {
    for (const imagePoint of findSuspectClicks(system)) {
      if (imagePoint.isOutlier) continue;
      imagePoint.isOutlier = true;
      const [du, dv] = imagePoint.lastResiduals;
      outliers.push({
        imagePoint,
        error: Math.hypot(du, dv),
        worldPointName: imagePoint.worldPoint.getName(),
        viewpointName: imagePoint.viewpoint.getName(),
      });
      log(`[Suspect] ${imagePoint.worldPoint.getName()}@${imagePoint.viewpoint.getName()}`);
    }
  }

  // Restore isPoseLocked state that was overridden for lockVPCameras
  for (const [vp, wasLocked] of savedPoseLocks) {
    vp.isPoseLocked = wasLocked;
  }

  // Final summary
  const solveTimeMs = performance.now() - startTime;
  const quality = getSolveQuality(rmsReprojectionError, result.residual);
  const bestRes = getBestResidualSoFar();
  const isBest = Math.abs(result.residual - bestRes) < 0.01;
  const bestInfo = isBest ? '' : ` (best was ${bestRes.toFixed(1)})`;
  log(`[Summary] ${'*'.repeat(quality.stars)} ${quality.label} | error=${result.residual.toFixed(3)}${bestInfo} | rms=${rmsReprojectionError?.toFixed(2) ?? '?'}px | iter=${result.iterations} | conv=${result.converged} | ${solveTimeMs.toFixed(0)}ms`);

  const finalResult: OptimizeProjectResult = {
    ...result,
    camerasInitialized: camerasInitialized.length > 0 ? camerasInitialized : undefined,
    camerasExcluded: excludedCameraNames.length > 0 ? excludedCameraNames : undefined,
    outliers,
    rmsReprojectionError,
    medianReprojectionError,
    solveTimeMs,
    divergedResidual,
    quality,
    scaleUnknown: anchorScale?.scaleUnknown,
  };
  if (isTopLevel) assertSolutionInvariants(project, finalResult);
  return finalResult;
}
