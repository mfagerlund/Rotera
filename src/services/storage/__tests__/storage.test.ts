/**
 * The storage module against an in-memory docstore: a project survives a save and a load with its
 * images (same hashes, same bytes), a .rotera file survives an import and an export, and a save the
 * server refused can be settled either way.
 */
import { webcrypto } from 'crypto'
import { TextEncoder as NodeTextEncoder } from 'util'
import { DocstoreSync } from '../../../docstore/browser/sync.ts'
import { DocstoreWorkspace } from '../../../docstore/browser/workspace.ts'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint/Viewpoint'
import { WorldPoint } from '../../../entities/world-point/WorldPoint'
import { setImageStore, storeImage, imageBlob, blobToDataUrl } from '../images'
import { copyDeviceProjects } from '../device-projects'
import { createProject, openProject, projectFromContent, projectStats, saveProject } from '../project-storage'
import { exportRoteraText, importRoteraText } from '../rotera-file'
import { LocalClient } from '../local-client'

if (typeof globalThis.TextEncoder === 'undefined') {
  Object.assign(globalThis, { TextEncoder: NodeTextEncoder })
}
// setup.ts replaces crypto with a randomUUID stub, and jsdom's Blob cannot hand out its bytes.
Object.assign(globalThis.crypto, { subtle: webcrypto.subtle })
Blob.prototype.arrayBuffer = function (this: Blob) { return bytesOf(this).then(b => b.buffer) }
Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined })

function bytesOf(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** The signed-out device store, memory only: one docstore project with the server's version check. */
class TestServer extends LocalClient {
  constructor() { super({ persist: false }) }

  workspace(): DocstoreWorkspace {
    const client = this.asClient()
    const sync = new DocstoreSync({ client, autoFlush: false })
    return new DocstoreWorkspace({ client, sync, kind: 'rotera.project' })
  }
}

const PIXELS = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 3, 254, 255])

async function projectWithImage(): Promise<Project> {
  const project = Project.create('House')
  const hash = await storeImage(new Blob([PIXELS], { type: 'image/png' }))
  project.addViewpoint(Viewpoint.create('IMG_1', 'house.png', hash, 640, 480))
  project.addWorldPoint(WorldPoint.create('Corner', { lockedXyz: [0, 0, 0] }))
  return project
}

let server: TestServer

beforeEach(() => {
  server = new TestServer()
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

describe('project cards', () => {
  it('gives each signed-out project its own counts', async () => {
    const ws = server.workspace()
    await ws.start()
    const withPoint = await projectWithImage()
    await createProject(ws, '', withPoint)
    await createProject(ws, '', Project.create('Empty'))
    await ws.refresh()

    const cachedContent = { getContent: async (path: string) => {
      const row = server.rows.get(path)
      return row && { hash: row.entry.hash, content: row.content }
    } }
    Object.assign(ws.sync, { cache: cachedContent }) // no IndexedDB in jsdom

    const stats = new Map<string, number | undefined>()
    for (const entry of ws.entries.get()) {
      stats.set(entry.path, (await projectStats(ws, entry))?.worldPointCount)
    }
    expect(stats.get('House')).toBe(1)
    expect(stats.get('Empty')).toBe(0)
  })
})

describe('copying device projects to the account', () => {
  const deviceWithProject = async () => {
    const device = new TestServer()
    setImageStore(device.workspace())
    await createProject(device.workspace(), '', await projectWithImage())
    return device
  }

  it('deletes the device copy once the server has the project', async () => {
    const device = await deviceWithProject()

    expect(await copyDeviceProjects(device, server.workspace())).toBe(1)

    expect(server.rows.has('House')).toBe(true)
    expect(await device.manifest()).toHaveLength(0)
  })

  it('keeps the device copy when the write was only queued', async () => {
    const device = await deviceWithProject()
    const cloud = server.workspace()
    const create = cloud.create.bind(cloud)
    jest.spyOn(cloud, 'create').mockImplementation(path =>
      Object.assign(create(path), { save: () => Promise.resolve({ ok: 'queued' }) }))

    expect(await copyDeviceProjects(device, cloud)).toBe(0)

    expect(await device.manifest()).toHaveLength(1)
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

  it('refuses an old format before it uploads any image', async () => {
    const upload = jest.fn()
    setImageStore({ putBlob: upload, getBlob: jest.fn() })
    const text = JSON.stringify({ formatVersion: 1, viewpoints: [{ url: 'data:image/png;base64,AAAA' }] })
    await expect(importRoteraText(text)).rejects.toThrow('convert-project-format.ts')
    expect(upload).not.toHaveBeenCalled()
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
