import type { LineDirection } from '../../entities/line'

export const DIRECTION_OPTIONS: ReadonlyArray<{ value: LineDirection; label: string; tooltip: string }> = [
  { value: 'free', label: 'Free', tooltip: 'No constraint' },
  { value: 'x', label: 'X', tooltip: 'Parallel to X axis' },
  { value: 'y', label: 'Y', tooltip: 'Parallel to Y axis (vertical)' },
  { value: 'z', label: 'Z', tooltip: 'Parallel to Z axis' },
  { value: 'xy', label: 'XY', tooltip: 'In XY plane' },
  { value: 'xz', label: 'XZ', tooltip: 'In XZ plane (horizontal)' },
  { value: 'yz', label: 'YZ', tooltip: 'In YZ plane' }
]
