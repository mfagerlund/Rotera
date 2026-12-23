// Unified entity selection system with ISelectable interface

import { useState, useEffect, useCallback, useRef } from 'react'
import { EntitySelection, ISelectable, SelectableType } from '../types/selectable'

export const useSelection = () => {
  const [selection, setSelection] = useState(() => new EntitySelection())

  // The entities carry the flag too, for code that only holds the entity
  const flagged = useRef(selection)
  useEffect(() => {
    flagged.current.items.filter(item => !selection.has(item)).forEach(item => item.setSelected(false))
    selection.items.forEach(item => item.setSelected(true))
    flagged.current = selection
  }, [selection])

  /** A plain click selects only the entity; with Ctrl or Shift it adds or removes the entity. */
  const handleEntityClick = useCallback((entity: ISelectable, ctrlKey: boolean = false, shiftKey: boolean = false) => {
    setSelection(prev => {
      if (!ctrlKey && !shiftKey) return new EntitySelection([entity])
      return new EntitySelection(prev.has(entity)
        ? prev.items.filter(item => item !== entity)
        : [...prev.items, entity])
    })
  }, [])

  const clearSelection = useCallback(() => setSelection(new EntitySelection()), [])

  // Add to selection without toggle (for loop tool)
  const addToSelection = useCallback((entity: ISelectable) => {
    setSelection(prev => prev.has(entity) ? prev : new EntitySelection([...prev.items, entity]))
  }, [])

  const selectAllByType = useCallback((entities: ISelectable[], entityType: SelectableType) => {
    setSelection(new EntitySelection(entities.filter(e => e.getType() === entityType)))
  }, [])

  /** Drops the entities that are gone, for example after a delete. */
  const keepSelected = useCallback((exists: (entity: ISelectable) => boolean) => {
    setSelection(prev => prev.items.every(exists) ? prev : new EntitySelection(prev.items.filter(exists)))
  }, [])

  return {
    selection,
    handleEntityClick,
    addToSelection,
    selectAllByType,
    clearSelection,
    keepSelected,
    getSelectedByType: <T extends ISelectable>(type: SelectableType): T[] => selection.getByType<T>(type),
  }
}

/** Escape and Ctrl+D clear the selection. */
export const useSelectionKeyboard = (onClearSelection: () => void) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Don't trigger shortcuts if user is typing in an input
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'd') {
        event.preventDefault()
        onClearSelection()
      } else if (event.key === 'Escape') {
        onClearSelection()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClearSelection])
}
