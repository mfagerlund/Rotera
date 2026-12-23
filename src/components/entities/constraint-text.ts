import {
  AngleConstraint,
  CollinearPointsConstraint,
  DistanceConstraint,
  EqualAnglesConstraint,
  EqualDistancesConstraint,
  FixedPointConstraint,
  ParallelLinesConstraint,
  PerpendicularLinesConstraint,
  type Constraint
} from '../../entities/constraints'
import type { Project } from '../../entities/project'

const names = (parts: Iterable<{ getName(): string }>, separator: string): string =>
  Array.from(parts, part => part.getName()).join(separator)

/** The points or lines a constraint is between */
export function describeConstraintParts(constraint: Constraint): string {
  if (constraint instanceof DistanceConstraint) return names([constraint.pointA, constraint.pointB], '-')
  if (constraint instanceof AngleConstraint) return names([constraint.pointA, constraint.vertex, constraint.pointC], '-')
  if (constraint instanceof ParallelLinesConstraint || constraint instanceof PerpendicularLinesConstraint) {
    return names([constraint.lineA, constraint.lineB], ', ')
  }
  if (constraint instanceof FixedPointConstraint) return constraint.point.getName()
  if (constraint instanceof CollinearPointsConstraint) return names(constraint.points, ', ')
  if (constraint instanceof EqualDistancesConstraint) return `${constraint.distancePairs.length} pairs`
  if (constraint instanceof EqualAnglesConstraint) return `${constraint.angleTriplets.length} angles`
  return '-'
}

/** The value a constraint asks for, where it has one */
export function describeConstraintTarget(constraint: Constraint, { worldUnit }: Project): string {
  if (constraint instanceof DistanceConstraint) return `${constraint.targetDistance.toFixed(2)} ${worldUnit}`
  if (constraint instanceof AngleConstraint) return `${constraint.targetAngle.toFixed(1)}deg`
  if (constraint instanceof FixedPointConstraint) {
    return `[${constraint.targetXyz.map(value => value.toFixed(1)).join(',')}] ${worldUnit}`
  }
  return '-'
}
