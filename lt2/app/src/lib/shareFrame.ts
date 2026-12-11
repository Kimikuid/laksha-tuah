/**
 * Bagikan frame peserta dari Cek Status publik (2026-12-12).
 *
 * Sumber gambar frame: PNG hasil generate TIDAK tersimpan di server —
 * hasil generate Admin hanya ada di IndexedDB browser Admin/Owner.
 * Karena itu frame dirender ulang di perangkat peserta sendiri memakai
 * mesin prototipe yang sama (createProtoFrame) dari foto peserta
 * (getPhoto) + data pendaftarannya. Varian desain event (maroon/pink)
 * dikirim server lewat lookupRegistration (frameDesignId); desain
 * unggahan Owner tidak bisa dirender mesin prototipe di sini, jadi
 * tombolnya nonaktif dengan penjelasan — tidak mengarang gambar.
 */
import { padNumber } from './utils'
import type { RegistrationStatus } from '../types'

export interface FrameShareAvailability {
  available: boolean
  /** Penjelasan bila tidak tersedia (kosong bila tersedia). */
  reason: string
}

/** Frame hanya dibagikan sesudah foto benar-benar diposting panitia. */
const POSTED_STATUSES: RegistrationStatus[] = ['PUBLISHED', 'JUDGED', 'FULFILLED']

/** Desain bawaan yang bisa dirender mesin prototipe di perangkat
 *  peserta. Kosong = belum dipilih Owner → bawaan maroon (sama seperti
 *  frameVariantOf di generateFrame). */
export const isBuiltinFrameDesign = (designId: string): boolean =>
  designId === '' || designId === 'maroon' || designId === 'pink'

export const frameShareAvailability = (input: {
  status: RegistrationStatus
  designId: string
  photoCount: number
}): FrameShareAvailability => {
  if (!POSTED_STATUSES.includes(input.status)) {
    return {
      available: false,
      reason: 'Frame bisa dibagikan setelah foto diposting panitia di Instagram @lakshaphotocontest.',
    }
  }
  if (input.photoCount <= 0) {
    return { available: false, reason: 'Foto peserta belum tersedia untuk dibuatkan frame.' }
  }
  if (!isBuiltinFrameDesign(input.designId)) {
    return {
      available: false,
      reason: 'Event ini memakai desain frame khusus dari panitia — minta file frame-nya ke panitia lewat WhatsApp ya.',
    }
  }
  return { available: true, reason: '' }
}

/** Varian render dari designId server (kosong → maroon). */
export const frameVariantFromDesignId = (designId: string): 'maroon' | 'pink' =>
  designId === 'pink' ? 'pink' : 'maroon'

/** Teks ajakan siap bagikan/salin — nama event, IG resmi, tautan situs. */
export const frameShareText = (input: { childName: string; eventNumber: number }): string =>
  `Halo! ${input.childName} ikut Laksha Tuah Photo Contest Event Ke-${input.eventNumber} 📸 Dukung dengan like & komentar di Instagram @lakshaphotocontest ya! Mau ikut juga? Daftar di https://kimikuid.github.io/laksha-tuah/`

export const frameShareFileName = (childName: string, participantNumber?: number): string => {
  const slug = childName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'peserta'
  const nomor = participantNumber ? `-${padNumber(participantNumber)}` : ''
  return `frame-${slug}${nomor}.png`
}
