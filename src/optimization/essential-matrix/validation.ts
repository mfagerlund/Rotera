/**
 * RANSAC-based validation and error computation for Essential Matrix estimation.
 */

import type { Correspondence, RansacResult } from './types';
import { estimateEssentialMatrix7Point, estimateEssentialMatrix8Point } from './estimation';
import { decomposeEssentialMatrix, checkCheirality } from './decomposition';
import { matmul3x3 } from './matrix-utils';
import { createRng, type SeededRng } from '../seeded-random';

/**
 * Compute the Sampson error for a single correspondence against an Essential Matrix.
 * First-order approximation to geometric error: (x2^T E x1)^2 / (||Ex1||^2_2 + ||E^Tx2||^2_2)
 */
function computeSampsonError(E: number[][], c: Correspondence): number {
  const x1 = [c.x1, c.y1, 1];
  const x2 = [c.x2, c.y2, 1];

  const Ex1 = [
    E[0][0] * x1[0] + E[0][1] * x1[1] + E[0][2] * x1[2],
    E[1][0] * x1[0] + E[1][1] * x1[1] + E[1][2] * x1[2],
    E[2][0] * x1[0] + E[2][1] * x1[1] + E[2][2] * x1[2]
  ];
  const Etx2 = [
    E[0][0] * x2[0] + E[1][0] * x2[1] + E[2][0] * x2[2],
    E[0][1] * x2[0] + E[1][1] * x2[1] + E[2][1] * x2[2],
    E[0][2] * x2[0] + E[1][2] * x2[1] + E[2][2] * x2[2]
  ];
  const x2tEx1 = x2[0] * Ex1[0] + x2[1] * Ex1[1] + x2[2] * Ex1[2];
  const denom = Ex1[0] * Ex1[0] + Ex1[1] * Ex1[1] + Etx2[0] * Etx2[0] + Etx2[1] * Etx2[1];

  return denom > 1e-10 ? (x2tEx1 * x2tEx1) / denom : Infinity;
}

/** Total Sampson error of all points, where a badly misplaced point counts for no more than `maxError` */
function computeTotalSampsonError(E: number[][], correspondences: Correspondence[], maxError: number): number {
  return correspondences.reduce((total, c) => total + Math.min(computeSampsonError(E, c), maxError), 0);
}

/**
 * E = [t]x R. An estimate from points is only close to this form, so it can fit the points
 * well while the camera pair taken from it does not.
 */
function essentialMatrixOf(R: number[][], [x, y, z]: number[]): number[][] {
  return matmul3x3([[0, -z, y], [z, 0, -x], [-y, x, 0]], R);
}

/** `count` different indices below `max` */
function randomSample(rng: SeededRng, count: number, max: number): number[] {
  const indices = new Set<number>();
  while (indices.size < count) indices.add(rng.randomInt(0, max - 1));
  return [...indices];
}

/**
 * RANSAC-based Essential Matrix estimation using the 7-point algorithm, plus the least-squares estimate over
 * all points. Selects the solution with the most points in front of both cameras, then the lowest error.
 * The samples follow the solve's seed, so that another attempt can find another camera pair.
 *
 * @param correspondences - All point correspondences
 * @param sampleCount - Number of 7-point samples to try
 * @param maxError - Sampson error above which a point counts as misplaced
 * @returns Best Essential Matrix and its decomposition, or null if none has half the points in front of both cameras
 */
export function ransacEssentialMatrix(
  correspondences: Correspondence[],
  sampleCount: number,
  maxError: number
): RansacResult | null {
  const n = correspondences.length;
  if (n < 7) {
    return null;
  }

  const rng = createRng(400);
  const estimates: number[][][] = n >= 8 ? [estimateEssentialMatrix8Point(correspondences)] : [];
  for (let i = 0; i < (n === 7 ? 1 : sampleCount); i++) {
    estimates.push(...estimateEssentialMatrix7Point(randomSample(rng, 7, n).map(index => correspondences[index])));
  }

  let best: RansacResult | null = null;
  for (const estimate of estimates) {
    for (const { R, t } of decomposeEssentialMatrix(estimate)) {
      const cheiralityScore = checkCheirality(correspondences, R, t, false);
      if (cheiralityScore < n * 0.5) continue;
      const E = essentialMatrixOf(R, t);
      const totalError = computeTotalSampsonError(E, correspondences, maxError);
      if (best === null || cheiralityScore > best.cheiralityScore ||
        (cheiralityScore === best.cheiralityScore && totalError < best.totalError)) {
        best = { E, R, t, cheiralityScore, totalError };
      }
    }
  }
  return best;
}
