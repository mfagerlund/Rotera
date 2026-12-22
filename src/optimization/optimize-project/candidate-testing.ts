/**
 * Unified candidate testing system.
 * Tests all combinations of (strategy × seed × branch × alignment) with lightweight probes,
 * then runs full optimization on the winner.
 *
 * Strategy-as-candidate: instead of the orchestrator's if/else tree picking ONE init strategy,
 * we enumerate all viable strategies and let probe residuals objectively pick the best one.
 */

import { Project } from '../../entities/project';
import type { Circle } from '../../entities/circle';
import { WorldPoint } from '../../entities/world-point';
import { Viewpoint } from '../../entities/viewpoint';
import { generateAllInferenceBranches, InferenceBranch } from '../inference-branching';
import { canInitializeWithVanishingPoints } from '../vanishing-points';
import { knownPointsSettleScene } from '../coordinate-alignment';
import { QUALITY_THRESHOLDS } from '../quality-thresholds';
import { log, logDebug, setCandidateProgress } from '../optimization-logger';
import { OPTIMIZE_PROJECT_DEFAULTS, type OptimizeProjectOptions, type OptimizeProjectResult } from './types';
import { findClickBehindCamera } from './invariants';
import { canCirclesPlace } from '../circle-camera';
import { getViableStrategies, STRATEGIES, type InitStrategyId } from '../camera-initialization/init-strategy';

/**
 * A candidate represents a specific combination of:
 * - Init strategy (vp-pnp, stepped-vp, essential-matrix, late-pnp-only)
 * - Random seed (for camera perturbation and randomized solves)
 * - Inference branch (sign choices for axis-aligned lines)
 * - Alignment sign (for Essential Matrix ambiguous cases)
 */
export interface OptimizationCandidate {
  initStrategy: InitStrategyId | undefined;
  seed: number;
  branch: InferenceBranch | null;
  alignmentSign: 'positive' | 'negative' | undefined;
  perturbCameras: number | undefined;
  /** Which starting camera pair to take: 0 is the one that fits the shared points best */
  pairRank: number | undefined;
  /** Guess points along random directions that their lines allow */
  varyDirections: boolean | undefined;
  description: string;
}

/**
 * Result from probing a candidate
 */
export interface ProbeResult {
  candidate: OptimizationCandidate;
  residual: number;
  /** A point lies behind a camera it was clicked in, so the solution is impossible whatever its residual. */
  isBehindCamera: boolean;
}

interface Attempt {
  seed: number;
  /** Scale of the random moves of the starting cameras */
  perturbCameras: number | undefined;
  pairRank: number;
  varyDirections: boolean;
}

/** The camera pair that fits best, the next best with another focal length, and the best one moved at random. */
const ATTEMPTS: Attempt[] = [
  { seed: 42, perturbCameras: undefined, pairRank: 0, varyDirections: false },
  { seed: 12345, perturbCameras: undefined, pairRank: 1, varyDirections: false },
  { seed: 98768, perturbCameras: 1.5, pairRank: 0, varyDirections: false },
];

/**
 * Without anything to place a first camera by, the cameras follow from guessed points. About one random
 * guess in four leads to the right solution, and one such solve takes some 20 ms.
 */
const GUESSED_START_ATTEMPTS: Attempt[] = [
  ATTEMPTS[0],
  ...Array.from({ length: 16 }, (_, i) => ({
    seed: 1000 + i * 7919, perturbCameras: undefined, pairRank: 0, varyDirections: true,
  })),
];

/**
 * For when no start fits and a camera pair does best: the starting pairs moved far. The pairs themselves and small
 * moves can all lead to the same wrong solution, and a fair share of these leads to the right one.
 */
const FAR_ATTEMPTS: Attempt[] = Array.from({ length: 12 }, (_, i) => ({
  seed: 2000 + i * 7919, perturbCameras: 8, pairRank: i % 4, varyDirections: false,
}));
const MAX_FAR_CANDIDATES = 60;

/** Residuals this close are the same solution or its mirror image: only rounding tells them apart. */
const SAME_RESIDUAL_RATIO = 1.01;

/**
 * RMS (px) below which a solution that two start groups reach is taken for the right one. Clicks that are each
 * off by up to 3 px give about 2 px, and the wrong solutions that several camera pairs share start at 3.6 px.
 */
const AGREED_RMS = 2.5;

