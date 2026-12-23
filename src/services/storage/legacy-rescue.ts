// TODO: delete after 2027-03-01
//
// One-time rescue of projects saved by the old IndexedDB storage ("Rotera-db") in this browser.
// Each project is rebuilt as .rotera text, converted to the current format and goes through the normal import path. Nothing else
// depends on this module: delete it and its button in ProjectBrowser.tsx.
import type { DocstoreWorkspace } from '../../docstore/browser/workspace.ts'
import { createProject } from './project-storage'
import { blobToDataUrl } from './images'
import { importRoteraText } from './rotera-file'
import { convertToFormat2 } from '../../../scripts/format-2'
import { convertToFormat3 } from '../../../scripts/format-3'
import { convertToFormat4 } from '../../../scripts/format-4'
import { convertToFormat5 } from '../../../scripts/format-5'
import { convertToFormat6 } from '../../../scripts/format-6'

const DB_NAME = 'Rotera-db'

interface LegacyProject { id: string; name: string; folderId: string | null; data: string }
interface LegacyImage { projectId: string; blob: Blob; metadata: { originalFilename: string } }
interface LegacyFolder { id: string; name: string; parentId: string | null }
interface LegacyViewpoint { filename: string; url?: string }

async function legacyDatabaseExists(): Promise<boolean> {
  if (!indexedDB.databases) return false
  return (await indexedDB.databases()).some(db => db.name === DB_NAME)
}

function openLegacy(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

function readAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  if (!db.objectStoreNames.contains(store)) return Promise.resolve([])
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).getAll()
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result as T[])
  })
}

/** How many projects the old browser storage holds (0 when there is none). */
export async function countLegacyProjects(): Promise<number> {
  if (!await legacyDatabaseExists()) return 0
  const db = await openLegacy()
  try {
    return (await readAll<LegacyProject>(db, 'projects')).length
  } finally {
    db.close()
  }
}

/** Import every old project into the workspace at its old folder path; returns how many came across. */
export async function importLegacyProjects(ws: DocstoreWorkspace): Promise<number> {
  const db = await openLegacy()
  try {
    const [projects, images, folders] = await Promise.all([
      readAll<LegacyProject>(db, 'projects'),
      readAll<LegacyImage>(db, 'images'),
      readAll<LegacyFolder>(db, 'folders'),
    ])
    const folderById = new Map(folders.map(f => [f.id, f]))
    const folderPath = (id: string | null): string => {
      const names: string[] = []
      for (let f = id ? folderById.get(id) : undefined; f; f = f.parentId ? folderById.get(f.parentId) : undefined) names.unshift(f.name)
      return names.map(n => n + '/').join('')
    }
    let imported = 0
    for (const stored of projects) {
      try {
        const dto = JSON.parse(stored.data) as { name?: string; viewpoints?: LegacyViewpoint[] }
        dto.name = stored.name
        for (const image of images.filter(i => i.projectId === stored.id)) {
          const viewpoint = dto.viewpoints?.find(v => v.filename === image.metadata.originalFilename)
          if (viewpoint) viewpoint.url = await blobToDataUrl(image.blob)
        }
        const converted = convertToFormat6(convertToFormat5(convertToFormat4(convertToFormat3(convertToFormat2(dto).project).project)))
        const { result } = await createProject(ws, folderPath(stored.folderId), await importRoteraText(JSON.stringify(converted)))
        if (result.ok) imported++
      } catch (error) {
        console.error(`Failed to rescue project "${stored.name}":`, error)
      }
    }
    return imported
  } finally {
    db.close()
  }
}
