import { act, renderHook } from '@testing-library/react'
import { TextEncoder as NodeTextEncoder } from 'util'
import type { OpenDocument } from '../../docstore/browser/workspace.ts'
import { Project } from '../../entities/project/Project'
import { WorldPoint } from '../../entities/world-point/WorldPoint'
import { useProjectDocument } from '../useProjectDocument'

jest.mock('../../services/storage/thumbnail', () => ({ attachThumbnail: jest.fn() }))

if (typeof globalThis.TextEncoder === 'undefined') {
  Object.assign(globalThis, { TextEncoder: NodeTextEncoder })
}

function openWith(save: jest.Mock) {
  const doc = { save, conflict: { subscribe: () => () => undefined } } as unknown as OpenDocument
  const project = Project.create('House')
  const hook = renderHook(() => useProjectDocument(doc, project))
  const edit = () => act(() => { project.addWorldPoint(WorldPoint.create('P', { lockedXyz: [0, 0, 0] })) })
  return { hook, edit }
}

beforeEach(() => { jest.useFakeTimers() })
afterEach(() => { jest.useRealTimers() })

describe('useProjectDocument', () => {
  it('writes a pending edit at once when the page is hidden for good', async () => {
    const save = jest.fn().mockResolvedValue({ ok: true })
    const { edit } = openWith(save)
    edit()
    expect(save).not.toHaveBeenCalled()

    await act(async () => { window.dispatchEvent(new Event('pagehide')) })

    expect(save).toHaveBeenCalledTimes(1)
  })

  it('writes a pending edit when the tab goes to the background', async () => {
    const save = jest.fn().mockResolvedValue({ ok: true })
    const { edit } = openWith(save)
    edit()
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    visibility.mockRestore()

    expect(save).toHaveBeenCalledTimes(1)
  })

  it('retries a failed save without another edit', async () => {
    const save = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ ok: true })
    const { hook, edit } = openWith(save)
    edit()

    await act(async () => { await jest.advanceTimersByTimeAsync(2000) })
    expect(hook.result.current.state).toBe('error')

    await act(async () => { await jest.advanceTimersByTimeAsync(60000) })
    expect(save).toHaveBeenCalledTimes(2)
    expect(hook.result.current.state).toBe('saved')
  })

  it('stops retrying once the project is closed', async () => {
    const save = jest.fn().mockRejectedValue(new Error('boom'))
    const { hook, edit } = openWith(save)
    edit()
    await act(async () => { await jest.advanceTimersByTimeAsync(2000) })

    hook.unmount()
    await act(async () => { await jest.advanceTimersByTimeAsync(60000) })

    expect(save).toHaveBeenCalledTimes(1)
  })
})
