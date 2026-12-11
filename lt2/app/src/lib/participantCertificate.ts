/**
 * E-Sertifikat untuk semua peserta (2026-12-12).
 *
 * Peserta yang fotonya sudah diposting panitia (PUBLISHED/JUDGED/
 * FULFILLED) bisa mengunduh e-sertifikat peserta dari Cek Status —
 * tidak perlu menunggu pengumuman pemenang. Render memakai mesin
 * sertifikat yang sama dengan Aset Admin/Owner (kategori
 * E_CERTIFICATE yang sudah ada, bukan kategori baru) di perangkat
 * peserta sendiri, seperti bagikan frame.
 */
import { padNumber } from './utils'
import type { RegistrationStatus } from '../types'

/** Predikat yang tercetak di e-sertifikat peserta. */
export const PARTICIPANT_CERTIFICATE_PREDICATE = 'Peserta'

/** Sertifikat peserta hanya sesudah foto benar-benar diposting. */
const POSTED_STATUSES: RegistrationStatus[] = ['PUBLISHED', 'JUDGED', 'FULFILLED']

export interface ParticipantCertificateAvailability {
  available: boolean
  /** Penjelasan bila belum tersedia (kosong bila tersedia). */
  reason: string
}

export const participantCertificateAvailability = (
  status: RegistrationStatus,
): ParticipantCertificateAvailability => {
  if (POSTED_STATUSES.includes(status)) return { available: true, reason: '' }
  if (status === 'REJECTED') {
    return { available: false, reason: 'Pendaftaran yang ditolak tidak mendapatkan e-sertifikat peserta.' }
  }
  return {
    available: false,
    reason: 'E-sertifikat peserta bisa diunduh setelah foto diposting panitia di Instagram @lakshaphotocontest.',
  }
}

export const participantCertificateFileName = (childName: string, participantNumber?: number): string => {
  const slug = childName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'peserta'
  const nomor = participantNumber ? `-${padNumber(participantNumber)}` : ''
  return `e-sertifikat-peserta-${slug}${nomor}.png`
}
