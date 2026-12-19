/**
 * The storage module against an in-memory docstore: a project survives a save and a load with its
 * images (same hashes, same bytes), a .rotera file survives an import and an export, and a save the
 * server refused can be settled either way.
 */
import { createHash } from 'crypto'
import { TextEncoder as NodeTextEncoder } from 'util'
import { DocstoreSync } from '../../../docstore/browser/sync.ts'
import { DocstoreWorkspace } from '../../../docstore/browser/workspace.ts'
import type { DocstoreClient } from '../../../docstore/core/client.ts'
import type { BlobInfo, DocEntry, MoveResult, WriteOptions, WriteResult } from '../../../docstore/core/types.ts'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint/Viewpoint'
import { WorldPoint } from '../../../entities/world-point/WorldPoint'
import { setImageStore, storeImage, imageBlob, blobToDataUrl } from '../images'
import { createProject, openProject, projectFromContent, saveProject } from '../project-storage'
import { exportRoteraText, importRoteraText } from '../rotera-file'

if (typeof globalThis.TextEncoder === 'undefined') {
  Object.assign(globalThis, { TextEncoder: NodeTextEncoder })
}
Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined })

function bytesOf(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

interface Row { entry: DocEntry; content: string }

/** One docstore project in memory, with the server's version check. */
class FakeServer {
  readonly rows = new Map<string, Row>()
  /** Blobs by SHA-256, as the server keeps them. */
  readonly blobs = new Map<string, Uint8Array<ArrayBuffer>>()

  client(): DocstoreClient {
    const rows = this.rows
    const blobs = this.blobs
    const entry = (path: string, version: number, size: number): DocEntry => ({
      id: path, path, name: path.slice(path.lastIndexOf('/') + 1), kind: 'rotera.project', version,
      hash: `h${version}`, size, thumb: '', deleted: false,
      updated: '2026-12-19 00:00:00.000Z', created: '2026-12-19 00:00:00.000Z',
    })
    const fake = {
      project: 'rotera',
      url: 'http://docstore.test',
      signedIn: true,
      refresh: async () => ({ id: 'u1' }),
      manifest: async () => Array.from(rows.values()).map(r => r.entry),
      stat: async (path: string) => rows.get(path)?.entry ?? null,
      read: async (path: string) => {
        const row = rows.get(path)
        return row ? { entry: row.entry, content: row.content } : null
      },
      async write(path: string, content: string, options: WriteOptions): Promise<WriteResult> {
        const row = rows.get(path)
        const current = row?.entry.version ?? 0
        if (options.base !== current) {
          return {
            ok: false, reason: 'stale', serverVersion: current, serverHash: row?.entry.hash ?? '',
            serverUpdated: row?.entry.updated ?? '', serverContent: row?.content ?? null,
            yourContent: content, yourBase: options.base,
          }
        }
        const unchanged = row?.content === content
        const version = unchanged ? current : current + 1
        rows.set(path, { entry: entry(path, version, content.length), content })
        return { ok: true, id: path, version, hash: `h${version}`, size: content.length, unchanged }
      },
      async putBlob(blob: Blob): Promise<BlobInfo> {
        const bytes = await bytesOf(blob)
        const hash = createHash('sha256').update(bytes).digest('hex')
        blobs.set(hash, bytes)
        return { hash, size: bytes.length, mimeType: 'image/png' }
      },
      hasBlob: async (hash: string): Promise<BlobInfo | null> => {
        const bytes = blobs.get(hash)
        return bytes ? { hash, size: bytes.length, mimeType: 'image/png' } : null
      },
      getBlob: async (hash: string): Promise<Blob> => {
        const bytes = blobs.get(hash)
        if (!bytes) throw new Error(`no blob ${hash}`)
        return new Blob([bytes], { type: 'image/png' })
      },
      move: async (): Promise<MoveResult> => { throw new Error('not used') },
      remove: async () => undefined,
      logout: () => undefined,
    }
    return fake as unknown as DocstoreClient
  }

  workspace(): DocstoreWorkspace {
    const client = this.client()
    const sync = new DocstoreSync({ client, autoFlush: false })
    return new DocstoreWorkspace({ client, sync, kind: 'rotera.project' })
  }
}

const PIXELS = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 254, 255])

async function projectWithImage(): Promise<Project> {
  const project = Project.create('House')
  const hash = await storeImage(new Blob([PIXELS], { type: 'image/png' }))
  project.addViewpoint(Viewpoint.create('IMG_1', 'house.png', hash, 640, 480))
  project.addWorldPoint(WorldPoint.create('Corner', { lockedXyz: [0, 0, 0] }))
  return project
}

let server: FakeServer