/**
 * Possible solutions first, then by residual. Probes that reach the same residual keep the order
 * they were tried in, so that rounding never decides which of two mirror images wins.
 */
export function rankProbes(probes: ProbeResult[]): ProbeResult[] {
  const remaining = [...probes].sort((a, b) =>
    Number(a.isBehindCamera) - Number(b.isBehindCamera) || a.residual - b.residual);
  const ranked: ProbeResult[] = [];
  while (remaining.length > 0) {
    const [best] = remaining;
    const isTied = (p: ProbeResult): boolean =>
      p === best || (p.isBehindCamera === best.isBehindCamera && p.residual <= best.residual * SAME_RESIDUAL_RATIO);
    const end = remaining.findIndex(p => !isTied(p));
    const tied = remaining.splice(0, end < 0 ? remaining.length : end);
    ranked.push(...tied.sort((a, b) => probes.indexOf(a) - probes.indexOf(b)));
  }
  return ranked;
}

/**
 * Generate all candidates to test.
 * Returns a single default candidate if no branching/retry is needed.
 */
export function generateAllCandidates(
  project: Project,
  options: OptimizeProjectOptions
): OptimizationCandidate[] {
  const { maxAttempts = OPTIMIZE_PROJECT_DEFAULTS.maxAttempts, autoInitializeCameras = true, autoInitializeWorldPoints = true } = options;

  // Check if we should skip candidate generation
  // 1. Recursive call (already testing a candidate)
  // 2. No auto-initialization (pure constraint solve - no ambiguity to resolve)
  if (options._skipCandidateTesting || (!autoInitializeCameras && !autoInitializeWorldPoints)) {
    return [{
      initStrategy: options._initStrategy,
      seed: options._seed ?? 42,
      branch: options._branch ?? null,
      alignmentSign: options._alignmentSign,
      perturbCameras: options._perturbCameras,
      pairRank: options._pairRank,
      varyDirections: options._varyDirections,
      description: 'single-candidate',
    }];
  }

  const candidates: OptimizationCandidate[] = [];

  // Generate inference branches
  const branches = generateAllInferenceBranches(project);
  const hasMultipleBranches = branches.length > 1;
  const branchesToTest: (InferenceBranch | null)[] = hasMultipleBranches ? branches : [null];

  // Compute viable strategies from project state
  const viewpointArray = (Array.from(project.viewpoints) as Viewpoint[]).filter(vp => vp.enabledInSolve);
  const worldPointSet = new Set(Array.from(project.worldPoints) as WorldPoint[]);
  const worldPointArray = Array.from(project.worldPoints) as WorldPoint[];
  const lockedPoints = worldPointArray.filter(wp => wp.isFullyConstrained());

  // When autoInitializeCameras is true, the orchestrator will reinitialize ALL cameras
  // regardless of their current position. So for strategy selection, treat all cameras
  // as uninitialized. Previously this checked position===[0,0,0], which caused the
  // strategy system to not activate for post-solve files (cameras had non-zero positions),
  // falling back to legacy VP-PnP only cascade.
  const uninitializedCameras = autoInitializeCameras ? viewpointArray : viewpointArray.filter(vp =>
    vp.position[0] === 0 && vp.position[1] === 0 && vp.position[2] === 0
  );

  let viableStrategies: InitStrategyId[] = [];

  // Strategy selection only for multi-camera projects (2+ cameras).
  // Single-camera projects don't have the multi-camera initialization ambiguity
  // (VP vs stepped-VP vs essential matrix) that strategies are designed to resolve.
  // The legacy cascade handles single-camera init well.
  if (autoInitializeCameras && uninitializedCameras.length >= 2) {
    const canAnyUseVPStrict = uninitializedCameras.some(vp =>
      canInitializeWithVanishingPoints(vp, worldPointSet, { allowSinglePoint: false })
    );
    const canAnyUseVPRelaxed = uninitializedCameras.some(vp =>
      canInitializeWithVanishingPoints(vp, worldPointSet, { allowSinglePoint: true })
    );

    viableStrategies = getViableStrategies({
      uninitializedCameras,
      worldPoints: worldPointSet,
      lockedPoints,
      canAnyUseVPStrict,
      canAnyUseVPRelaxed,
    });
  }

  const startsFromGuesses = uninitializedCameras.length >= 2 && viableStrategies.length === 0 &&
    !uninitializedCameras.some(vp => canCirclesPlace(vp, project.circles));
  const allAttempts = startsFromGuesses ? GUESSED_START_ATTEMPTS : ATTEMPTS;
  const attempts = maxAttempts > 1 ? allAttempts : allAttempts.slice(0, 1);

  // Camera pairs are turned to vanishing points, or to axis lines unless known points settle the scene, which
  // leaves two alignments to choose from. Without either, both would be the same start.
  const turnsToLines = Array.from(project.lines).some(line => ['x', 'y', 'z'].includes(line.direction)) &&
    !knownPointsSettleScene(project.worldPoints);
  const hasAxisDirections = turnsToLines || viewpointArray.some(vp => vp.vanishingLines.size > 0);
  const alignmentSigns = hasAxisDirections ? ['positive', 'negative'] as const : ['positive'] as const;

  // If we have multiple viable strategies, generate candidates per strategy
  if (viableStrategies.length > 1) {
    for (const strategy of viableStrategies) {
      const strategyDef = STRATEGIES[strategy];

      // VP-based strategies are deterministic from geometry - only use seed 42
      // EM is sensitive to starting point - vary all seeds
      const seedsForStrategy = strategyDef.isDeterministic ? [attempts[0]] : attempts;

      for (const attempt of seedsForStrategy) {
        for (const branch of branchesToTest) {
          if (strategyDef.hasAlignmentAmbiguity) {
            candidates.push(...alignmentSigns.map(alignmentSign => ({
              initStrategy: strategy,
              ...attempt,
              branch,
              alignmentSign,
              description: makeDescription(strategy, attempt.seed, branch, alignmentSign),
            })));
          } else {
            candidates.push({
              initStrategy: strategy,
              ...attempt,
              branch,
              alignmentSign: undefined,
              description: makeDescription(strategy, attempt.seed, branch, undefined),
            });
          }
        }
      }
    }

    log(`[Candidates] Generated ${candidates.length} candidates (strategies=${viableStrategies.join(',')}, branches=${branchesToTest.length})`);
  } else {
    // Single or no viable strategy - fall back to old behavior (no strategy dimension)
    // The legacy orchestrator cascade handles strategy selection
    const mightUseEssentialMatrix = viewpointArray.length === 2 && !startsFromGuesses;

    for (const attempt of attempts) {
      for (const branch of branchesToTest) {
        if (mightUseEssentialMatrix) {
          candidates.push(...alignmentSigns.map(alignmentSign => ({
            initStrategy: undefined,
            ...attempt,
            branch,
            alignmentSign,
            description: makeDescription(undefined, attempt.seed, branch, alignmentSign),
          })));
        } else {
          candidates.push({
            initStrategy: undefined,
            ...attempt,
            branch,
            alignmentSign: undefined,
            description: makeDescription(undefined, attempt.seed, branch, undefined),
          });
        }
      }
    }

    log(`[Candidates] Generated ${candidates.length} candidates (attempts=${attempts.length}, branches=${branchesToTest.length}, alignments=${mightUseEssentialMatrix ? alignmentSigns.length : 1})`);
  }

  return candidates;
}

