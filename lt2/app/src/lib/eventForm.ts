import type { ContestEvent } from '../types'
import { isValidEventNumber } from './eventTitle'

// Validasi + ringkasan form Edit Event (2026-12-15): satu sumber untuk
// UI dan test. Pesan bahasa sederhana, ditempel di dekat field-nya.
// Judul tidak divalidasi/diketik: judul disusun sistem dari nomor event
// (lihat lib/eventTitle) — yang Owner atur adalah nomor + tema.
export function validateEventForm(f: ContestEvent): Record<string, string> {
  const errs: Record<string, string> = {}
  if (!isValidEventNumber(f.eventNumber)) errs.eventNumber = 'Nomor event harus bilangan bulat mulai dari 1 — contoh: 4 untuk Event Ke-4.'
  if (!f.theme.trim()) errs.theme = 'Tema lomba wajib diisi — contoh: Bebas atau Sadar Kamera.'
  if (!f.openDate) errs.openDate = 'Tanggal buka wajib diisi.'
  if (!f.closeDate) errs.closeDate = 'Tanggal tutup wajib diisi.'
  if (f.openDate && f.closeDate && f.closeDate.slice(0, 10) <= f.openDate.slice(0, 10)) {
    errs.closeDate = 'Tanggal tutup harus sesudah tanggal buka.'
  }
  if (!f.announcementDate) errs.announcementDate = 'Tanggal pengumuman wajib diisi.'
  if (f.closeDate && f.announcementDate && f.announcementDate.slice(0, 10) <= f.closeDate.slice(0, 10)) {
    errs.announcementDate = 'Tanggal pengumuman harus sesudah tanggal tutup.'
  }
  if (!Number.isInteger(f.babyMaxMonths) || f.babyMaxMonths < 1 || f.babyMaxMonths > 120) errs.babyMaxMonths = 'Isi 1–120 bulan.'
  if (!Number.isInteger(f.kidsMaxMonths) || f.kidsMaxMonths < 1 || f.kidsMaxMonths > 240) errs.kidsMaxMonths = 'Isi 1–240 bulan.'
  if (Number.isInteger(f.babyMaxMonths) && Number.isInteger(f.kidsMaxMonths) && f.babyMaxMonths >= f.kidsMaxMonths) {
    errs.kidsMaxMonths = 'Batas Kids harus lebih besar dari batas Baby.'
  }
  if (!f.enabledCategories || f.enabledCategories.length === 0) {
    errs.enabledCategories = 'Minimal satu kategori harus aktif — nyalakan Baby, Kids, atau Open.'
  }
  if (f.waNumber && !/^\+?\d[\d\s-]*$/.test(f.waNumber.trim())) {
    errs.waNumber = 'Nomor WhatsApp hanya boleh berisi angka (boleh diawali +).'
  }
  return errs
}

/** Lama pendaftaran dalam hari (buka s.d. tutup), null bila tanggal belum lengkap/berurutan. */
export function registrationDays(f: Pick<ContestEvent, 'openDate' | 'closeDate'>): number | null {
  if (!f.openDate || !f.closeDate) return null
  const ms = Date.parse(f.closeDate.slice(0, 10)) - Date.parse(f.openDate.slice(0, 10))
  if (!Number.isFinite(ms) || ms <= 0) return null
  return Math.round(ms / 86400000)
}

/** Form berubah dari aslinya? Perbandingan JSON stabil untuk objek event. */
export function eventFormDirty(original: ContestEvent | null, form: ContestEvent | null): boolean {
  if (!original || !form) return false
  return JSON.stringify(original) !== JSON.stringify(form)
}
