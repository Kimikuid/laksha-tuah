import { uid } from './utils'

/**
 * A11 — jejak/audit aset (lokal).
 *
 * Setiap generate PNG/PSD, kegagalan generate, dan unduhan ZIP dicatat di
 * sini (localStorage, maks 500 entri terbaru) — BUKAN fire-and-forget.
 * Struktur ini sengaja berdiri sendiri (tanpa store/gas) agar pekerja store
 * bisa membacanya via `readAssetAuditLog()` dan menyalinnya ke
 * `AppState.auditLog` / server saat sesi staf tersedia. Lihat
 * FIX-SPEC-ASET-KEUANGAN.md (A11).
 */
export type AssetAuditAction =
  | 'GENERATE_PNG'
  | 'GENERATE_PSD'
  | 'GENERATE_GAGAL'
  | 'PSD_GAGAL'
  | 'UNDUH_ZIP'
  | 'HAPUS_HASIL'
  | 'EDIT_DESAIN'

export interface AssetAuditEntry {
  id: string
  /** Waktu ISO saat kejadian. */
  at: string
  /** Nama/email pelaku bila diketahui pemanggil, jika tidak 'staf'. */
  actor: string
  action: AssetAuditAction
  templateType?: string
  registrationId?: string
  /** Judul baris (nama anak / judul aset) — tanpa data pribadi lain. */
  title?: string
  result: 'sukses' | 'gagal'
  detail?: string
}

const AUDIT_KEY = 'laksha-tuah-asset-audit-v1'
const MAX_ENTRIES = 500

const storageAvailable = (): boolean => {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage
  } catch {
    return false
  }
}

/** Salinan memori bila localStorage tidak tersedia (mode privat / Node). */
let memoryLog: AssetAuditEntry[] = []

export const recordAssetEvent = (entry: Omit<AssetAuditEntry, 'id' | 'at'> & { at?: string }): AssetAuditEntry => {
  const full: AssetAuditEntry = {
    ...entry,
    id: uid('aa'),
    at: entry.at ?? new Date().toISOString(),
  }
  const log = readAssetAuditLog()
  log.push(full)
  const trimmed = log.slice(-MAX_ENTRIES)
  if (storageAvailable()) {
    try {
      localStorage.setItem(AUDIT_KEY, JSON.stringify(trimmed))
    } catch {
      memoryLog = trimmed
    }
  } else {
    memoryLog = trimmed
  }
  return full
}

export const readAssetAuditLog = (): AssetAuditEntry[] => {
  if (storageAvailable()) {
    try {
      const raw = localStorage.getItem(AUDIT_KEY)
      if (!raw) return [...memoryLog]
      const parsed = JSON.parse(raw) as AssetAuditEntry[]
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return [...memoryLog]
    }
  }
  return [...memoryLog]
}

export const clearAssetAuditLog = (): void => {
  memoryLog = []
  if (storageAvailable()) {
    try {
      localStorage.removeItem(AUDIT_KEY)
    } catch {
      // Abaikan — salinan memori sudah dikosongkan.
    }
  }
}
