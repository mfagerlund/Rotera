// What the user can select, and the set of what is selected now.

export type SelectableType =
  | 'point'
  | 'imagePoint'
  | 'line'
  | 'edge'
  | 'vanishingLine'
  | 'arucoMarker'
  | 'circle'
  | 'rectangle'
  | 'coplanarConstraint'
  | 'constraint'
  | 'viewpoint'

export interface ISelectable {
  // Core identification
  getType(): SelectableType
  getName(): string

  // Methods
  isLocked(): boolean

  // Selection state
  isSelected(): boolean
  setSelected(selected: boolean): void

  // Validation
  canDelete(): boolean  // Check if safe to delete (no dependents)
  getDeleteWarning(): string | null  // Warning message if deletion has consequences
}

/** An immutable set of selected entities, in the order they were selected. */
export class EntitySelection {
  private readonly selected: ReadonlySet<ISelectable>

  constructor(items: Iterable<ISelectable> = []) {
    this.selected = new Set(items)
  }

  get items(): ISelectable[] {
    return Array.from(this.selected)
  }

  has(item: ISelectable): boolean {
    return this.selected.has(item)
  }

  getByType<T extends ISelectable>(type: SelectableType): T[] {
    return this.items.filter(item => item.getType() === type) as T[]
  }
}