/** The candidates that start from a camera pair (in each alignment there is), started from far around it instead. */
function farCandidates(candidates: OptimizationCandidate[]): OptimizationCandidate[] {
  const signs = candidates.filter(c => c.alignmentSign !== undefined && c.seed === ATTEMPTS[0].seed);
  const hasFurtherAttempts = candidates.some(c => c.alignmentSign !== undefined && c.seed !== ATTEMPTS[0].seed);
  if (!hasFurtherAttempts) return [];
  return FAR_ATTEMPTS.slice(0, Math.floor(MAX_FAR_CANDIDATES / signs.length)).flatMap(attempt => signs.map(sign => ({
    ...sign,
    ...attempt,
    description: makeDescription(sign.initStrategy, attempt.seed, sign.branch, sign.alignmentSign),
  })));
}

/**
 * Create a human-readable description for a candidate
 */
function makeDescription(
  strategy: InitStrategyId | undefined,
  seed: number,
  branch: InferenceBranch | null,
  alignmentSign: 'positive' | 'negative' | undefined
): string {
  const parts: string[] = [];

  if (strategy) {
    parts.push(strategy);
  }

  parts.push(`seed=${seed}`);

  if (branch && branch.choices.length > 0) {
    parts.push(`branch=[${branch.choices.slice(0, 2).join(', ')}${branch.choices.length > 2 ? '...' : ''}]`);
  }

  if (alignmentSign) {
    parts.push(`align=${alignmentSign}`);
  }

  return parts.join(', ');
}

