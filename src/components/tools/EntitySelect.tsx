import React from 'react'

interface EntitySelectProps<T extends object> {
  label: string
  title: string
  noneLabel: string
  options: Array<{ value: T; name: string }>
  value: T | null
  onChange: (value: T | null) => void
}

/** A dropdown of objects, the first choice being none of them. */
export function EntitySelect<T extends object>({ label, title, noneLabel, options, value, onChange }: EntitySelectProps<T>) {
  return (
    <label title={title}>
      <span>{label}</span>
      <select
        aria-label={label}
        value={options.findIndex(option => option.value === value)}
        onChange={(e) => onChange(options[Number(e.target.value)]?.value ?? null)}
      >
        <option value={-1}>{noneLabel}</option>
        {options.map((option, index) => <option key={index} value={index}>{option.name}</option>)}
      </select>
    </label>
  )
}
