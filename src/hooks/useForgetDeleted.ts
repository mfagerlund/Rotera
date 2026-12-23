import { useEffect } from 'react'
import { reaction } from 'mobx'
import { isInProject } from '../components/entities/entity-kinds'
import type { Project } from '../entities/project'
import type { EntitySelection, ISelectable } from '../types/selectable'

/** Whatever removes an entity from the project, the selection and the hover let go of it. */
export function useForgetDeleted(
  project: Project | null,
  selection: EntitySelection,
  hoveredEntity: ISelectable | null,
  keepSelected: (keep: (entity: ISelectable) => boolean) => void,
  setHoveredEntity: (entity: ISelectable | null) => void
): void {
  useEffect(() => {
    if (!project) return
    return reaction(
      () => [...selection.items, ...(hoveredEntity ? [hoveredEntity] : [])].filter(entity => !isInProject(entity, project)),
      gone => {
        if (gone.length === 0) return
        keepSelected(entity => isInProject(entity, project))
        if (hoveredEntity && gone.includes(hoveredEntity)) setHoveredEntity(null)
      },
      { fireImmediately: true }
    )
  }, [project, selection, hoveredEntity, keepSelected, setHoveredEntity])
}
