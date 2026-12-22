/**
 * Type definitions for the optimize-project module.
 */

import type { SolverResult, SolverOptions } from '../constraint-system';
import type { OutlierInfo } from '../outlier-detection';
import type { InferenceBranch } from '../inference-branching';
import type { SolveQuality, QualityLevel } from '../quality-thresholds';
import type { InitStrategyId } from '../camera-initialization/init-strategy';

// Re-export quality types and functions from centralized module
export type { SolveQuality, QualityLevel };
export { getSolveQuality, formatRmsError, getQualityBadgeProps, QUALITY_THRESHOLDS } from '../quality-thresholds';

/**
 * Production default values for OptimizeProjectOptions.
 * Tests MUST use these values to match production behavior.
 */
export const OPTIMIZE_PROJECT_DEFAULTS = {
  maxIterations: 500,
  maxAttempts: 3,  // Generates 12 candidates via branching
} as const;

export interface OptimizeProjectOptions extends Omit<SolverOptions, 'optimizeCameraIntrinsics'> {
  autoInitializeCameras?: boolean;
  autoInitializeWorldPoints?: boolean;
  detectOutliers?: boolean;
  outlierThreshold?: number;
  /**
   * Optional async yield function called at phase boundaries to allow UI updates.
   * If provided, the optimizer becomes async and yields between phases.
   * The phase name is passed as a parameter.
   */
  yieldToUI?: (phase: string) => Promise<void>;
  /**
   * If true, optimize camera intrinsics for all cameras.
   * If false, keep intrinsics fixed.
   * If 'auto' (default), optimize intrinsics only for cameras without vanishing lines.
   */
  optimizeCameraIntrinsics?: boolean | 'auto';
  /**
   * If true (default), cameras initialized via vanishing points will have their
   * pose (position and rotation) locked during the final solve. VP initialization
   * provides accurate calibration that shouldn't be disturbed by less-constrained cameras.
   */
  lockVPCameras?: boolean;
  /**
   * Maximum number of solve attempts with different random seeds.
   * If a solve fails (median error > 2px), retry with a new seed.
   * Default: 3. Set to 1 to disable multi-attempt solving.
   */
  maxAttempts?: number;
  /** @internal Skip branch testing (used during recursive branch attempts) */
  _skipBranching?: boolean;
  /** @internal The branch to apply (used during recursive branch attempts) */
  _branch?: InferenceBranch;
  /** @internal Current attempt number (used during recursive multi-attempt) */
  _attempt?: number;
  /** @internal Seed for this attempt (used during recursive multi-attempt) */
  _seed?: number;
  /** @internal Perturbation scale for camera positions (used on retry attempts) */
  _perturbCameras?: number;
  /** @internal Which starting camera pair to take: 0 is the one that fits the shared points best */
  _pairRank?: number;
  /** @internal Guess points along random directions that their lines allow */
  _varyDirections?: boolean;
  /** @internal Skip candidate testing (used during recursive calls) */
  _skipCandidateTesting?: boolean;
  /** @internal Set on candidate probes, which are only compared; the winner is solved again in full */
  _isProbe?: boolean;
  /** @internal Force specific alignment sign (used during candidate testing) */
  _alignmentSign?: 'positive' | 'negative';
  /** @internal Initialization strategy (from candidate testing) */
  _initStrategy?: InitStrategyId;
}

export interface OptimizeProjectResult extends SolverResult {
  /** Residual of a full solve that diverged. `residual` is then that of the restored Stage1 state, which leaves out most of the project. */
  divergedResidual?: number;
  camerasInitialized?: string[];
  camerasExcluded?: string[];
  outliers?: OutlierInfo[];
  /** RMS reprojection error in pixels - used for quality assessment (sensitive to outliers) */
  rmsReprojectionError?: number;
  /** Median reprojection error in pixels - useful for display but not used for quality */
  medianReprojectionError?: number;
  solveTimeMs?: number;
  /** Solve quality assessment - computed by optimizer, use this instead of computing locally */
  quality: SolveQuality;
  /** The world anchor is a marker of unknown size and nothing else gives a length: shape and axes are right, sizes are not */
  scaleUnknown?: boolean;
}
