import React from 'react'
import { observer } from 'mobx-react-lite'
import type { Circle } from '../entities/circle'
import type { Project } from '../entities/project'
import { MeasureInput } from './MeasureInput'

/** The measured diameter, shared by circles of one size; while it is unknown the solved one shows as a hint. */
export const CircleDiameterInput: React.FC<{ circle: Circle; project: Project }> = observer(({ circle, project }) => {
  const owner = circle.radiusOwner
  return (
    <MeasureInput
      project={project}
      value={owner.knownRadius === null ? null : 2 * owner.knownRadius}
      label={`Diameter of ${circle.getName()}`}
      title="Measured diameter. Leave it empty to have it solved. Optimize again after a change."
      placeholder={circle.radius === null ? 'unknown' : `≈ ${Number((2 * circle.radius).toPrecision(4))}`}
      onCommit={(diameter) => owner.setKnownRadius(diameter === null ? null : diameter / 2)}
      optional
    />
  )
})
