import type { Category, ContestEvent, HomeConfig } from '../types';
import { adjustAgeText, categoryLabel, enabledCategoriesOf } from './utils';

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

/**
 * Migrasi teks Beranda lama yang tersimpan sebelum kategori Open ada.
 * Hanya teks baku lama / frasa kategori lama yang diubah; teks kustom
 * Owner lain tidak disentuh. Koordinator: terapkan fungsi yang sama di
 * Code.gs saat membaca/menyimpan home_config agar data tersimpan ikut
 * bermigrasi (lihat laporan kelompok B).
 */
export const LEGACY_HOME_HERO_TEXT = 'Lomba foto anak Baby & Kids dengan hadiah piala, piagam, dan uang tunai.'
export function migrateLegacyHomeText(text: string | null | undefined, enabledCategories?: readonly Category[]): string | null {
  const t = text?.trim()
  if (!t) return null
  if (t === 'Laksha Tuah Photo Contest') return 'Lomba Foto Laksha Tuah'
  const openActive = (enabledCategories ?? []).includes('OPEN')
  if (!openActive || /\bOpen\b/.test(t)) return t
  if (t === LEGACY_HOME_HERO_TEXT) {
    return 'Lomba foto untuk semua usia (Baby, Kids & Open) dengan hadiah piala, piagam, dan uang tunai.'
  }
  return t.replace(/Baby\s*&\s*Kids/g, 'Baby, Kids & Open').replace(/Baby dan Kids/g, 'Baby, Kids, dan Open')
}

/** Paragraf hero persis seperti Beranda: teks Owner (sudah dimigrasi)
 *  apa adanya; kosong = deskripsi event (usia disesuaikan kategori
 *  aktif) + kalimat kategori aktif bila deskripsi belum menyebutnya. */
export function homeHeroParagraph(
  event: Pick<ContestEvent, 'description' | 'enabledCategories' | 'babyMaxMonths' | 'kidsMaxMonths'>,
  heroText: string | null | undefined,
): string {
  const cats = enabledCategoriesOf(event)
  const custom = migrateLegacyHomeText(heroText, cats)
  if (custom) return custom
  const desc = adjustAgeText(event.description ?? '', event)
  const mentionsCats = /\b(Baby|Kids|Open)\b/.test(desc)
  return mentionsCats ? desc : `${desc} Terbuka untuk kategori ${cats.map(categoryLabel).join(' & ')}.`
}

export function resolveHomeConfig(cfg: HomeConfig | null | undefined, enabledCategories?: readonly Category[]): ResolvedHomeConfig {
  const c = cfg ?? {}
  return {
    heroTitle: migrateLegacyHomeText(c.heroTitle, enabledCategories) || 'Lomba Foto Laksha Tuah',
    heroText: migrateLegacyHomeText(c.heroText, enabledCategories),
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
