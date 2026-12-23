/** Deleting entities of any kind, for the lists and the Delete key alike. */
import type { Project } from '../../entities/project'
import type { DomainOperations } from '../../hooks/useDomainOperations'
import type { ISelectable } from '../../types/selectable'
import { countByKind, entityKind, isInProject, type EntityKind } from './entity-kinds'

/** The entity's kind, or null for an image, which the image panel deletes. */
const kindOf = (entity: ISelectable): EntityKind | null => {
  const type = entity.getType()
  return type === 'viewpoint' ? null : type
}

/** The question to ask before a delete, or null when there is nothing to delete. */
export function describeDeletion(entities: ISelectable[]): string | null {
  const deletable = entities.filter(entity => kindOf(entity) !== null)
  const kinds = deletable.map(kindOf).filter(kind => kind !== null).map(entityKind)
  if (deletable.length === 0) return null
  if (deletable.length === 1) {
    const [entity] = deletable
    const warning = entity.getDeleteWarning()
    return `Delete ${kinds[0].noun} "${entity.getName()}"?${warning ? ` ${warning}` : ''}`
  }
  const notes = Array.from(new Set(kinds.map(kind => kind.deletionNote))).filter(note => note !== undefined)
  return `Delete ${countByKind(deletable)}${notes.length > 0 ? ` ${notes.join(', ')}` : ''}?`
}

export function deleteEntities(entities: ISelectable[], project: Project, operations: DomainOperations): void {
  for (const entity of entities) {
    const kind = kindOf(entity)
    // Deleting a point takes its lines with it, so what comes later may be gone already
    if (kind && isInProject(entity, project)) entityKind(kind).remove(entity, operations)
  }
}
