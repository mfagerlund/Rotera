// Rotera projects as docstore documents: one document per project, its images as blobs.
//
// A project lives at a path (folder prefix + project name, no extension). Its content is the
// serialized project, whose viewpoints carry image hashes; the bytes are blobs on the server.
// Folders are only the prefixes documents share, so an empty folder exists only in the UI.

import type { DocstoreWorkspace, OpenDocument } from '../../docstore/browser/workspace.ts'
import type { SaveResult } from '../../docstore/browser/sync.ts'
import type { DocEntry } from '../../docstore/core/types.ts'
import { MAX_CONTENT } from '../../docstore/core/types.ts'
import { dirOf, joinPath, nameOf } from '../../docstore/core/paths.ts'
import { Project } from '../../entities/project'
import { Serialization } from '../../entities/Serialization'
import type { ProjectDto } from '../../entities/project/ProjectDto'

export interface ProjectStats {
  viewpointCount: number
  worldPointCount: number
  rmsReprojectionError?: number
}

/** The serialized project and the image hashes it references. */
export function projectContent(project: Project): { content: string; blobs: string[] } {
  const content = Serialization.serialize(project)
  if (new TextEncoder().encode(content).length > MAX_CONTENT) {
    throw new Error(`Project "${project.name}" is too large to store (over ${MAX_CONTENT / 1024 / 1024} MB of geometry).`)
  }
  const blobs = new Set<string>()
  for (const vp of project.viewpoints) if (vp.imageHash) blobs.add(vp.imageHash)
  return { content, blobs: Array.from(blobs) }
}

/** Deserialize a document's text; the project is named after its path. */
export function projectFromContent(content: string, path: string): Project {
  const project = Serialization.deserialize(content)
  project.name = nameOf(path)
  return project
}

export function saveProject(doc: OpenDocument, project: Project): Promise<SaveResult> {
  const { content, blobs } = projectContent(project)
  return doc.save(content, { blobs })
}

/** Open a project document. Null when there is no such document. */
export async function openProject(ws: DocstoreWorkspace, path: string): Promise<{ doc: OpenDocument; project: Project } | null> {
  const doc = await ws.open(path)
  if (!doc) return null
  return { doc, project: projectFromContent(doc.loaded, path) }
}

/** A path in `folder` for `name` that no live document holds: "name", "name (2)", ... */
export function uniquePath(entries: DocEntry[], folder: string, name: string): string {
  const taken = new Set(entries.map(e => e.path))
  const base = name.trim() || 'Untitled'
  let path = joinPath(folder, base)
  for (let n = 2; taken.has(path); n++) path = joinPath(folder, `${base} (${n})`)
  return path
}

/** Store a project as a new document at a free path in `folder`. */
export async function createProject(ws: DocstoreWorkspace, folder: string, project: Project): Promise<{ doc: OpenDocument; result: SaveResult }> {
  const path = uniquePath(ws.entries.get(), folder, project.name)
  project.name = nameOf(path)
  const doc = ws.create(path)
  return { doc, result: await saveProject(doc, project) }
}

/** Every live document under `folder` (a prefix ending in "/"). */
export function entriesUnder(entries: DocEntry[], folder: string): DocEntry[] {
  return entries.filter(e => e.path.startsWith(folder))
}

/** Move every document under `from` to the same place under `to`. Both are folder prefixes. */
export async function moveFolder(ws: DocstoreWorkspace, from: string, to: string): Promise<string[]> {
  const failed: string[] = []
  for (const entry of entriesUnder(ws.entries.get(), from)) {
    const outcome = await ws.move(entry.path, to + entry.path.slice(from.length))
    if (!outcome.ok) failed.push(entry.path)
  }
  return failed
}

export async function removeFolder(ws: DocstoreWorkspace, folder: string): Promise<void> {
  for (const entry of entriesUnder(ws.entries.get(), folder)) await ws.remove(entry.path)
}

/** Move a project into `folder`, keeping its name (made unique there). */
export async function moveProject(ws: DocstoreWorkspace, path: string, folder: string): Promise<boolean> {
  if (dirOf(path) === folder) return true
  const outcome = await ws.move(path, uniquePath(ws.entries.get(), folder, nameOf(path)))
  return outcome.ok
}

/** By document and content: signed out, the hash is only a version number that every project shares. */
const statsCache = new Map<string, ProjectStats | null>()

/** Counts for a project card, from the locally cached content. Null when not cached. */
export async function projectStats(ws: DocstoreWorkspace, entry: DocEntry): Promise<ProjectStats | null> {
  const key = `${entry.id}:${entry.hash}`
  const known = statsCache.get(key)
  if (known !== undefined) return known
  const cached = await ws.sync.cache?.getContent(entry.path)
  if (!cached || cached.hash !== entry.hash) return null
  let stats: ProjectStats | null = null
  try {
    const dto = JSON.parse(cached.content) as ProjectDto
    stats = {
      viewpointCount: dto.viewpoints?.length ?? 0,
      worldPointCount: dto.worldPoints?.length ?? 0,
      rmsReprojectionError: dto.lastRmsReprojectionError,
    }
  } catch {
    stats = null
  }
  statsCache.set(key, stats)
  return stats
}
