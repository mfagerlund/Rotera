// Docstore UI: sign-in screen, account control, save status and the conflict dialog.

import React, { useState } from 'react'
import type { OpenDocument } from '../../docstore/browser/workspace.ts'
import type { WriteConflict } from '../../docstore/core/types.ts'
import type { ProjectDto } from '../../entities/project/ProjectDto'
import { useStore, workspace } from '../../services/storage/workspace'
import type { SaveState } from '../../hooks/useProjectDocument'
import '../../styles/storage.css'

export const SignInScreen: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setFailed(null)
    try {
      if (!(await workspace.signIn(email.trim(), password))) setFailed('Wrong email or password.')
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="storage-signin">
      <form className="storage-signin__card" onSubmit={submit}>
        <h1>Rotera</h1>
        <p>Sign in to open your projects.</p>
        <input className="modal-input" type="email" autoComplete="username" placeholder="Email"
          value={email} onChange={e => setEmail(e.target.value)} autoFocus />
        <input className="modal-input" type="password" autoComplete="current-password" placeholder="Password"
          value={password} onChange={e => setPassword(e.target.value)} />
        {failed && <div className="storage-signin__error">{failed}</div>}
        <button type="submit" className="btn-primary" disabled={busy || !email.trim() || !password}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  )
}

export const AccountControl: React.FC = () => {
  const status = useStore(workspace.status)
  if (!status.user) return null
  return (
    <div className="storage-account">
      <span className="storage-account__email" title="Signed in">{status.user.email}</span>
      <button className="btn-secondary" onClick={() => void workspace.signOut()}>Sign out</button>
    </div>
  )
}

/** "saving... / saved / offline, N pending", from the editor's save state and the sync engine. */
export const SaveStatus: React.FC<{ state: SaveState; error: string | null }> = ({ state, error }) => {
  const status = useStore(workspace.status)
  let text: string
  let tone = 'ok'
  if (state === 'conflict') { text = 'Conflict'; tone = 'bad' }
  else if (state === 'error') { text = 'Save failed'; tone = 'bad' }
  else if (status.state === 'offline' || state === 'queued') { text = `Offline, ${status.pending} pending`; tone = 'warn' }
  else if (state === 'saving' || state === 'unsaved' || status.state === 'syncing') text = 'Saving...'
  else text = 'Saved'
  return (
    <span className={`storage-save-status storage-save-status--${tone}`} title={error ?? undefined} data-testid="save-status">
      {text}
    </span>
  )
}

interface Side { label: string; text: string | null }

function describe(text: string | null): string {
  if (text === null) return 'deleted'
  try {
    const dto = JSON.parse(text) as ProjectDto
    return `${dto.viewpoints?.length ?? 0} images, ${dto.worldPoints?.length ?? 0} points, ` +
      `${dto.lines?.length ?? 0} lines, ${dto.constraints?.length ?? 0} constraints`
  } catch {
    return 'unreadable'
  }
}

/**
 * A save the server refused. Nothing is merged: one side wins and the other stays in the
 * document's history. `handle` is the editor's open document, when the conflict is about it.
 */
export const ConflictDialog: React.FC<{
  handle: OpenDocument | null
  /** The server's version won for the open project: load it into the editor. */
  onTakeTheirs: (text: string) => void
}> = ({ handle, onTakeTheirs }) => {
  const conflicts = useStore(workspace.conflicts)
  const [busy, setBusy] = useState(false)
  const conflict: (WriteConflict & { path: string }) | undefined = conflicts[0]
  if (!conflict) return null
  const own = handle?.path === conflict.path ? handle : null

  const resolve = async (side: 'mine' | 'theirs') => {
    setBusy(true)
    try {
      if (own && side === 'mine') await own.keepMine()
      else if (own) onTakeTheirs(await own.keepTheirs())
      else {
        await workspace.sync.resolve(conflict.path, side, conflict)
        workspace.clearConflict(conflict.path)
        await workspace.refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  const sides: Side[] = [
    { label: `Server, version ${conflict.serverVersion}`, text: conflict.serverContent },
    { label: 'Yours', text: conflict.yourContent },
  ]
  return (
    <div className="modal-overlay">
      <div className="modal-content storage-conflict" role="dialog" aria-label="Save refused">
        <h2>{conflict.reason === 'deleted' ? `${conflict.path} was deleted` : `${conflict.path} changed on the server`}</h2>
        <p>
          {conflict.reason === 'deleted'
            ? 'It was deleted after you opened it. Keeping yours puts it back.'
            : `Someone saved version ${conflict.serverVersion} at ${new Date(conflict.serverUpdated).toLocaleString()}, after you opened version ${conflict.yourBase}.`}
          {' '}Nothing is merged: whichever you keep, the other stays in the history.
        </p>
        <ul className="storage-conflict__sides">
          {sides.map(side => <li key={side.label}><strong>{side.label}:</strong> {describe(side.text)}</li>)}
        </ul>
        <div className="modal-actions">
          <button className="btn-secondary" disabled={busy} onClick={() => void resolve('theirs')}>
            {own ? "Take the server's, dropping my edit" : "Keep the server's"}
          </button>
          <button className="btn-primary" disabled={busy} onClick={() => void resolve('mine')}>Keep mine</button>
        </div>
      </div>
    </div>
  )
}
