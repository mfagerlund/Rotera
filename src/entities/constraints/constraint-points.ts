import type { WorldPoint } from '../world-point'
import type { Constraint } from './base-constraint'
import {
  isDistanceConstraint,
  isAngleConstraint,
  isCollinearPointsConstraint,
  isCoplanarPointsConstraint,
  isParallelLinesConstraint,
  isPerpendicularLinesConstraint,
  isFixedPointConstraint,
  isEqualDistancesConstraint,
  isEqualAnglesConstraint,
  isProjectionConstraint,
} from './type-guards'

/** Every world point a constraint refers to, directly or through its lines. */
export function getConstraintPoints(constraint: Constraint): WorldPoint[] {
  if (isDistanceConstraint(constraint)) {
    return [constraint.pointA, constraint.pointB]
  }
  if (isAngleConstraint(constraint)) {
    return [constraint.pointA, constraint.vertex, constraint.pointC]
  }
  if (isCollinearPointsConstraint(constraint) || isCoplanarPointsConstraint(constraint)) {
    return constraint.points
  }
  if (isParallelLinesConstraint(constraint) || isPerpendicularLinesConstraint(constraint)) {
    const { lineA, lineB } = constraint
    return [lineA.pointA, lineA.pointB, lineB.pointA, lineB.pointB]
  }
  if (isFixedPointConstraint(constraint)) {
    return [constraint.point]
  }
  if (isEqualDistancesConstraint(constraint)) {
    return constraint.distancePairs.flat()
  }
  if (isEqualAnglesConstraint(constraint)) {
    return constraint.angleTriplets.flat()
  }
  if (isProjectionConstraint(constraint)) {
    return [constraint.worldPoint]
  }
  throw new Error(`Unknown constraint type: ${constraint.getConstraintType()}`)
}
