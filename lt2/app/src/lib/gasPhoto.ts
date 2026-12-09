/**
 * Proksi foto GAS (C3): foto peserta TIDAK PERNAH lagi ditampilkan lewat
 * URL Telegram bertoken. Satu-satunya jalur baca foto adalah aksi GAS
 * `getPhoto` (POST-only, mengembalikan `{photoId, mimeType, base64}`) —
 * helper ini mengubahnya menjadi data URL yang bisa dipakai `<img>`,
 * dengan cache per sesi halaman + dedup request bersamaan.
 *
 * Catatan: `getPhoto` adalah POST, jadi TIDAK BISA dipakai sebagai
 * `<img src=".../exec?action=getPhoto...">` (aksi itu tidak ada di
 * GET_SAFE_ACTIONS server). Semua render foto memakai komponen
 * `PhotoImg` (src/components/PhotoImg.tsx) yang memanggil helper ini.
 */
import { gas, isGasEnabled } from './gas'
import type { Registration, RegistrationPhoto } from '../types'

/** Cache data URL foto per photoId (hidup selama sesi halaman). */
const photoCache = new Map<string, string>()
/** Request getPhoto yang sedang berjalan (dedup: satu photoId = satu POST). */
const inflight = new Map<string, Promise<string | null>>()

/** Ambil satu foto sebagai data URL lewat getPhoto (null bila gagal /
 *  mode GAS mati). Hasil di-cache; pemanggilan bersamaan digabung. */
export const fetchPhotoDataUrl = (photoId: string): Promise<string | null> => {
  if (!photoId) return Promise.resolve(null)
  const cached = photoCache.get(photoId)
  if (cached) return Promise.resolve(cached)
  const running = inflight.get(photoId)
  if (running) return running
  const p = (async (): Promise<string | null> => {
    try {
      if (!isGasEnabled()) return null
      const res = await gas<{ photoId: string; mimeType: string; base64: string }>('getPhoto', { photoId })
      if (!res.base64) return null
      const url = `data:${res.mimeType || 'image/jpeg'};base64,${res.base64}`
      photoCache.set(photoId, url)
      return url
    } catch {
      return null
    } finally {
      inflight.delete(photoId)
    }
  })()
  inflight.set(photoId, p)
  return p
}

/** Cache data URL media testimoni per testimonialId (hidup selama sesi halaman). */
const testimonialMediaCache = new Map<string, string>()
/** Request getTestimonialMedia yang sedang berjalan (dedup). */
const testimonialMediaInflight = new Map<string, Promise<string | null>>()

/**
 * Ambil media testimoni (foto/video) sebagai data URL lewat aksi GAS
 * `getTestimonialMedia` — base64 lewat getFile segar; token Telegram
 * tidak pernah sampai ke klien. `withSession` = true untuk preview
 * moderasi item PENDING (Owner saja; APPROVED bisa dibaca publik).
 * Gagal / mode GAS mati → null (komponen menampilkan fallback).
 */
export const fetchTestimonialMediaDataUrl = (testimonialId: string, opts: { withSession?: boolean } = {}): Promise<string | null> => {
  if (!testimonialId) return Promise.resolve(null)
  const cached = testimonialMediaCache.get(testimonialId)
  if (cached) return Promise.resolve(cached)
  const running = testimonialMediaInflight.get(testimonialId)
  if (running) return running
  const p = (async (): Promise<string | null> => {
    try {
      if (!isGasEnabled()) return null
      const res = await gas<{ mediaType: string; mimeType: string; base64: string }>('getTestimonialMedia', { testimonialId }, { withSession: opts.withSession ?? false })
      if (!res.base64) return null
      const url = `data:${res.mimeType || 'application/octet-stream'};base64,${res.base64}`
      testimonialMediaCache.set(testimonialId, url)
      return url
    } catch {
      return null
    } finally {
      testimonialMediaInflight.delete(testimonialId)
    }
  })()
  testimonialMediaInflight.set(testimonialId, p)
  return p
}

/** Isi `rawPhotoUrl` foto-foto yang masih kosong lewat getPhoto (mode GAS).
 *  Foto lokal (data URL sudah terisi) dibiarkan apa adanya. Dipakai jalur
 *  yang butuh URL mentah: generator aset, sertifikat, Lightbox. */
export const resolvePhotoUrls = async (photos: RegistrationPhoto[]): Promise<RegistrationPhoto[]> => {
  if (!isGasEnabled()) return photos
  return Promise.all(photos.map(async (p) => {
    if (p.rawPhotoUrl) return p
    const url = await fetchPhotoDataUrl(p.id)
    return url ? { ...p, rawPhotoUrl: url } : p
  }))
}

/** Sama, untuk daftar pendaftaran utuh (generator aset / sertifikat). */
export const resolveRegistrationPhotos = async (regs: Registration[]): Promise<Registration[]> => {
  if (!isGasEnabled()) return regs
  return Promise.all(regs.map(async (r) => ({ ...r, photos: await resolvePhotoUrls(r.photos) })))
}

/** Kosongkan cache foto (dipakai saat logout / ganti sesi). */
export const clearPhotoCache = (): void => {
  photoCache.clear()
  inflight.clear()
  testimonialMediaCache.clear()
  testimonialMediaInflight.clear()
}