beforeEach(() => {
  server = new FakeServer()
  setImageStore(server.workspace())
})

describe('project storage', () => {
  it('saves and loads a project with its image: same hash, same bytes', async () => {
    const ws = server.workspace()
    const project = await projectWithImage()
    const hash = Array.from(project.viewpoints)[0].imageHash

    const { result } = await createProject(ws, 'jobs/', project)
    expect(result.ok).toBe(true)
    const row = server.rows.get('jobs/House')
    expect(server.blobs.has(hash)).toBe(true)
    expect(row?.content).not.toContain('data:')

    const loaded = await openProject(server.workspace(), 'jobs/House')
    const vp = Array.from(loaded!.project.viewpoints)[0]
    expect(vp.imageHash).toBe(hash)
    expect(await bytesOf(await imageBlob(vp.imageHash))).toEqual(PIXELS)
    expect(Array.from(loaded!.project.worldPoints)[0].name).toBe('Corner')
  })

  it('gives a second project of the same name a free path', async () => {
    const ws = server.workspace()
    await ws.start()
    await createProject(ws, '', await projectWithImage())
    await ws.refresh()
    const second = await projectWithImage()
    await createProject(ws, '', second)
    expect(second.name).toBe('House (2)')
    expect(server.rows.has('House (2)')).toBe(true)
  })
})

describe('.rotera files', () => {
  it('round-trips through export and import with the image embedded', async () => {
    const project = await projectWithImage()
    const hash = Array.from(project.viewpoints)[0].imageHash
    const text = await exportRoteraText(project)
    const file = JSON.parse(text) as { viewpoints: { url?: string; imageHash?: string }[] }
    expect(file.viewpoints[0].imageHash).toBeUndefined()
    expect(file.viewpoints[0].url).toBe(await blobToDataUrl(new Blob([PIXELS], { type: 'image/png' })))

    server.blobs.clear()
    const imported = await importRoteraText(text)
    const vp = Array.from(imported.viewpoints)[0]
    expect(vp.imageHash).toBe(hash)
    expect(await bytesOf(await imageBlob(vp.imageHash))).toEqual(PIXELS)
    expect(await exportRoteraText(imported)).toBe(text)
  })

  it('exports without images when asked, and imports that as an empty hash', async () => {
    const text = await exportRoteraText(await projectWithImage(), false)
    const imported = await importRoteraText(text)
    expect(Array.from(imported.viewpoints)[0].imageHash).toBe('')
  })
})

describe('conflicts', () => {
  async function twoEditors() {
    await createProject(server.workspace(), '', await projectWithImage())
    const a = (await openProject(server.workspace(), 'House'))!
    const bWorkspace = server.workspace()
    const b = (await openProject(bWorkspace, 'House'))!
    a.project.addWorldPoint(WorldPoint.create('FromA', { lockedXyz: [1, 0, 0] }))
    expect((await saveProject(a.doc, a.project)).ok).toBe(true)
    b.project.addWorldPoint(WorldPoint.create('FromB', { lockedXyz: [0, 1, 0] }))
    const refused = await saveProject(b.doc, b.project)
    return { server, bWorkspace, b, refused }
  }

  const names = (project: Project) => Array.from(project.worldPoints).map(p => p.name).sort()

  it('refuses a stale save and hands back both versions', async () => {
    const { b, bWorkspace, refused } = await twoEditors()
    expect(refused.ok).toBe(false)
    expect(b.doc.conflict.get()).not.toBeNull()
    expect(bWorkspace.conflicts.get()).toHaveLength(1)
    if (refused.ok !== false) throw new Error('expected a conflict')
    expect(refused.serverContent).toContain('FromA')
    expect(refused.yourContent).toContain('FromB')
  })

  it('keeping theirs gives the server version and clears the conflict', async () => {
    const { b, bWorkspace, server } = await twoEditors()
    const theirs = await b.doc.keepTheirs()
    expect(names(projectFromContent(theirs, 'House'))).toEqual(['Corner', 'FromA'])
    expect(bWorkspace.conflicts.get()).toHaveLength(0)
    expect(server.rows.get('House')!.content).toContain('FromA')
    // The handle now edits on top of the server's version.
    expect((await b.doc.save(theirs)).ok).toBe(true)
  })

  it('keeping mine writes over the server version', async () => {
    const { b, bWorkspace, server } = await twoEditors()
    const kept = await b.doc.keepMine()
    expect(kept.ok).toBe(true)
    expect(bWorkspace.conflicts.get()).toHaveLength(0)
    const row = server.rows.get('House')!
    expect(row.entry.version).toBe(3)
    expect(row.content).toContain('FromB')
    expect(row.content).not.toContain('FromA')
  })
})