/**
 * Complete camera state for save/restore.
 * Includes ALL fields that could be modified during optimization.
 */
interface SavedViewpointState {
  position: [number, number, number];
  rotation: [number, number, number, number];
  focalLength: number;
  principalPointX: number;
  principalPointY: number;
  aspectRatio: number;
  skewCoefficient: number;
  radialDistortion: [number, number, number];
  tangentialDistortion: [number, number];
  enabledInSolve: boolean;
  isPoseLocked: boolean;
}

interface SavedCircleState {
  normal: [number, number, number] | null;
  radius: number | null;
}

/**
 * Save current project state for restoration
 */
export function saveProjectState(project: Project): {
  worldPoints: Map<WorldPoint, [number, number, number] | undefined>;
  viewpoints: Map<Viewpoint, SavedViewpointState>;
  inferredXyz: Map<WorldPoint, [number | null, number | null, number | null]>;
  circles: Map<Circle, SavedCircleState>;
} {
  const worldPoints = new Map<WorldPoint, [number, number, number] | undefined>();
  const viewpoints = new Map<Viewpoint, SavedViewpointState>();
  const inferredXyz = new Map<WorldPoint, [number | null, number | null, number | null]>();

  for (const wp of project.worldPoints) {
    const point = wp as WorldPoint;
    worldPoints.set(point, point.optimizedXyz ? [...point.optimizedXyz] as [number, number, number] : undefined);
    inferredXyz.set(point, [...point.inferredXyz] as [number | null, number | null, number | null]);
  }

  for (const vp of project.viewpoints) {
    const viewpoint = vp as Viewpoint;
    viewpoints.set(viewpoint, {
      position: [...viewpoint.position] as [number, number, number],
      rotation: [...viewpoint.rotation] as [number, number, number, number],
      focalLength: viewpoint.focalLength,
      principalPointX: viewpoint.principalPointX,
      principalPointY: viewpoint.principalPointY,
      aspectRatio: viewpoint.aspectRatio,
      skewCoefficient: viewpoint.skewCoefficient,
      radialDistortion: [...viewpoint.radialDistortion] as [number, number, number],
      tangentialDistortion: [...viewpoint.tangentialDistortion] as [number, number],
      enabledInSolve: viewpoint.enabledInSolve,
      isPoseLocked: viewpoint.isPoseLocked,
    });
  }

  const circles = new Map(Array.from(project.circles, (circle): [Circle, SavedCircleState] =>
    [circle, { normal: circle.optimizedNormal, radius: circle.optimizedRadius }]));

  return { worldPoints, viewpoints, inferredXyz, circles };
}

/**
 * Restore project state
 */
export function restoreProjectState(
  project: Project,
  state: {
    worldPoints: Map<WorldPoint, [number, number, number] | undefined>;
    viewpoints: Map<Viewpoint, SavedViewpointState>;
    inferredXyz: Map<WorldPoint, [number | null, number | null, number | null]>;
    circles: Map<Circle, SavedCircleState>;
  }
): void {
  for (const [wp, xyz] of state.worldPoints) {
    wp.optimizedXyz = xyz;
  }

  for (const [vp, vpState] of state.viewpoints) {
    vp.position = vpState.position;
    vp.rotation = vpState.rotation;
    vp.focalLength = vpState.focalLength;
    vp.principalPointX = vpState.principalPointX;
    vp.principalPointY = vpState.principalPointY;
    vp.aspectRatio = vpState.aspectRatio;
    vp.skewCoefficient = vpState.skewCoefficient;
    vp.radialDistortion = vpState.radialDistortion;
    vp.tangentialDistortion = vpState.tangentialDistortion;
    vp.enabledInSolve = vpState.enabledInSolve;
    vp.isPoseLocked = vpState.isPoseLocked;
  }

  for (const [wp, inferred] of state.inferredXyz) {
    wp.inferredXyz = inferred;
  }

  for (const [circle, { normal, radius }] of state.circles) {
    circle.optimizedNormal = normal;
    circle.optimizedRadius = radius;
  }
}

/**
 * Build probe options for a candidate optimization run.
 */
