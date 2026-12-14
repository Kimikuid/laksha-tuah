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

/**
 * Sumber gambar QRIS dari `qrisImageKey` metode bayar/event.
 * Bentuk baru (2026-12-13): URL Pages hasil unggah GAS ke repo GitHub —
 * tampil di semua perangkat. Bentuk lama: kunci artwork IndexedDB yang
 * hanya ada di browser pengunggah — tetap dicoba sebagai cadangan.
 */
export const qrisImageSrc = async (key?: string): Promise<string | undefined> => {
  if (!key) return undefined
  if (/^(https?:|data:)/i.test(key)) return key
  // Path relatif preset default ('qris/qris-....jpg'): file ikut repo,
  // selesaikan terhadap base situs agar tampil di install mana pun.
  if (/^qris\//.test(key)) return `${import.meta.env.BASE_URL}${key}`
  return resolveArtwork(key)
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

/**
 * Ambil blob asli satu artwork (untuk thumbnail via object URL — lebih
 * hemat daripada data URL base64). Salinan memori hanya menyimpan data
 * URL, jadi diubah ke Blob lewat fetch data: bila IndexedDB kosong.
 * Mengembalikan undefined bila kunci tidak ada / blob rusak.
 */
const blobCache = new Map<string, Blob>()

export const getArtworkBlob = async (key?: string): Promise<Blob | undefined> => {
  if (!key) return undefined
  const cached = blobCache.get(key)
  if (cached) return cached
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDb()
      const blob = await new Promise<Blob | undefined>((resolve, reject) => {
        const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key)
        request.onsuccess = () => resolve(request.result as Blob | undefined)
        request.onerror = () => reject(request.error)
      })
      if (blob) {
        blobCache.set(key, blob)
        return blob
      }
    } catch {
      // Jatuh ke salinan memori di bawah.
    }
  }
  const dataUrl = memory.get(key)
  if (!dataUrl) return undefined
  try {
    const blob = await (await fetch(dataUrl)).blob()
    blobCache.set(key, blob)
    return blob
  } catch {
    return undefined
  }
}

export const deleteArtwork = async (key?: string) => {
  if (!key) return
  memory.delete(key)
  blobCache.delete(key)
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

/* ============================================================================
 * A2/A3 — METADATA HASIL GENERATE (tahan hidrasi) + BERSIH-BERSIH BLOB YATIM
 *
 * Masalah: `generatedDesigns` di state dikosongkan setiap hidrasi GAS, dan
 * blob PNG/PSD di IndexedDB tidak pernah dihapus (yatim). Modul ini
 * menyimpan METADATA hasil generate (bukan blob besar) di localStorage
 * dengan kunci stabil, agar pekerja store bisa memulihkan daftar hasil
 * setelah hidrasi tanpa menunggu penyimpanan bersama (server/Drive).
 * Label jujur sampai penyimpanan bersama ada, lihat
 * `LOCAL_ONLY_GENERATED_LABEL` + FIX-SPEC-ASET-KEUANGAN.md (A2/A3).
 * ========================================================================== */

/** Label jujur untuk UI generator sampai hasil tersimpan bersama (server). */
export const LOCAL_ONLY_GENERATED_LABEL =
  'Hasil generate hanya tersimpan di browser ini (belum tersimpan bersama).'

export interface GeneratedDesignMeta {
  /** Kunci blob di IndexedDB (`pngKey`/`psdKey`). */
  key: string
  kind: 'png' | 'psd'
  eventId: number
  registrationId?: string
  templateType: string
  variant?: string
  /** Varian desain yang dipakai saat generate (id + nama tampilan,
   *  sudah termasuk override rename) — supaya badge hasil generate
   *  tetap menampilkan desainnya setelah hidrasi ulang. */
  designId?: string
  designLabel?: string
  title: string
  createdAt: string
  /** Penyesuaian live-edit terakhir (lihat DesignEdit di types.ts) —
   *  supaya editor dibuka lagi dari penyesuaian yang sama setelah hidrasi. */
  edit?: import('../types').DesignEdit
}

const META_KEY = 'laksha-tuah-generated-designs-v1'
const MAX_META = 500

const metaStorageAvailable = (): boolean => {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage
  } catch {
    return false
  }
}

let memoryMeta: GeneratedDesignMeta[] = []

export const saveGeneratedDesignMeta = (meta: GeneratedDesignMeta): void => {
  const all = loadGeneratedDesignMeta().filter((m) => m.key !== meta.key)
  all.push(meta)
  const trimmed = all.slice(-MAX_META)
  if (metaStorageAvailable()) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(trimmed))
    } catch {
      memoryMeta = trimmed
    }
  } else {
    memoryMeta = trimmed
  }
}

export const loadGeneratedDesignMeta = (): GeneratedDesignMeta[] => {
  if (metaStorageAvailable()) {
    try {
      const raw = localStorage.getItem(META_KEY)
      if (!raw) return [...memoryMeta]
      const parsed = JSON.parse(raw) as GeneratedDesignMeta[]
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return [...memoryMeta]
    }
  }
  return [...memoryMeta]
}

export const removeGeneratedDesignMeta = (key: string): void => {
  const kept = loadGeneratedDesignMeta().filter((m) => m.key !== key)
  memoryMeta = kept
  if (metaStorageAvailable()) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(kept))
    } catch {
      // Abaikan — salinan memori sudah diperbarui.
    }
  }
}

/** Daftar semua kunci blob di IndexedDB (fallback: kunci salinan memori). */
export const listArtworkKeys = async (): Promise<string[]> => {
  if (typeof indexedDB === 'undefined') return [...memory.keys()]
  try {
    const db = await openDb()
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAllKeys()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return keys.map((k) => String(k))
  } catch {
    return [...memory.keys()]
  }
}

/**
 * Hapus blob yatim: kunci blob yang tidak ada di `knownKeys`.
 * `knownKeys` WAJIB memuat SEMUA kunci yang masih dipakai — termasuk kunci
 * master PSD (`photopea.assetKey`) dan kunci metadata hasil generate —
 * karena satu store dipakai bersama. Kembalikan kunci yang dihapus.
 */
export const cleanupOrphanArtwork = async (knownKeys: string[]): Promise<{ removed: string[] }> => {
  const known = new Set(knownKeys)
  const removed: string[] = []
  for (const key of await listArtworkKeys()) {
    if (known.has(key)) continue
    await deleteArtwork(key)
    removeGeneratedDesignMeta(key)
    removed.push(key)
  }
  return { removed }
}
