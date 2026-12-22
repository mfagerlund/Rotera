// The words for where saves stand. No workspace import, so jest can load it.

import type { WorkspaceStatus } from '../../docstore/browser/workspace.ts'
import type { SaveState } from '../../hooks/useProjectDocument'

export interface StatusText { text: string; tone: 'ok' | 'warn' | 'bad' }

/**
 * "Saving... / Saved / Offline, N pending". A save that was queued counts as saved once nothing is
 * pending: the outbox sent it, and the editor is not told.
 */
export function saveStatusText(state: SaveState, status: Pick<WorkspaceStatus, 'state' | 'pending'>): StatusText {
  if (state === 'conflict') return { text: 'Conflict', tone: 'bad' }
  if (state === 'error') return { text: 'Save failed', tone: 'bad' }
  if (status.state === 'offline' || (state === 'queued' && status.pending > 0)) {
    return { text: `Offline, ${status.pending} pending`, tone: 'warn' }
  }
  if (state === 'saving' || state === 'unsaved' || status.state === 'syncing') return { text: 'Saving...', tone: 'ok' }
  return { text: 'Saved', tone: 'ok' }
}

/** What signing out now would lose. */
export function unsentWarning(writes: number, blobs: number): string {
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
  const parts = [
    ...(writes ? [count(writes, 'unsent change')] : []),
    ...(blobs ? [count(blobs, 'unsent image')] : []),
  ]
  return `${parts.join(' and ')} could not be sent to your account. Sign out anyway and lose them?`
}
