/** Finds the rectangles of known size among the lines and constraints of a project, whoever drew them. */

import type { Line } from '../entities/line';
import { PerpendicularLinesConstraint } from '../entities/constraints/perpendicular-lines-constraint';
import type { Project } from '../entities/project';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';

/** Four points joined by four lines of known length, opposite ones equal, with a right angle between two of them. */
export interface KnownRectangle {
  name: string;
  /** Around the outline; the first two span the width */
  corners: readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint];
  width: number;
  height: number;
  viewpoints: Viewpoint[];
}

const farEnd = (line: Line, end: WorldPoint): WorldPoint => (line.pointA === end ? line.pointB : line.pointA);

/** The rectangles none of whose corners has a locked or inferred coordinate, so that only the photos place them. */
export function findFreeRectangles(project: Project): KnownRectangle[] {
  const linesAt = new Map<WorldPoint, Line[]>();
  for (const line of project.lines) {
    if (line.targetLength === undefined) continue;
    for (const end of [line.pointA, line.pointB]) linesAt.set(end, [...linesAt.get(end) ?? [], line]);
  }

  const found = new Map<WorldPoint, KnownRectangle[]>();
  const rectangles: KnownRectangle[] = [];
  for (const constraint of project.constraints) {
    if (!(constraint instanceof PerpendicularLinesConstraint)) continue;
    const { lineA: across, lineB: along } = constraint;
    const { targetLength: width } = across;
    const { targetLength: height } = along;
    if (width === undefined || height === undefined) continue;
    const corner = [across.pointA, across.pointB].find(end => end === along.pointA || end === along.pointB);
    if (!corner) continue;
    const beside = farEnd(across, corner);
    const above = farEnd(along, corner);
    const opposite = (linesAt.get(beside) ?? [])
      .filter(line => line !== across && line.targetLength === height)
      .map(line => farEnd(line, beside))
      .find(end => end !== corner && (linesAt.get(above) ?? [])
        .some(line => line !== along && line.targetLength === width && farEnd(line, above) === end));
    if (!opposite) continue;

    const corners = [corner, beside, opposite, above] as const;
    if (corners.some(point => point.getEffectiveXyz().some(value => value !== null))) continue;
    // A rectangle with several right angles marked is still one rectangle
    if (found.get(corner)?.some(other => corners.every(point => other.corners.includes(point)))) continue;
    const rectangle: KnownRectangle = {
      name: `${corner.name} to ${opposite.name}`,
      corners, width, height,
      viewpoints: Array.from(project.viewpoints)
        .filter(view => corners.some(point => view.getImagePointsForWorldPoint(point).length > 0)),
    };
    rectangles.push(rectangle);
    for (const point of corners) found.set(point, [...found.get(point) ?? [], rectangle]);
  }
  return rectangles;
}
