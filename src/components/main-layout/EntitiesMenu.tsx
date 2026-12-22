import React from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown, faListUl } from '@fortawesome/free-solid-svg-icons'
import type { Project } from '../../entities/project'
import type { EntityPopupKey } from '../../hooks/useMainLayoutState'
import { useToolbarMenu } from '../../hooks/useToolbarMenu'
import { getEntitySummaries } from './entity-summaries'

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
        title="World points, image points, lines and constraints in this project"
      >
        <FontAwesomeIcon icon={faListUl} />
        <span>Entities</span>
        <FontAwesomeIcon icon={faChevronDown} className="chevron" />
      </button>
      {isOpen && (
        <div className="file-menu-dropdown entities-menu-dropdown">
          {getEntitySummaries(project).map(({ popup, label, icon, count, detail, disabled }) => (
            <button
              key={popup}
              className="file-menu-item"
              disabled={disabled}
              onClick={() => {
                setIsOpen(false)
                onEntityPopupOpen(popup)
              }}
            >
              <FontAwesomeIcon icon={icon} />
              <span>{label}</span>
              {detail && <span className="entities-menu-detail">{detail}</span>}
              <span className="entities-menu-count">{count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
})
