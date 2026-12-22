import React, { useState } from 'react'
import { observer } from 'mobx-react-lite'
import type { Project } from '../entities/project'

interface MeasureInputProps {
  project: Project
  value: number | null
  label: string
  title: string
  placeholder?: string
  /** Called with null when the field is emptied, which only an optional measure allows. */
  onCommit: (value: number | null) => void
  optional?: boolean
}

/** A length in the project's unit; takes effect on Enter or when the field is left, so that half-typed lengths are never used. */
export const MeasureInput: React.FC<MeasureInputProps> = observer(({
  project, value, label, title, placeholder, onCommit, optional = false
}) => {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (input: HTMLInputElement) => {
    setDraft(null)
    // A number field reports text that is not a number as empty, which is not the same as cleared
    if (draft === null || input.validity.badInput) return
    const next = draft.trim() === '' ? null : Number(draft)
    const isValid = next === null ? optional : Number.isFinite(next) && next > 0
    if (!isValid || next === value) return
    onCommit(next)
    project.propagateInferences()
  }

  return (
    <>
      <input
        className="measure-input"
        type="number"
        min="0"
        step="any"
        aria-label={label}
        title={title}
        placeholder={placeholder}
        value={draft ?? value ?? ''}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.currentTarget)}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget) }}
      />
      {' '}{project.worldUnit}
    </>
  )
})
