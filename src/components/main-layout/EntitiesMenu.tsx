import React from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown, faListUl } from '@fortawesome/free-solid-svg-icons'
import type { Project } from '../../entities/project'
import type { EntityPopupKey } from '../../hooks/useMainLayoutState'
import { useToolbarMenu } from '../../hooks/useToolbarMenu'
import { ENTITY_KIND_NAMES, entityKind } from '../entities/entity-kinds'

interface EntitiesMenuProps {
  project: Project
  onEntityPopupOpen: (popup: EntityPopupKey) => void
}

export const EntitiesMenu: React.FC<EntitiesMenuProps> = observer(({ project, onEntityPopupOpen }) => {
  const { isOpen, setIsOpen, menuRef } = useToolbarMenu()

  const toggle = () => {
    // The fully constrained count reads inferred coordinates, which edits to lines do not refresh
    if (!isOpen) project.propagateInferences()
    setIsOpen(!isOpen)
  }

  return (
    <div className="file-menu-container" ref={menuRef}>
      <button
        className="btn-file-menu"
        onClick={toggle}
        aria-expanded={isOpen}
        title="Lists of everything in this project"
      >
        <FontAwesomeIcon icon={faListUl} />
        <span>Entities</span>
        <FontAwesomeIcon icon={faChevronDown} className="chevron" />
      </button>
      {isOpen && (
        <div className="file-menu-dropdown entities-menu-dropdown">
          {ENTITY_KIND_NAMES.map(kind => {
            const definition = entityKind(kind)
            const items = definition.items(project)
            const detail = definition.detail?.(items, project)
            return (
              <button
                key={kind}
                className="file-menu-item"
                onClick={() => {
                  setIsOpen(false)
                  onEntityPopupOpen(kind)
                }}
              >
                <FontAwesomeIcon icon={definition.icon} />
                <span>{definition.label}</span>
                {detail && <span className="entities-menu-detail">{detail}</span>}
                <span className="entities-menu-count">{items.length}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
})