function buildProbeOptions(
  candidate: OptimizationCandidate,
  options: OptimizeProjectOptions,
  maxIterations: number
): OptimizeProjectOptions {
  return {
    ...options,
    maxIterations,
    maxAttempts: 1,
    verbose: false,
    _skipCandidateTesting: true,
    _skipBranching: true,
    _branch: candidate.branch ?? undefined,
    _seed: candidate.seed,
    _alignmentSign: candidate.alignmentSign,
    _perturbCameras: candidate.perturbCameras,
    _pairRank: candidate.pairRank,
    _varyDirections: candidate.varyDirections,
    _initStrategy: candidate.initStrategy,
    _attempt: 1,
    _isProbe: true,
  };
}

/** A probe whose full solve diverged counts with that solve, not with the partial Stage1 state it fell back to. */
function rankingResidual(result: OptimizeProjectResult): number {
  return result.divergedResidual ?? result.residual ?? Infinity;
}

/**
 * Test all candidates and return the best one.
 *
 * If candidate count > 24, uses two-tier probing:
 * - Tier 1 (50 iterations): All candidates until a start group holds a good enough one, keep top 8
 * - Tier 2 (200 iterations): Top 8, pick best
 *
 * @param project The project to optimize
 * @param options Optimization options
 * @param optimizeProject The optimization function to use for testing
 * A candidate that leaves a point behind a camera that sees it is only used when no other is possible,
 * and when the winner's full solve ends that way, the next best candidate is solved instead.
 *
 * @returns The best result, or null if candidate testing is disabled
 */
