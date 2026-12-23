/** The list of all entities of one kind: select, rename, edit and delete. Every kind uses this window. */
import React, { useState } from 'react'
import { runInAction } from 'mobx'
import { observer } from 'mobx-react-lite'
import { faPencil, faTrash } from '@fortawesome/free-solid-svg-icons'
import type { EntitySelection, ISelectable } from '../../types/selectable'
import { getEntityKey } from '../../utils/entityKeys'
import { useConfirm } from '../ConfirmDialog'
import FloatingWindow from '../FloatingWindow'
import { deleteEntities, describeDeletion } from './deletion'
import { RowButton } from './entity-actions'
import { entityKind, type EntityKind, type EntityListContext } from './entity-kinds'

export interface EntitySelectionProps {
  selection: EntitySelection
  onSelect: (entity: ISelectable, ctrlKey: boolean, shiftKey: boolean) => void
  hoveredEntity: ISelectable | null
  onHover: (entity: ISelectable | null) => void
}

interface EntityListWindowProps extends EntitySelectionProps {
  kind: EntityKind
  isOpen: boolean
  onClose: () => void
  context: EntityListContext
}

interface EntityRowProps extends EntitySelectionProps {
  kind: EntityKind
  item: ISelectable
  context: EntityListContext
  onDelete: (item: ISelectable) => void
  report: (message: string) => void
}

const EntityRow: React.FC<EntityRowProps> = observer(({
  kind, item, context, selection, onSelect, hoveredEntity, onHover, onDelete, report
}) => {
  // A draggable row takes the caret from the name input in Firefox, so it can't be dragged from there
  const [isNaming, setIsNaming] = useState(false)
  const { color, rename, givenName, columns, edit, Actions, rowProps } = entityKind(kind)
  const { className = '', draggable, ...ownProps } = rowProps?.(item, context) ?? {}
  const classes = [className, selection.has(item) && 'selected', hoveredEntity === item && 'hovered']

  return (
    <tr
      {...ownProps}
      draggable={draggable && !isNaming}
      className={classes.filter(Boolean).join(' ')}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(item, e.ctrlKey || e.metaKey, e.shiftKey)
      }}
      onContextMenu={edit && ((e) => {
        e.preventDefault()
        onSelect(item, false, false)
        edit(item, context)
      })}
      onMouseEnter={() => onHover(item)}
      onMouseLeave={() => onHover(null)}
    >
      <td>
        {color && <span className="color-dot" style={{ backgroundColor: color(item) }} />}
        {rename ? (
          <input
            className="name-input"
            aria-label={`Name of ${item.getName()}`}
            value={givenName ? givenName(item) : item.getName()}
            onChange={(e) => runInAction(() => rename(item, e.target.value))}
            onClick={(e) => e.stopPropagation()}
            onMouseEnter={() => setIsNaming(true)}
            onMouseLeave={(e) => setIsNaming(document.activeElement === e.currentTarget)}
            onFocus={() => setIsNaming(true)}
            onBlur={() => setIsNaming(false)}
          />
        ) : item.getName()}
      </td>
      {columns.map(({ header, className: cellClass, render, describe }) => (
        <td key={header} className={cellClass} title={describe?.(item)}>{render(item, context.project)}</td>
      ))}
      <td className="actions-cell">
        {Actions && <Actions item={item} context={context} report={report} />}
        {edit && <RowButton icon={faPencil} title="Edit" onClick={() => edit(item, context)} />}
        <RowButton icon={faTrash} title="Delete" className="btn-danger-icon" onClick={() => onDelete(item)} />
      </td>
    </tr>
  )
})

export const EntityListWindow: React.FC<EntityListWindowProps> = observer(({ kind, isOpen, onClose, context, ...selectionProps }) => {
  const { confirm, dialog } = useConfirm()
  const [message, setMessage] = useState('')
  const { label, columns, emptyMessage, width, items: itemsOf, Header } = entityKind(kind)
  if (!isOpen) return null

  const { project, operations } = context
  const items = itemsOf(project)

  const confirmDelete = async (entities: ISelectable[]) => {
    const question = describeDeletion(entities)
    if (question && await confirm(question)) deleteEntities(entities, project, operations)
  }

  return (
    <>
      {dialog}
      <FloatingWindow
        title={`${label} (${items.length})`}
        isOpen={isOpen}
        onClose={onClose}
        width={width}
        maxHeight={400}
        storageKey={`${kind}-list`}
        showOkCancel={false}
        onDelete={items.length > 0 ? () => void confirmDelete(items) : undefined}
      >
        {Header && <Header currentViewpoint={context.currentViewpoint} />}
        <div className="lines-manager">
          {items.length === 0 ? (
            <div className="lines-manager__empty">{emptyMessage}</div>
          ) : (
            <table className="entity-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {columns.map(({ header, title }) => <th key={header} title={title}>{header}</th>)}
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => (
                  <EntityRow
                    key={getEntityKey(item)}
                    kind={kind}
                    item={item}
                    context={context}
                    onDelete={(entity) => void confirmDelete([entity])}
                    report={setMessage}
                    {...selectionProps}
                  />
                ))}
              </tbody>
            </table>
          )}
          {message && <div role="status">{message}</div>}
        </div>
      </FloatingWindow>
    </>
  )
})
