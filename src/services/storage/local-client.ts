/**
 * A docstore "server" inside the browser, for working signed out.
 *
 * It answers the part of `DocstoreClient` that the sync engine and the workspace call, so the
 * project browser, saving, conflicts and images work the same signed in or not. Documents and
 * images are kept in memory and written through to IndexedDB, in a database of their own that
 * nothing evicts. Without IndexedDB (jest) it is memory only.
 */
import type { DocstoreClient } from '../../docstore/core/client.ts'
import { DocstoreCache } from '../../docstore/browser/cache.ts'
import { describeBlob } from '../../docstore/core/blobs.ts'
import { nameOf } from '../../docstore/core/paths.ts'
import { DocstoreError } from '../../docstore/core/types.ts'
import type { BlobInfo, Doc, DocEntry, MoveResult, User, WriteOptions, WriteResult } from '../../docstore/core/types.ts'

export interface LocalRow { entry: DocEntry; content: string }
export interface LocalBlob { info: BlobInfo; bytes: ArrayBuffer }

const LOCAL_USER: User = { id: 'local', email: '' }

function now(): string {
  return new Date().toISOString().replace('T', ' ')
}

function byPath(a: DocEntry, b: DocEntry): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export class LocalClient {
  readonly url = 'local'
  readonly scope = 'local:rotera'
  readonly signedIn = true
  readonly currentUser = LOCAL_USER
  /** Every document, deleted ones too (as tombstones), by path. */
  readonly rows = new Map<string, LocalRow>()
  /** Images by SHA-256. With IndexedDB only the ones used this session are held here. */
  readonly blobs = new Map<string, LocalBlob>()
  private readonly store: DocstoreCache | null
  private loading: Promise<void> | null = null
  private nextId = 1

  constructor(options: { persist: boolean }) {
    this.store = options.persist && DocstoreCache.available
      ? new DocstoreCache({ prefix: 'rotera-local', project: 'projects', maxBytes: Infinity, maxBlobBytes: Infinity })
      : null
  }

  /** The typed face the sync engine and the workspace take. */
  asClient(): DocstoreClient {
    return this as unknown as DocstoreClient
  }

  private load(): Promise<void> {
    this.loading ??= (async () => {
      if (!this.store) return
      await this.store.open()
      for (const entry of await this.store.allEntries({ includeDeleted: true })) {
        const held = await this.store.getContent(entry.path)
        this.rows.set(entry.path, { entry, content: held?.content ?? '' })
        this.nextId = Math.max(this.nextId, Number(entry.id.replace(/\D/g, '')) + 1)
      }
    })()
    return this.loading
  }

  private async keep(row: LocalRow): Promise<void> {
    this.rows.set(row.entry.path, row)
    if (!this.store) return
    await this.store.putEntries([row.entry])
    await this.store.putContent(row.entry.path, row.entry.version, row.entry.hash, row.content)
  }

  private async drop(path: string): Promise<void> {
    this.rows.delete(path)
    if (!this.store) return
    await this.store.forgetEntry(path)
    await this.store.forgetContent(path)
  }

  private live(path: string): LocalRow | null {
    const row = this.rows.get(path)
    return row && !row.entry.deleted ? row : null
  }

  async refresh(): Promise<User> {
    await this.load()
    return LOCAL_USER
  }

  async resolveProject(): Promise<string> {
    return 'local'
  }

  logout(): void {}

  async manifest(options: { since?: string | undefined; prefix?: string | undefined } = {}): Promise<DocEntry[]> {
    await this.load()
    const { since, prefix } = options
    return Array.from(this.rows.values(), r => r.entry)
      .filter(e => (since ? e.updated >= since : !e.deleted) && (!prefix || e.path.startsWith(prefix)))
      .sort(byPath)
  }

  async stat(path: string, options: { includeDeleted?: boolean } = {}): Promise<DocEntry | null> {
    await this.load()
    const row = this.rows.get(path)
    return row && (options.includeDeleted || !row.entry.deleted) ? row.entry : null
  }

  async read(path: string): Promise<Doc | null> {
    await this.load()
    const row = this.live(path)
    return row ? { entry: row.entry, content: row.content } : null
  }

  async write(path: string, content: string, options: WriteOptions): Promise<WriteResult> {
    await this.load()
    const row = this.live(path)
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
    const stamp = now()
    const entry: DocEntry = {
      id: row?.entry.id ?? `local${this.nextId++}`, path, name: options.name ?? row?.entry.name ?? nameOf(path),
      kind: options.kind ?? row?.entry.kind ?? '', version, hash: `v${version}`, size: content.length,
      thumb: row?.entry.thumb ?? '', deleted: false, updated: stamp, created: row?.entry.created ?? stamp,
    }
    if (!unchanged) await this.keep({ entry, content })
    return { ok: true, id: entry.id, version, hash: entry.hash, size: entry.size, unchanged }
  }

  async move(path: string, to: string, name?: string): Promise<MoveResult> {
    await this.load()
    const row = this.live(path)
    if (!row) throw new DocstoreError(`No document at "${path}".`, 404)
    if (to !== path && this.live(to)) return { ok: false, reason: 'taken', path: to }
    const entry = { ...row.entry, path: to, name: name ?? row.entry.name, updated: now() }
    if (to !== path) await this.drop(path)
    await this.keep({ entry, content: row.content })
    return { ok: true, id: entry.id, path: to, name: entry.name, version: entry.version, unchanged: to === path }
  }

  async remove(path: string): Promise<void> {
    await this.load()
    const row = this.live(path)
    if (row) await this.keep({ entry: { ...row.entry, deleted: true, updated: now() }, content: row.content })
  }

  async restore(documentId: string): Promise<void> {
    await this.load()
    const row = Array.from(this.rows.values()).find(r => r.entry.id === documentId)
    if (row) await this.keep({ entry: { ...row.entry, deleted: false, updated: now() }, content: row.content })
  }

  /** Kept on the entry itself, as a data URL. */
  async putThumbnail(documentId: string, image: Blob): Promise<DocEntry> {
    await this.load()
    const row = Array.from(this.rows.values()).find(r => r.entry.id === documentId && !r.entry.deleted)
    if (!row) throw new DocstoreError(`No document ${documentId}.`, 404)
    const entry = { ...row.entry, thumb: await readAsDataUrl(image), updated: now() }
    await this.keep({ entry, content: row.content })
    return entry
  }

  thumbUrl(entry: DocEntry): string | null {
    return entry.thumb || null
  }

  private async blob(hash: string): Promise<LocalBlob | null> {
    const held = this.blobs.get(hash)
    if (held || !this.store) return held ?? null
    await this.store.open()
    const stored = await this.store.getBlob(hash)
    if (!stored) return null
    const found = { info: { hash, size: stored.meta.size, mimeType: stored.meta.mimeType }, bytes: stored.data }
    this.blobs.set(hash, found)
    return found
  }

  async hasBlob(hash: string): Promise<BlobInfo | null> {
    return (await this.blob(hash))?.info ?? null
  }

  async uploadBlob(info: BlobInfo, bytes: ArrayBuffer | Blob): Promise<void> {
    const data = bytes instanceof Blob ? await bytes.arrayBuffer() : bytes
    this.blobs.set(info.hash, { info, bytes: data })
    if (!this.store) return
    await this.store.open()
    await this.store.putBlob(info, data, false)
  }

  async putBlob(blob: Blob): Promise<BlobInfo> {
    const { info, bytes } = await describeBlob(blob)
    if (!await this.hasBlob(info.hash)) await this.uploadBlob(info, bytes)
    return info
  }

  async getBlob(hash: string): Promise<Blob> {
    const found = await this.blob(hash)
    if (!found) throw new DocstoreError(`No image ${hash} on this device.`, 404)
    return new Blob([found.bytes], { type: found.info.mimeType })
  }
}