export async function testAllCandidates(
  project: Project,
  options: OptimizeProjectOptions,
  optimizeProject: (project: Project, options: OptimizeProjectOptions) => Promise<OptimizeProjectResult>
): Promise<OptimizeProjectResult | null> {
  // Generate all candidates
  const candidates = generateAllCandidates(project, options);

  // If only one candidate, skip testing (normal single solve)
  if (candidates.length === 1) {
    log(`[Candidates] Only 1 candidate - skipping candidate testing, running single solve`);
    return null;
  }

  // Candidates are ranked on the residual (norm over all residuals, constraints included).
  // It grows with the number of clicks, so whether a probe is good enough to stop the search
  // is also judged on its RMS reprojection error. Short of that, the search goes on until two start groups
  // (strategy + seed) reach the same best residual with an RMS that clicks a little off can explain:
  // from then on only strategies not tried yet are probed, not further seeds of those already tried.
  const GOOD_ENOUGH_RESIDUAL = 10.0;
  const isGoodEnough = (residual: number, rms: number): boolean =>
    residual < GOOD_ENOUGH_RESIDUAL && rms < QUALITY_THRESHOLDS.EXCELLENT;

  // Candidates that differ only by sign (branch, alignment) are compared on full cost:
  // the search stops early only once a whole start group (strategy + seed) has been probed.
  const endsStartGroup = (list: OptimizationCandidate[], i: number): boolean =>
    list[i + 1]?.initStrategy !== list[i].initStrategy || list[i + 1]?.seed !== list[i].seed;

  // Save original state
  const originalState = saveProjectState(project);

  let candidatesToTest = candidates;
  const useTwoTier = candidates.length > 24;

  // Tier 1: Quick probes to narrow down if too many candidates
  if (useTwoTier) {
    const TIER1_ITERATIONS = 50;
    log(`[Candidates] Two-tier probing: ${candidates.length} candidates, tier1=${TIER1_ITERATIONS} iter`);

    const tier1Results: ProbeResult[] = [];
    let goodEnough = false;

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      setCandidateProgress(i + 1, candidates.length);
      restoreProjectState(project, originalState);

      try {
        const probeResult = await optimizeProject(project, buildProbeOptions(candidate, options, TIER1_ITERATIONS));
        const residual = rankingResidual(probeResult);
        const isBehindCamera = findClickBehindCamera(project, probeResult) !== undefined;
        tier1Results.push({ candidate, residual, isBehindCamera });
        goodEnough ||= !isBehindCamera && isGoodEnough(residual, probeResult.rmsReprojectionError ?? Infinity);
      } catch {
        tier1Results.push({ candidate, residual: Infinity, isBehindCamera: false });
      }

      if (goodEnough && endsStartGroup(candidates, i)) {
        log(`[Candidates] Tier 1 stopped after ${i + 1} of ${candidates.length}: good enough`);
        break;
      }
    }

    // Keep the best 8, in the order they were generated so that start groups stay together
    const top = rankProbes(tier1Results).slice(0, 8);
    candidatesToTest = top.map(t => t.candidate).sort((a, b) => candidates.indexOf(a) - candidates.indexOf(b));
    log(`[Candidates] Tier 1 done. Top 8 residuals: [${top.map(t => t.residual.toFixed(1)).join(', ')}]`);
  }

  // Main probing (tier 2 if two-tier, otherwise single-tier)
  const PROBE_ITERATIONS = Math.min(options.maxIterations ?? 200, 200);

  let bestResidual = Infinity;
  let bestRms = Infinity;
  const probes: ProbeResult[] = [];
  const probedStrategies = new Map<InitStrategyId | undefined, number>();
  const groupResiduals: number[] = [];
  let groupResidual = Infinity;
  let triedFar = false;
  const isAgreed = (): boolean =>
    bestRms < AGREED_RMS && groupResiduals.filter(r => r <= bestResidual * SAME_RESIDUAL_RATIO).length >= 2;

  for (let i = 0; ; i++) {
    if (i === candidatesToTest.length && !triedFar && bestRms >= QUALITY_THRESHOLDS.ACCEPTABLE && !isAgreed()) {
      triedFar = true;
      // Where another kind of start does best, the camera pair is not what holds the solve back
      if (rankProbes(probes)[0]?.candidate.alignmentSign !== undefined) {
        const far = farCandidates(candidates);
        log(`[Candidates] No start fits: ${far.length} more from far around the camera pairs`);
        candidatesToTest = [...candidatesToTest, ...far];
      }
    }
    if (i >= candidatesToTest.length) break;
    const candidate = candidatesToTest[i];
    const probedSeed = probedStrategies.get(candidate.initStrategy);
    if (isAgreed() && probedSeed !== undefined && probedSeed !== candidate.seed) {
      continue;
    }
    probedStrategies.set(candidate.initStrategy, candidate.seed);
    setCandidateProgress(i + 1, candidatesToTest.length);
    restoreProjectState(project, originalState);

    try {
      const probeResult = await optimizeProject(project, buildProbeOptions(candidate, options, PROBE_ITERATIONS));

      const residual = rankingResidual(probeResult);
      const isBehindCamera = findClickBehindCamera(project, probeResult) !== undefined;
      logDebug(`[Candidate] #${i + 1}/${candidatesToTest.length}: ${candidate.description} -> residual=${residual.toFixed(1)}${isBehindCamera ? ' (point behind camera)' : ''}`);

      if (residual < Infinity) probes.push({ candidate, residual, isBehindCamera });
      if (!isBehindCamera) {
        groupResidual = Math.min(groupResidual, residual);
        if (residual < bestResidual) {
          bestResidual = residual;
          bestRms = probeResult.rmsReprojectionError ?? Infinity;
        }
      }
    } catch {
      logDebug(`[Candidate] #${i + 1}/${candidatesToTest.length}: ${candidate.description} -> FAILED (exception)`);
    }

    const groupDone = endsStartGroup(candidatesToTest, i);
    if (groupDone) {
      groupResiduals.push(groupResidual);
      groupResidual = Infinity;
    }
    if (groupDone && isGoodEnough(bestResidual, bestRms)) {
      log(`[Candidate] Good enough after ${i + 1} of ${candidatesToTest.length} - skipping remaining start groups`);
      break;
    }
  }

  // Clear candidate progress
  setCandidateProgress(0, 0);

  // Full optimization of the best candidate, or of the next best while a point ends up behind a camera
  let fullResult: OptimizeProjectResult | null = null;
  for (const { candidate, residual } of rankProbes(probes)) {
    log(`[Candidate] Winner: ${candidate.description} (probe residual=${residual.toFixed(1)})`);
    log(`[Candidate] Running full optimization with user's maxIterations...`);

    restoreProjectState(project, originalState);

    fullResult = await optimizeProject(project, {
      ...options,
      _skipCandidateTesting: true,
      _skipBranching: true,
      _branch: candidate.branch ?? undefined,
      _seed: candidate.seed,
      _alignmentSign: candidate.alignmentSign,
      _perturbCameras: candidate.perturbCameras,
      _pairRank: candidate.pairRank,
      _varyDirections: candidate.varyDirections,
      _initStrategy: candidate.initStrategy,
      _attempt: 1,
    });

    const behind = findClickBehindCamera(project, fullResult);
    if (!behind) break;
    log(`[Candidate] Rejected: ${behind.imagePoint.worldPoint.getName()} is behind ${behind.imagePoint.viewpoint.getName()}`);
  }

  return fullResult;
}
