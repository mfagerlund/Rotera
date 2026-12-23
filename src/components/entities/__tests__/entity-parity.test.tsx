/**
 * Every entity type has the same design: a row in the Entities menu, a button in the bottom bar, and a list where it is
 * selected, renamed and deleted. A new selectable class fails here until it has all of that.
 */
import React, { useState } from 'react'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { webcrypto } from 'crypto'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { createMarker } from '../../../calibration/apply-marker'
import { createRectangle } from '../../../calibration/rectangle'
import { CoplanarPointsConstraint } from '../../../entities/constraints/coplanar-points-constraint'
import { DistanceConstraint } from '../../../entities/constraints/distance-constraint'
import { Line } from '../../../entities/line'
import { Project } from '../../../entities/project'
import { VanishingLine } from '../../../entities/vanishing-line'
import { Viewpoint } from '../../../entities/viewpoint'
import { useDomainOperations } from '../../../hooks/useDomainOperations'
import { useForgetDeleted } from '../../../hooks/useForgetDeleted'
import { useSelection } from '../../../hooks/useSelection'
import { EntitySelection, type ISelectable } from '../../../types/selectable'
import { EntitiesMenu } from '../../main-layout/EntitiesMenu'
import { EntityStatusBar } from '../../main-layout/EntityStatusBar'
import { deleteEntities, describeDeletion } from '../deletion'
import { ENTITY_KIND_NAMES, entityKind, isInProject } from '../entity-kinds'
import { listRows, renderList } from './list-test-helpers'

// VanishingLine ids come from nanoid, which needs getRandomValues
Object.assign(globalThis.crypto, { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) })

/** A project with at least one entity of every kind */
function buildProject() {
  const project = Project.create('Everything')
  const ops = useDomainOperations(project, () => {})
  const [left, right] = ['left', 'right'].map(name => Viewpoint.create(name, `${name}.jpg`, '', 1000, 1000))
  project.addViewpoint(left)
  project.addViewpoint(right)
  const points = ['A', 'B', 'C', 'D'].map((name, i) => ops.createWorldPoint(name, [i, i * i, 0]))
  ops.addImagePointToWorldPoint(points[0], left, 10, 10)
  ops.addImagePointToWorldPoint(points[0], right, 20, 20)
  const line = Line.create('L', points[0], points[1])
  project.addLine(line)
  line.clicks.add(left, 30, 30)
  VanishingLine.create(left, 'x', { u: 0, v: 0 }, { u: 50, v: 5 })
  createMarker(project, 1, 5, 'floor')
  ops.createCircle(null)
  createRectangle(project, left, [{ u: 100, v: 100 }, { u: 300, v: 100 }, { u: 300, v: 200 }, { u: 100, v: 200 }],
    { width: 20, height: 10 }, 'floor')
  project.addConstraint(CoplanarPointsConstraint.create('Flat', points))
  project.addConstraint(DistanceConstraint.create('Apart', points[2], points[3], 2))
  return { project, ops, left, right, points }
}

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

