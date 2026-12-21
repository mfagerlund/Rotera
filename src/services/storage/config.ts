/** Where Rotera's projects live. `VITE_DOCSTORE_URL` (read in workspace.ts) overrides the server for a local one. */
export const DOCSTORE_URL = 'https://docs.yoshimi.se'

/** Each user's own docstore project is the one they own with this app; the first sign-in creates it. */
export const DOCSTORE_APP = 'rotera'

/** Stamped on every document Rotera writes. */
export const PROJECT_KIND = 'rotera.project'
