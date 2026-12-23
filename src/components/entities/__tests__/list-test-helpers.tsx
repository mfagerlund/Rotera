import React from 'react'
import { render } from '@testing-library/react'
import type { Project } from '../../../entities/project'
import { useDomainOperations } from '../../../hooks/useDomainOperations'
import { EntitySelection, type ISelectable } from '../../../types/selectable'
import { EntityListWindow } from '../EntityListWindow'
import type { EntityKind, EntityListContext } from '../entity-kinds'

export function listContext(project: Project): EntityListContext {
  return {
    project,
    currentViewpoint: null,
    operations: useDomainOperations(project, () => {}),
    editWorldPoint: jest.fn(),
    editLine: jest.fn(),
    editEdge: jest.fn(),
    editCircle: jest.fn(),
    editCoplanarConstraint: jest.fn(),
    markEdge: jest.fn(),
    startPlacement: jest.fn(),
    addImagePoint: jest.fn()
  }
}

/** Shows the list of one kind of entity. */
export function renderList(kind: EntityKind, project: Project, selected: ISelectable[] = [], hovered: ISelectable | null = null) {
  const context = listContext(project)
  const onSelect = jest.fn()
  const onHover = jest.fn()
  const { unmount } = render(
    <EntityListWindow
      kind={kind}
      isOpen
      onClose={jest.fn()}
      context={context}
      selection={new EntitySelection(selected)}
      onSelect={onSelect}
      hoveredEntity={hovered}
      onHover={onHover}
    />
  )
  return { context, onSelect, onHover, unmount }
}

export const listRows = () => Array.from(document.querySelectorAll<HTMLTableRowElement>('.entity-table tbody tr'))
