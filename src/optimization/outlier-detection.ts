/**
 * Outlier detection for optimization results.
 * Identifies image points with unusually high reprojection errors.
 */

import { Project } from '../entities/project';
import { ImagePoint } from '../entities/imagePoint';

export interface OutlierInfo {
  imagePoint: ImagePoint;
  error: number;
  worldPointName: string;
  viewpointName: string;
}

/**
 * Detect outliers based on reprojection error relative to median.
 *
 * @param project The project to analyze
 * @param threshold Multiplier for median error to determine outlier threshold
 * @param viewpoints Optional array of viewpoints to analyze. If not provided, uses all enabled viewpoints.
 * @returns Object containing outliers array, error statistics, and actual threshold used
 */
export function detectOutliers(
  project: Project,
  threshold: number,
  viewpoints?: import('../entities/viewpoint').Viewpoint[]
): { outliers: OutlierInfo[]; medianError: number | undefined; meanError: number | undefined; rmsError: number | undefined; actualThreshold: number } {
  const errors: number[] = [];
  const imagePointErrors: Array<{ imagePoint: ImagePoint; error: number }> = [];

  // Use provided viewpoints or filter to enabled ones
  const vpsToAnalyze = viewpoints ?? Array.from(project.viewpoints).filter(vp => vp.enabledInSolve);

  for (const vp of vpsToAnalyze) {
    for (const ip of vp.imagePoints) {
      const ipConcrete = ip as ImagePoint;
      if (ipConcrete.lastResiduals && ipConcrete.lastResiduals.length === 2) {
        const error = Math.sqrt(ipConcrete.lastResiduals[0] ** 2 + ipConcrete.lastResiduals[1] ** 2);
        errors.push(error);
        imagePointErrors.push({ imagePoint: ipConcrete, error });
      }
    }
  }

  // Clicks on circles and edges count in the errors, but there is no point to report as an outlier
  for (const { clicks } of [...project.circles, ...project.lines]) {
    for (const click of clicks) {
      if (click.lastResiduals.length === 2 && vpsToAnalyze.includes(click.viewpoint)) {
        errors.push(Math.hypot(click.lastResiduals[0], click.lastResiduals[1]));
      }
    }
  }

  errors.sort((a, b) => a - b);

  // Return undefined when no data — 0 would falsely indicate "perfect"
  const medianError = errors.length > 0 ? errors[Math.floor(errors.length / 2)] : undefined;
  const sumError = errors.reduce((sum, e) => sum + e, 0);
  const sumSquaredError = errors.reduce((sum, e) => sum + e * e, 0);
  const meanError = errors.length > 0 ? sumError / errors.length : undefined;
  const rmsError = errors.length > 0 ? Math.sqrt(sumSquaredError / errors.length) : undefined;

  // Clamp outlier threshold to [50, 80] range:
  // - Floor at 50px: avoid flagging good points when median is low
  // - Ceiling at 80px: always flag really bad points even when median is high
  const outlierThreshold = Math.max(50, Math.min(threshold * (medianError ?? 0), 80));

  const outliers: OutlierInfo[] = [];
  for (const { imagePoint, error } of imagePointErrors) {
    if (error > outlierThreshold) {
      outliers.push({
        imagePoint,
        error,
        worldPointName: imagePoint.worldPoint.getName(),
        viewpointName: imagePoint.viewpoint.getName(),
      });
    }
  }

  outliers.sort((a, b) => b.error - a.error);

  return { outliers, medianError, meanError, rmsError, actualThreshold: outlierThreshold };
}
