/// <reference types="vite/client" />

// Allow importing markdown files as raw strings
declare module '*.md?raw' {
  const content: string
  export default content
}

interface ImportMetaEnv {
  /** Docstore server override, e.g. a local PocketBase for tests. */
  readonly VITE_DOCSTORE_URL?: string
}
