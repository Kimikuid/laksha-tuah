/**
 * Arsip Telegram rapi (2026-12-14): hasil generate, laporan keuangan,
 * master template/font, bukti pengiriman, log audit — ke topik forum
 * berkode event (per event) atau global (master/audit). Server (GAS)
 * yang menentukan topik, dedupe hash, dan RBAC; klien hanya mengantre
 * pengiriman satu-satu berjeda supaya tidak menabrak rate limit
 * Telegram. Gagal arsip TIDAK PERNAH menggagalkan alur utama.
 */
import { gas, isGasEnabled, GAS_UPLOAD_TIMEOUT_MS } from './gas'
import { resolveArtwork } from './assetStore'
import type { GeneratedDesign } from '../types'

export type ArchiveKind = 'GENERATED' | 'FINANCE' | 'MASTER' | 'SHIPPING' | 'AUDIT'
export type ArchiveStatus = 'SENT' | 'FAILED' | 'SKIPPED' | 'PENDING'

export interface ArchiveSettings {
  generated: boolean
  finance: boolean
  master: boolean
  shipping: boolean
  audit: boolean
}

export interface ArchiveRecent {
  id: string
  kind: ArchiveKind
  eventId?: number | string
  registrationId?: string
  winnerId?: string
  fileName: string
  caption: string
  status: ArchiveStatus
  attempts: number
  lastError: string
  sizeBytes: number
  createdBy: string
  createdAt: string
  sentAt: string
}

export interface ArchiveOverview {
  settings: ArchiveSettings
  counts: Record<ArchiveKind, { sent: number; pending: number; failed: number; skipped: number }>
  topics: Record<ArchiveKind, string>
  recent: ArchiveRecent[]
}

export const ARCHIVE_KIND_LABELS: Record<ArchiveKind, string> = {
  GENERATED: '🖼️ Hasil Generate (per event)',
  FINANCE: '📊 Laporan Keuangan (per event)',
  MASTER: '🎨 Master Template (global)',
  SHIPPING: '🚚 Bukti Pengiriman (per event)',
  AUDIT: '🧾 Log Audit (global)',
}

export const archiveSettingKey = (kind: ArchiveKind): keyof ArchiveSettings =>
  kind.toLowerCase() as keyof ArchiveSettings

/** Peran boleh mengarsipkan jenis ini? Cermin server (murni — diuji). */
export const archiveKindAllowed = (kind: ArchiveKind, role: string): boolean => {
  if (kind === 'GENERATED' || kind === 'SHIPPING') return role === 'OWNER' || role === 'ADMIN'
  if (kind === 'FINANCE' || kind === 'MASTER') return role === 'OWNER'
  return false
}

export const blobToBase64 = async (blob: Blob): Promise<string> => {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export interface ArchiveFileInput {
  kind: Exclude<ArchiveKind, 'AUDIT'>
  eventId?: number
  registrationId?: string
  winnerId?: string
  fileName: string
  subject: string
  mimeType: string
  base64: string
}

export interface ArchiveFileResult {
  status: ArchiveStatus
  alreadySent?: boolean
  archiveId?: string
  message: string
}

// Antrean klien: satu pengiriman pada satu waktu + jeda antar kirim.
let queue: Promise<unknown> = Promise.resolve()
const ARCHIVE_GAP_MS = 1200

export const archiveTelegramFile = (input: ArchiveFileInput): Promise<ArchiveFileResult> => {
  const run = async (): Promise<ArchiveFileResult> => {
    if (!isGasEnabled()) {
      return { status: 'SKIPPED', message: 'Mode lokal — arsip Telegram hanya di mode GAS.' }
    }
    try {
      return await gas<ArchiveFileResult>('archiveTelegramFile', { ...input }, {
        withSession: true,
        timeoutMs: GAS_UPLOAD_TIMEOUT_MS,
      })
    } catch (e) {
      return {
        status: 'FAILED',
        message: e instanceof Error ? e.message : 'Gagal mengarsipkan ke Telegram.',
      }
    }
  }
  const result = queue.then(run, run)
  queue = result.then(
    () => new Promise((r) => setTimeout(r, ARCHIVE_GAP_MS)),
    () => new Promise((r) => setTimeout(r, ARCHIVE_GAP_MS)),
  )
  return result
}

export const getTelegramArchive = (): Promise<ArchiveOverview> =>
  gas<ArchiveOverview>('getTelegramArchive', {}, { withSession: true })

export const setTelegramArchiveSettings = (
  patch: Partial<ArchiveSettings>,
): Promise<{ settings: ArchiveSettings; message: string }> =>
  gas('setTelegramArchiveSettings', { ...patch }, { withSession: true })

export const processTelegramArchiveQueue = (): Promise<{ message: string }> =>
  gas('processTelegramArchiveQueue', {}, { withSession: true })

/** Bersihkan sisa peserta terhapus (arsip/foto/topik yatim) — Owner. */
export const cleanupOrphanArtifacts = (): Promise<{ message: string }> =>
  gas('cleanupOrphanArtifacts', {}, { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS })

// --- Status arsip per hasil generate (lokal, untuk badge + kirim ulang) ---
const LOCAL_KEY = 'laksha-archive-generated-status'

export interface LocalArchiveMark {
  status: ArchiveStatus
  at: string
  message?: string
}

export const readLocalArchiveMarks = (): Record<string, LocalArchiveMark> => {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? (JSON.parse(raw) as Record<string, LocalArchiveMark>) : {}
  } catch {
    return {}
  }
}

export const removeLocalArchiveMarks = (designIds: string[]): void => {
  if (designIds.length === 0) return
  try {
    const all = readLocalArchiveMarks()
    designIds.forEach((id) => { delete all[id] })
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all))
  } catch { /* badge saja */ }
}

export const writeLocalArchiveMark = (designId: string, mark: LocalArchiveMark): void => {
  try {
    const all = readLocalArchiveMarks()
    all[designId] = mark
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all))
  } catch { /* penyimpanan penuh — badge saja yang hilang */ }
}

/**
 * Arsipkan PNG satu hasil generate sebagai dokumen (kualitas utuh).
 * Dipanggil otomatis sesudah generate (store) dan manual dari tombol
 * kirim ulang. Tidak pernah melempar.
 */
export const archiveGeneratedDesign = async (
  design: GeneratedDesign,
  subject: string,
): Promise<ArchiveFileResult> => {
  try {
    const dataUrl = await resolveArtwork(design.pngKey)
    if (!dataUrl) {
      const res: ArchiveFileResult = { status: 'FAILED', message: 'File PNG tidak tersimpan di browser ini.' }
      writeLocalArchiveMark(design.id, { status: res.status, at: new Date().toISOString(), message: res.message })
      return res
    }
    const blob = await (await fetch(dataUrl)).blob()
    const fileName = `${design.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'hasil-generate'}.png`
    const res = await archiveTelegramFile({
      kind: 'GENERATED',
      eventId: design.eventId,
      registrationId: design.registrationId,
      fileName,
      subject,
      mimeType: 'image/png',
      base64: await blobToBase64(blob),
    })
    writeLocalArchiveMark(design.id, { status: res.status, at: new Date().toISOString(), message: res.message })
    return res
  } catch (e) {
    const res: ArchiveFileResult = {
      status: 'FAILED',
      message: e instanceof Error ? e.message : 'Gagal mengarsipkan hasil generate.',
    }
    writeLocalArchiveMark(design.id, { status: res.status, at: new Date().toISOString(), message: res.message })
    return res
  }
}
