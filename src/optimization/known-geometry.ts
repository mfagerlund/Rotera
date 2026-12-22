import type { Project } from '../entities/project';
import type { ImagePoint } from '../entities/imagePoint';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { getConstraintPoints } from '../entities/constraints';
import type { ConstraintSystem } from './constraint-system';

/** Everything known about these points, as these cameras see them: lines, clicks, markers and constraints. */
export function addPointsAndCameras(
  system: ConstraintSystem,
  project: Project,
  points: ReadonlySet<WorldPoint>,
  cameras: ReadonlySet<Viewpoint>,
  heldCameras: ReadonlySet<Viewpoint> = new Set()
): { lines: number; imagePoints: number } {
  points.forEach(p => system.addPoint(p));
  project.arucoMarkers.forEach(marker => system.addMarker(marker));
  let lines = 0;
  project.lines.forEach(l => {
    if (points.has(l.pointA) && points.has(l.pointB)) {
      system.addLine(l);
      lines++;
    }
  });
  for (const vp of project.viewpoints) {
    if (vp.enabledInSolve && cameras.has(vp)) system.addCamera(vp, { held: heldCameras.has(vp) });
  }
  let imagePoints = 0;
  project.imagePoints.forEach(ip => {
    const ipConcrete = ip as ImagePoint;
    if (ipConcrete.viewpoint.enabledInSolve && points.has(ipConcrete.worldPoint as WorldPoint) && cameras.has(ipConcrete.viewpoint as Viewpoint)) {
      system.addImagePoint(ipConcrete);
      imagePoints++;
    }
  });
  project.constraints.forEach(c => {
    if (getConstraintPoints(c).every(p => points.has(p))) system.addConstraint(c);
  });
  return { lines, imagePoints };
}
