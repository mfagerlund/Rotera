/**
 * The one docstore workspace the app binds to: the project manifest, the open folder, pending
 * writes and conflicts. Signed in it is the user's projects on the server; signed out it is this
 * browser's own store, so nobody has to sign in to use Rotera. Only UI code imports this;
 * everything jest touches gets the store handed in, because `import.meta` does not exist there.
 */
import { useSyncExternalStore } from 'react'
import { DocstoreClient } from '../../docstore/core/client.ts'
import type { SignOutResult } from '../../docstore/browser/sync.ts'
import { DocstoreWorkspace } from '../../docstore/browser/workspace.ts'
import type { ReadableStore } from '../../docstore/browser/store.ts'
import { localStorageTokens } from '../../docstore/index.ts'
import { DOCSTORE_APP, DOCSTORE_URL, PROJECT_KIND } from './config'
import { copyDeviceProjects } from './device-projects'
import { setImageStore } from './images'
import { LocalClient } from './local-client'

const cloudClient = new DocstoreClient({
  url: import.meta.env.VITE_DOCSTORE_URL ?? DOCSTORE_URL,
  app: DOCSTORE_APP,
  kinds: [PROJECT_KIND],
  tokens: localStorageTokens('rotera.docstore.token'),
})
const cloud = new DocstoreWorkspace({ client: cloudClient, kind: PROJECT_KIND })
const local = new LocalClient({ persist: true })

/** True when a session is held; whether it is still valid shows once the workspace starts. */
export const signedIn = cloudClient.signedIn

export const workspace = signedIn
  ? cloud
  : new DocstoreWorkspace({ client: local.asClient(), kind: PROJECT_KIND })

setImageStore(workspace)

/**
 * Sign in with Google, then reload into the account's projects. Call it straight from the click
 * handler: the popup must open in the same tick or the browser blocks it.
 */
export function signInWithGoogle(): Promise<boolean> {
  return cloud.signInWithGoogle().then(ok => {
    if (ok) location.reload()
    return ok
  })
}

/**
 * Send what is still waiting, then sign out and reload. Signing out empties this browser's copy of
 * the account, so while anything is unsent it refuses and says what; `discard` loses it.
 */
export async function signOut(options: { discard?: boolean } = {}): Promise<SignOutResult> {
  const result = await cloud.signOut(options)
  if (result.ok) location.reload()
  return result
}

/** How many projects were made on this device while signed out. */
export async function countDeviceProjects(): Promise<number> {
  return (await local.manifest()).length
}

/** Copy this device's projects into the account; returns how many the server confirmed. */
export function uploadDeviceProjects(): Promise<number> {
  return copyDeviceProjects(local, cloud)
}

/** React binding for any docstore store. */
export function useStore<T>(store: ReadableStore<T>): T {
  return useSyncExternalStore(listener => store.subscribe(() => listener()), store.get, store.get)
}