describe('every entity type', () => {
  it('has an entry in the registry when its class is selectable', () => {
    const types = sourceFiles(join(process.cwd(), 'src/entities')).flatMap(path =>
      Array.from(readFileSync(path, 'utf8').matchAll(/getType\(\): SelectableType \{\s*return '(\w+)'/g), match => match[1]))
    // The image panel is the list of the images
    expect(Array.from(new Set(types)).filter(type => type !== 'viewpoint').sort()).toEqual([...ENTITY_KIND_NAMES].sort())
  })

  it('has every selectable class name its type where the test above finds it', () => {
    const selectable = sourceFiles(join(process.cwd(), 'src/entities'))
      .map(path => readFileSync(path, 'utf8'))
      .filter(source => /class \w+[^{]*\bimplements\b[^{]*\bISelectable\b/.test(source))
    expect(selectable.length).toBeGreaterThanOrEqual(9)
    selectable.forEach(source => expect(source).toMatch(/getType\(\): SelectableType( \{\s*return '\w+'|$)/m))
  })

  it('is in the menu and in the bottom bar, with its count', () => {
    const { project } = buildProject()
    const open = jest.fn()
    render(<EntitiesMenu project={project} onEntityPopupOpen={open} />)
    for (const kind of ENTITY_KIND_NAMES) {
      const { label, items } = entityKind(kind)
      fireEvent.click(screen.getByText('Entities'))
      const row = screen.getByText(label).closest('button')!
      expect(row.textContent).toMatch(new RegExp(`${items(project).length}$`))
      fireEvent.click(row)
      expect(open).toHaveBeenLastCalledWith(kind)
    }

    const openFromBar = jest.fn()
    const { container } = render(
      <EntityStatusBar project={project} selection={new EntitySelection([])} mousePosition={null} onEntityPopupOpen={openFromBar} />
    )
    container.querySelectorAll('button').forEach(button => fireEvent.click(button))
    expect(openFromBar.mock.calls.map(([kind]) => kind)).toEqual(ENTITY_KIND_NAMES)
  })
})

afterEach(() => { jest.useRealTimers() })

describe.each(ENTITY_KIND_NAMES)('%s list', kind => {
  it('selects, and shows what is selected and hovered', () => {
    const { project } = buildProject()
    const [item] = entityKind(kind).items(project)
    const { onSelect, onHover, unmount } = renderList(kind, project)
    expect(listRows()[0].className).not.toMatch(/selected|hovered/)
    fireEvent.click(listRows()[0], { ctrlKey: true })
    expect(onSelect).toHaveBeenCalledWith(item, true, false)
    fireEvent.mouseEnter(listRows()[0])
    expect(onHover).toHaveBeenCalledWith(item)
    unmount()

    renderList(kind, project, [item], item)
    expect(listRows()[0].className).toMatch(/selected hovered/)
    expect(listRows().filter(row => row.classList.contains('selected'))).toHaveLength(1)
  })

  it('leaves the selection and the hover when it is deleted', () => {
    const { project, ops } = buildProject()
    const [item] = entityKind(kind).items(project)
    const { result } = renderHook(() => {
      const selected = useSelection()
      const [hovered, setHovered] = useState<ISelectable | null>(item)
      useForgetDeleted(project, selected.selection, hovered, selected.keepSelected, setHovered)
      return { ...selected, hovered }
    })
    act(() => result.current.handleEntityClick(item, false, false))
    expect(result.current.selection.items).toEqual([item])
    act(() => deleteEntities([item], project, ops))
    expect(result.current.selection.items).toEqual([])
    expect(result.current.hovered).toBeNull()
  })

  it('renames in the list, unless the name follows from other entities', () => {
    const { project } = buildProject()
    const [item] = entityKind(kind).items(project)
    renderList(kind, project)
    const input = listRows()[0].querySelector('input.name-input')
    if (kind === 'imagePoint' || kind === 'vanishingLine') {
      expect(input).toBeNull()
      return
    }
    fireEvent.change(input!, { target: { value: 'Renamed' } })
    expect(item.getName()).toBe(kind === 'edge' ? 'Renamed @ left' : 'Renamed')
  })

  it('deletes after a confirmation, and not without', async () => {
    jest.useFakeTimers()
    const { project } = buildProject()
    const [item] = entityKind(kind).items(project)
    renderList(kind, project)
    // The dialog closes with an animation before it answers
    const press = async (button: Element) => {
      await act(async () => {
        fireEvent.click(button)
        await jest.advanceTimersByTimeAsync(400)
      })
    }

    await press(listRows()[0].querySelector('button[title="Delete"]')!)
    expect(document.querySelector('.confirm-popover')).not.toBeNull()
    await press(document.querySelector('.confirm-buttons button:not(.btn-confirm)')!)
    expect(isInProject(item, project)).toBe(true)

    await press(listRows()[0].querySelector('button[title="Delete"]')!)
    await press(document.querySelector('.btn-confirm')!)
    expect(isInProject(item, project)).toBe(false)
  })
})

describe('deleting entities', () => {
  it('takes one click out of the project, its image and its point', () => {
    const { project, ops, left, right, points: [point] } = buildProject()
    const [inLeft] = left.getImagePointsForWorldPoint(point)
    const before = project.imagePoints.size
    deleteEntities([inLeft], project, ops)
    expect(project.imagePoints.size).toBe(before - 1)
    expect(left.getImagePointsForWorldPoint(point)).toHaveLength(0)
    expect(right.getImagePointsForWorldPoint(point)).toHaveLength(1)
    expect(point.imagePoints.size).toBe(1)
  })

  it('empties a project of everything it lists', () => {
    const { project, ops, left, right } = buildProject()
    const all = ENTITY_KIND_NAMES.flatMap(kind => entityKind(kind).items(project))
    deleteEntities(all, project, ops)
    expect(ENTITY_KIND_NAMES.filter(kind => entityKind(kind).items(project).length > 0)).toEqual([])
    expect([left.imagePoints.size, right.imagePoints.size]).toEqual([0, 0])
  })

  it('asks one question for a mixed selection, and none for an image', () => {
    const { project, left, points } = buildProject()
    expect(describeDeletion([left])).toBeNull()
    expect(describeDeletion([points[0], points[1], ...project.circles]))
      .toBe('Delete 2 world points, 1 circle with the clicks in every image?')
  })
})
