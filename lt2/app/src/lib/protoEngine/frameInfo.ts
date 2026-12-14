/**
 * Panel info Frame Peserta (mesin prototipe) — data ASLI event/pendaftaran.
 *
 * Layout mengikuti template Pink (§B7 ENGINE-REPLACE.md): dua kolom,
 * header di atas; kiri foto → biaya → IG, kanan tema → hadiah → nomor →
 * data. Nilai kosong tidak pernah dikarang: tema/biaya/hadiah kosong
 * tampil "-" (baris tetap ada supaya layout tidak bergeser). IG selalu
 * terisi karena eventIg() jatuh ke OFFICIAL_IG bila event tidak punya
 * igHandle.
 */
import type { ContestEvent, Prize } from '../../types'
import { eventIg } from '../utils'

export interface FrameInfo {
  /** Nilai tema event (mis. "Bebas"); '' bila kosong → tampil "-". */
  theme: string
  /**
   * Baris hadiah, sudah diformat: DUA baris per hadiah (judul kapital,
   * lalu detail) + baris "+N hadiah lainnya" bila lebih dari 5.
   */
  prizeLines: string[]
  /** Biaya pendaftaran seperti tertulis di master ("20rbu"); '' → "-". */
  fee: string
  /** Handle IG lengkap dengan "@" (event atau OFFICIAL_IG). */
  ig: string
  /** Usia mentah (mis. "2 th"); '' bila kosong → tampil "-". */
  usia: string
  /** Domisili mentah (mis. "Jakarta"); '' bila kosong → tampil "-". */
  domisili: string
}

/** Jumlah baris hadiah yang muat rapi di kolom kanan panel info. */
export const MAX_PRIZE_LINES = 5

const certLabel = (c: Prize['certificate']): string =>
  c === 'PIAGAM' ? 'Piagam' : c === 'E_PIAGAM' ? 'E-Piagam' : ''

const formatCash = (n: number): string =>
  n > 0 ? Math.round(n).toLocaleString('id-ID') : ''

/**
 * Satu hadiah → DUA baris ala kartu hadiah Pink (§B7): judul kapital,
 * lalu detail ("200.000 + Piala 4 Kaki + Piagam"). Urutan ikut sortOrder
 * (MAIN_CATEGORY dulu, lalu GIVEAWAY_LUCKY), sama seperti frame lama.
 * Sertifikat ganda tidak diulang (hadiah PIAGAM dengan sertifikat PIAGAM
 * hanya ditulis sekali).
 */
export const formatPrizeDetail = (p: Prize): string => {
  const parts: string[] = []
  const cash = formatCash(p.cashAmount)
  if (cash) parts.push(cash)
  const cert = certLabel(p.certificate)
  switch (p.prizeType) {
    case 'PIALA':
      if (p.trophyText?.trim()) parts.push(p.trophyText.trim())
      else parts.push('Piala')
      break
    case 'MEDALI':
      parts.push(p.typeDetail?.trim() || 'Medali')
      break
    case 'EMAS':
      parts.push(p.goldGrams ? `Emas ${p.goldGrams}g` : p.typeDetail?.trim() || 'Emas')
      break
    case 'PIAGAM':
      parts.push('Piagam')
      break
    case 'LAINNYA':
      if (p.typeDetail?.trim()) parts.push(p.typeDetail.trim())
      break
    case 'UANG_TUNAI':
      // Piala penyerta uang tunai ("Piala 4 Kaki") tampil juga — seperti
      // Beranda (prizeDetail) dan frame lama ("200.000 + PIALA + PIAGAM").
      if (p.trophyText?.trim()) parts.push(p.trophyText.trim())
      break
  }
  if (cert && !parts.includes(cert)) parts.push(cert)
  return parts.join(' + ')
}

/** Daftar hadiah event → baris panel (2 baris per hadiah, maks 5 + baris sisa). */
export const formatPrizeLines = (prizes: Prize[]): string[] => {
  const sorted = prizes.filter((p) => p.prizeType !== 'GOLDEN_TICKET' && p.prizeType !== 'VOUCHER').sort((a, b) =>
    a.awardGroup !== b.awardGroup
      ? a.awardGroup === 'MAIN_CATEGORY' ? -1 : 1
      : a.sortOrder - b.sortOrder)
  if (!sorted.length) return ['-']
  const shown = sorted.slice(0, MAX_PRIZE_LINES)
  const lines: string[] = []
  for (const p of shown) {
    lines.push(p.title.trim().toUpperCase())
    const detail = formatPrizeDetail(p)
    if (detail) lines.push(detail)
  }
  if (sorted.length > MAX_PRIZE_LINES) {
    lines.push(`+${sorted.length - MAX_PRIZE_LINES} hadiah lainnya`)
  }
  return lines
}

/** Lepas awalan label ("Usia : " / "Domisili : ") bila ada — nilai dari
 * valuesOf mesin lama sudah berawalan, dari pendaftaran mentah belum. */
const stripLabel = (value: string, label: string): string => {
  const t = value.trim()
  return t.startsWith(label) ? t.slice(label.length).trim() : t
}

/** Rakit FrameInfo dari data asli event/pendaftaran (tanpa hardcode). */
export const makeFrameInfo = (
  theme: string,
  prizes: Prize[],
  fee: string,
  event?: ContestEvent | null,
  usia?: string,
  domisili?: string,
): FrameInfo => ({
  theme: theme.trim(),
  prizeLines: formatPrizeLines(prizes),
  fee: fee.trim(),
  ig: eventIg(event),
  usia: stripLabel(usia ?? '', 'Usia : '),
  domisili: stripLabel(domisili ?? '', 'Domisili : '),
})

/** Nilai tampil untuk tema/biaya kosong. */
export const infoDisplayValue = (value: string): string => (value.trim() ? value.trim() : '-')
