// Autosave of the open project to its docstore document: debounced, one write at a time.

import { useCallback, useEffect, useRef, useState } from 'react'
import { reaction } from 'mobx'
import type { OpenDocument } from '../docstore/browser/workspace.ts'
import type { Project } from '../entities/project'
import { Serialization } from '../entities/Serialization'
import { saveProject } from '../services/storage/project-storage'
import { attachThumbnail } from '../services/storage/thumbnail'

const SAVE_DELAY_MS = 1500
const SAVE_RETRY_MS = 15000
const THUMBNAIL_INTERVAL_MS = 20000

/** Where the open project stands against the server. */
export type SaveState = 'saved' | 'unsaved' | 'saving' | 'queued' | 'conflict' | 'error'

export function useProjectDocument(doc: OpenDocument, project: Project | null) {
  const [state, setState] = useState<SaveState>('saved')
  const [error, setError] = useState<string | null>(null)
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inflight = useRef<Promise<void> | null>(null)
  const active = useRef(false)
  const lastThumbnail = useRef(0)

  const write = useCallback(async () => {
    if (!project || !dirty.current) return
    dirty.current = false
    setState('saving')
    try {
      const result = await saveProject(doc, project)
      if (result.ok === true) {
        setState(dirty.current ? 'unsaved' : 'saved')
        setError(null)
        if (!result.unchanged && Date.now() - lastThumbnail.current > THUMBNAIL_INTERVAL_MS) {
          lastThumbnail.current = Date.now()
          void attachThumbnail(doc, project)
        }
      } else {
        setState(result.ok === 'queued' ? 'queued' : 'conflict')
      }
    } catch (e) {
      dirty.current = true
      setError(e instanceof Error ? e.message : String(e))
      setState('error')
    }
  }, [doc, project])

  /** Save now if anything is unsaved, after any write already under way. */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    while (inflight.current) await inflight.current
    const run = write()
    inflight.current = run
    try {
      await run
    } finally {
      inflight.current = null
    }
    // Still dirty with no edit waiting: the save failed. Try again without needing another edit.
    if (active.current && dirty.current && !timer.current) {
      timer.current = setTimeout(() => void flush(), SAVE_RETRY_MS)
    }
  }, [write])

  useEffect(() => {
    if (!project) return
    lastThumbnail.current = 0
    active.current = true
    const dispose = reaction(
      () => Serialization.serialize(project),
      () => {
        dirty.current = true
        setState('unsaved')
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS)
      }
    )
    return () => {
      dispose()
      active.current = false
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
    }
  }, [project, flush])

  // Closing or leaving the tab inside the save delay must not lose the last edits.
  useEffect(() => {
    const flushHidden = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    const flushNow = () => void flush()
    document.addEventListener('visibilitychange', flushHidden)
    window.addEventListener('pagehide', flushNow)
    return () => {
      document.removeEventListener('visibilitychange', flushHidden)
      window.removeEventListener('pagehide', flushNow)
    }
  }, [flush])

  // A queued write the outbox later flushed, or a resolved conflict, settles the state.
  useEffect(() => doc.conflict.subscribe(conflict => {
    if (conflict) setState('conflict')
    else setState(current => (current === 'conflict' || current === 'queued') && !dirty.current ? 'saved' : current)
  }), [doc])

  /** Forget unsaved edits, as after the project was replaced by the server's version. */
  const markSaved = useCallback(() => {
    dirty.current = false
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setState('saved')
  }, [])

  return { state, error, flush, markSaved }
}
