// Per-tab session: which project is open and which folder the browser shows, kept across reloads.

const SESSION_KEY = 'Rotera-session'

interface SessionState {
  /** Path of the project open in the editor, or null in the browser. */
  projectPath: string | null
  /** Folder the browser shows ("" for the root, otherwise ending in "/"). */
  folder: string
  lastOpenedPath: string | null
}

const EMPTY: SessionState = { projectPath: null, folder: '', lastOpenedPath: null }

function load(): SessionState {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Partial<SessionState> | null
    return { ...EMPTY, ...(parsed ?? {}) }
  } catch {
    return EMPTY
  }
}

function patch(change: Partial<SessionState>): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...load(), ...change }))
}

export const SessionStore = {
  getProjectPath: (): string | null => load().projectPath,
  setProjectPath(path: string | null): void {
    patch(path ? { projectPath: path, lastOpenedPath: path } : { projectPath: null })
  },
  getFolder: (): string => load().folder,
  setFolder: (folder: string): void => patch({ folder }),
  getLastOpenedPath: (): string | null => load().lastOpenedPath,
}
