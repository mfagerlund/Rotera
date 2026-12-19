/**
 * Viewpoint images, by blob hash.
 *
 * A viewpoint holds only the SHA-256 of its image; the bytes live in the
 * docstore as a blob. This module turns a hash into something a browser can
 * draw: an object URL (for <img>) or a decoded HTMLImageElement (for canvas),
 * each fetched once and kept for the session.
 */
import { useSyncExternalStore } from 'react'

/** What the image cache needs from the store: the workspace satisfies it, and so does a test fake. */
export interface BlobStore {
  putBlob(blob: Blob): Promise<{ hash: string }>
  getBlob(hash: string): Promise<Blob>
}

let store: BlobStore | null = null
const urls = new Map<string, string>()
const urlLoads = new Map<string, Promise<string | null>>()
const elements = new Map<string, HTMLImageElement>()
const elementLoads = new Map<string, Promise<HTMLImageElement | null>>()
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

function blobStore(): BlobStore {
  if (!store) throw new Error('No image store: call setImageStore at startup')
  return store
}

/** Called once at startup with the docstore workspace. */
export function setImageStore(next: BlobStore): void {
  store = next
}

/** Upload an image and return its hash. The bytes are cached, so showing it needs no round trip. */
export async function storeImage(blob: Blob): Promise<string> {
  const { hash } = await blobStore().putBlob(blob)
  if (!urls.has(hash)) {
    urls.set(hash, URL.createObjectURL(blob))
    notify()
  }
  return hash
}

/** The image's bytes. */
export function imageBlob(hash: string): Promise<Blob> {
  return blobStore().getBlob(hash)
}

/** An object URL for the image, fetching it on first use. Null when there is no image or it cannot be had. */
export function loadImageUrl(hash: string): Promise<string | null> {
  if (!hash) return Promise.resolve(null)
  const held = urls.get(hash)
  if (held) return Promise.resolve(held)
  let loading = urlLoads.get(hash)
  if (!loading) {
    loading = imageBlob(hash).then(
      blob => {
        const url = URL.createObjectURL(blob)
        urls.set(hash, url)
        notify()
        return url
      },
      (error: unknown) => {
        console.warn(`Image ${hash} could not be loaded:`, error)
        return null
      }
    ).finally(() => urlLoads.delete(hash))
    urlLoads.set(hash, loading)
  }
  return loading
}

/** The object URL if it is already loaded; otherwise starts loading it and returns null. */
export function peekImageUrl(hash: string): string | null {
  if (!hash) return null
  const held = urls.get(hash)
  if (held) return held
  void loadImageUrl(hash)
  return null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** React binding: the image's object URL, or null until it has loaded. */
export function useImageUrl(hash: string): string | null {
  return useSyncExternalStore(subscribe, () => peekImageUrl(hash), () => null)
}

/** A decoded image for drawing on a canvas, if it has already loaded. */
export function getImageElement(hash: string): HTMLImageElement | null {
  return elements.get(hash) ?? null
}

/** Decode the image for canvas drawing, once per hash. */
export function loadImageElement(hash: string): Promise<HTMLImageElement | null> {
  const held = elements.get(hash)
  if (held) return Promise.resolve(held)
  let loading = elementLoads.get(hash)
  if (!loading) {
    loading = loadImageUrl(hash).then(url => url === null ? null : new Promise<HTMLImageElement | null>(resolve => {
      const img = new Image()
      img.onload = () => {
        elements.set(hash, img)
        resolve(img)
      }
      img.onerror = () => resolve(null)
      img.src = url
    })).finally(() => elementLoads.delete(hash))
    elementLoads.set(hash, loading)
  }
  return loading
}

/** A data URL's bytes as a Blob. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl)
  if (!match) throw new Error('Not a data URL')
  const mimeType = match[1] ?? 'application/octet-stream'
  if (!match[2]) return new Blob([decodeURIComponent(match[3])], { type: mimeType })
  const binary = atob(match[3])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mimeType })
}

/** A Blob as a base64 data URL. */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'))
    reader.readAsDataURL(blob)
  })
}
