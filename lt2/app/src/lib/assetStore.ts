import { uid } from './utils'

const DB_NAME = 'laksha-tuah-assets'
const STORE_NAME = 'artwork'
const memory = new Map<string, string>()

let dbPromise: Promise<IDBDatabase> | null = null

const openDb = (): Promise<IDBDatabase> => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
  return dbPromise
}

export const saveArtwork = async (file: Blob, fallbackDataUrl: string): Promise<string> => {
  const key = uid('art')
  memory.set(key, fallbackDataUrl)
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(file, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch {
      // Fall back to the in-memory copy for this session.
    }
  }
  return key
}

export const resolveArtwork = async (key?: string): Promise<string | undefined> => {
  if (!key) return undefined
  const cached = memory.get(key)
  if (cached) return cached
  if (typeof indexedDB === 'undefined') return undefined
  try {
    const db = await openDb()
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key)
      request.onsuccess = () => resolve(request.result as Blob | undefined)
      request.onerror = () => reject(request.error)
    })
    if (!blob) return undefined
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    memory.set(key, dataUrl)
    return dataUrl
  } catch {
    return undefined
  }
}

export const deleteArtwork = async (key?: string) => {
  if (!key) return
  memory.delete(key)
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Nothing else to clean up.
  }
}
