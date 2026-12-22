// Docstore UI: the account control, save status and the conflict dialog.

import React, { useEffect, useState } from 'react'
import type { OpenDocument } from '../../docstore/browser/workspace.ts'
import type { WriteConflict } from '../../docstore/core/types.ts'
import type { ProjectDto } from '../../entities/project/ProjectDto'
import {
  countDeviceProjects, signedIn, signInWithGoogle, signOut, uploadDeviceProjects, useStore, workspace,
} from '../../services/storage/workspace'
import type { SaveState } from '../../hooks/useProjectDocument'
import { useConfirm } from '../ConfirmDialog'
import { saveStatusText, unsentWarning } from './status-text'
import '../../styles/storage.css'

/**
 * Signed out: an optional "Sign in with Google" (the app works without it; projects stay on this
 * device). Signed in: the account, sign-out, and an offer to copy this device's projects into it.
 */
export const AccountControl: React.FC = () => {
  const status = useStore(workspace.status)
  const [busy, setBusy] = useState(false)
  const [deviceCount, setDeviceCount] = useState(0)
  const { confirm, dialog } = useConfirm()

  useEffect(() => {
    if (signedIn) countDeviceProjects().then(setDeviceCount, () => setDeviceCount(0))
  }, [])

  // Straight from the click: the popup must open before anything is awaited, or the browser blocks it.
  const signIn = () => {
    setBusy(true)
    void signInWithGoogle().finally(() => setBusy(false))
  }

  const upload = async () => {
    setBusy(true)
    try {
      await uploadDeviceProjects()
      setDeviceCount(await countDeviceProjects())
      await workspace.refresh()
    } finally {
      setBusy(false)
    }
  }

  const leave = async () => {
    setBusy(true)
    try {
      const result = await signOut()
      if (result.ok) return
      const lose = await confirm(unsentWarning(result.writes.length, result.blobs.length), {
        showMessage: true, confirmLabel: 'Sign out and lose them', cancelLabel: 'Stay signed in',
      })
      if (lose) await signOut({ discard: true })
    } finally {
      setBusy(false)
    }
  }

  if (!signedIn) {
    return (
      <div className="storage-account">
        <span title="Projects are kept in this browser. Sign in to keep them in your account and reach them anywhere.">On this device</span>
        <button type="button" className="storage-account__google" disabled={busy} onClick={signIn}>
          {busy ? 'Signing in...' : 'Sign in with Google'}
        </button>
        <a href="privacy.html" target="_blank" rel="noreferrer">Privacy</a>
      </div>
    )
  }
  return (
    <div className="storage-account">
      {status.error && <span className="storage-account__error">{status.error.message}</span>}
      {deviceCount > 0 && (
        <button className="btn-secondary" disabled={busy} onClick={() => void upload()}>
          {busy ? 'Copying...' : `Copy ${deviceCount} projects from this device to my account`}
        </button>
      )}
      <span className="storage-account__email" title="Signed in">{status.user?.email}</span>
      <button className="btn-secondary" disabled={busy} onClick={() => void leave()}>Sign out</button>
      {dialog}
    </div>
  )
}

/** Where the open project's saves stand, from the editor's save state and the sync engine. */
export const SaveStatus: React.FC<{ state: SaveState; error: string | null }> = ({ state, error }) => {
  const status = useStore(workspace.status)
  const { text, tone } = saveStatusText(state, status)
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
