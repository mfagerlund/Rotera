/**
 * Hard invariants every finished solve must satisfy. A violation is a solver bug,
 * never a property of the user's data, so these throw instead of logging.
 */

import type { Project } from '../../entities/project';
import type { Viewpoint } from '../../entities/viewpoint';
import type { WorldPoint } from '../../entities/world-point';
import type { ImagePoint } from '../../entities/imagePoint';
import { quaternionToMatrix } from '../math-utils-common';
import { worldToCamera } from '../../utils/projection';
import type { OptimizeProjectResult } from './types';

const LOCK_TOLERANCE = 1e-6;
const DET_TOLERANCE = 1e-6;
const AXES = ['X', 'Y', 'Z'];

function det3(m: number[][]): number {
  return (
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  );
}

function assertLocksHold(point: WorldPoint): void {
  const xyz = point.optimizedXyz;
  if (!xyz) return;
  for (let axis = 0; axis < 3; axis++) {
    const locked = point.lockedXyz[axis];
    if (locked === null) continue;
    if (Math.abs(xyz[axis] - locked) > LOCK_TOLERANCE * Math.max(1, Math.abs(locked))) {
      throw new Error(
        `Solver invariant violated: ${point.name}.${AXES[axis]} is locked to ${locked} but solved to ${xyz[axis]}`
      );
    }
  }
}

function assertProperRotation(viewpoint: Viewpoint): void {
  const det = det3(quaternionToMatrix(viewpoint.rotation));
  if (Math.abs(det - 1) > DET_TOLERANCE) {
    throw new Error(`Solver invariant violated: camera ${viewpoint.name} rotation has determinant ${det}, expected +1`);
  }
}

function assertPointsInFront(viewpoint: Viewpoint, outliers: Set<ImagePoint>): void {
  for (const imagePoint of viewpoint.imagePoints) {
    const point = imagePoint.worldPoint as WorldPoint;
    if (!point.optimizedXyz || outliers.has(imagePoint as ImagePoint)) continue;
    const depth = worldToCamera(point.optimizedXyz, viewpoint)[2];
    if (!(depth > 0)) {
      throw new Error(
        `Solver invariant violated: ${point.name} is observed by camera ${viewpoint.name} but solved at depth ${depth}`
      );
    }
  }
}

/**
 * Throw if the solved project breaks a lock, holds an improper camera rotation,
 * or places an observed (non-outlier) point at or behind a solved camera.
 */
export function assertSolutionInvariants(project: Project, result: OptimizeProjectResult): void {
  for (const point of project.worldPoints) {
    assertLocksHold(point as WorldPoint);
  }

  const excluded = new Set(result.camerasExcluded ?? []);
  const outliers = new Set<ImagePoint>((result.outliers ?? []).map(o => o.imagePoint));
  for (const vp of project.viewpoints) {
    const viewpoint = vp as Viewpoint;
    if (!viewpoint.enabledInSolve || excluded.has(viewpoint.name)) continue;
    assertProperRotation(viewpoint);
    assertPointsInFront(viewpoint, outliers);
  }
}
