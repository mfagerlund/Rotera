/**
 * The one docstore workspace the app binds to: sign-in, the project manifest,
 * the open folder, pending writes and conflicts. Only UI code imports this;
 * everything jest touches gets the store handed in, because `import.meta`
 * does not exist there.
 */
import { useSyncExternalStore } from 'react'
import { DocstoreClient } from '../../docstore/core/client.ts'
import { DocstoreWorkspace } from '../../docstore/browser/workspace.ts'
import type { ReadableStore } from '../../docstore/browser/store.ts'
import { localStorageTokens } from '../../docstore/index.ts'
import { DOCSTORE_PROJECT, DOCSTORE_URL, PROJECT_KIND } from './config'
import { setImageStore } from './images'

const client = new DocstoreClient({
  url: import.meta.env.VITE_DOCSTORE_URL ?? DOCSTORE_URL,
  project: DOCSTORE_PROJECT,
  tokens: localStorageTokens('rotera.docstore.token'),
})

export const workspace = new DocstoreWorkspace({ client, kind: PROJECT_KIND })

setImageStore(workspace)

/** React binding for any docstore store. */
export function useStore<T>(store: ReadableStore<T>): T {
  return useSyncExternalStore(listener => store.subscribe(() => listener()), store.get, store.get)
}
