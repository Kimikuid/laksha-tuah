import type { HomeConfig } from '../types';

/** Langkah "Cara Ikut" baku — sama persis dengan yang tampil sebelum
 *  Owner bisa mengaturnya. */
export const DEFAULT_HOME_STEPS: { title: string; text: string }[] = [
  { title: 'Pilih paket & isi data anak', text: 'Tentukan paket foto, lalu lengkapi nama, tanggal lahir, domisili, dan akun Instagram.' },
  { title: 'Upload foto & bukti bayar', text: 'Kirim foto terbaik sesuai jumlah paket dan unggah bukti pembayaran (QRIS / transfer / e-wallet).' },
  { title: 'Verifikasi admin', text: 'Admin memeriksa data, foto, dan pembayaran. Setelah disetujui, anak mendapat 1 nomor peserta resmi.' },
  { title: 'Diposting, dinilai, diumumkan', text: 'Foto diposting di Instagram panitia, dinilai juri, dan pemenang diumumkan sesuai jadwal event.' },
]

export const DEFAULT_CATEGORY_NOTE =
  'Satu anak = satu nomor peserta. Khusus anak kembar, sepasang kembar boleh didaftar sebagai satu entri — satu paket, satu nomor peserta untuk berdua, dan boleh berfoto berdua dalam satu frame. Foto lama boleh dipakai selama belum pernah memenangkan gelar di event Laksha Tuah sebelumnya.'

/** Konfigurasi Beranda yang sudah dilengkapi nilai baku — Beranda membaca
 *  ini saja, jadi tampilan tanpa pengaturan Owner persis seperti semula. */
export interface ResolvedHomeConfig {
  heroTitle: string
  heroText: string | null
  ctaPrimaryLabel: string
  ctaSecondaryLabel: string
  showCountdown: boolean
  showStats: boolean
  showSchedule: boolean
  showSteps: boolean
  stepsTitle: string
  stepsSubtitle: string
  steps: { title: string; text: string }[]
  showCategories: boolean
  categoryNote: string
  showContact: boolean
  contactTitle: string
  contactText: string
  showSeries: boolean
  showFaq: boolean
}

export function resolveHomeConfig(cfg: HomeConfig | null | undefined): ResolvedHomeConfig {
  const c = cfg ?? {}
  return {
    heroTitle: c.heroTitle?.trim() || 'Lomba Foto Anak Laksha Tuah',
    heroText: c.heroText?.trim() ? c.heroText.trim() : null,
    ctaPrimaryLabel: c.ctaPrimaryLabel?.trim() || c.ctaLabel?.trim() || 'Daftar Sekarang',
    ctaSecondaryLabel: c.ctaSecondaryLabel?.trim() || 'Cek Status',
    showCountdown: c.showCountdown !== false,
    showStats: c.showStats !== false,
    showSchedule: c.showSchedule !== false,
    showSteps: c.showSteps !== false,
    stepsTitle: c.stepsTitle?.trim() || 'Cara Ikut Lomba',
    stepsSubtitle: c.stepsSubtitle?.trim() || 'Empat langkah dari daftar sampai pengumuman',
    steps: c.steps && c.steps.length > 0 ? c.steps : DEFAULT_HOME_STEPS,
    showCategories: c.showCategories !== false,
    categoryNote: c.categoryNote?.trim() || DEFAULT_CATEGORY_NOTE,
    showContact: c.showContact !== false,
    contactTitle: c.contactTitle?.trim() || 'Butuh bantuan?',
    contactText: c.contactText?.trim() || 'Admin siap membantu pendaftaran, konfirmasi pembayaran, dan pertanyaan seputar lomba.',
    showSeries: c.showSeries !== false,
    showFaq: c.showFaq !== false,
  }
}

/** Parse JSON home_config dari server menjadi objek HomeConfig (aman). */
export function parseHomeConfig(raw: string | null | undefined): HomeConfig | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as HomeConfig
    return null
  } catch {
    return null
  }
}
