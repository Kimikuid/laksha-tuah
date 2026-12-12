import type { Category, JudgingMark } from '../types'

/**
 * Penjurian bertahap (funnel) — logika murni babak seleksi foto.
 *
 * Model tanda per foto (JudgingMark, tersimpan server):
 * - `round` = babak tempat foto kini berada. Lolos dari babak N berarti
 *   round menjadi N+1; mengembalikan foto yang sudah lolos berarti
 *   round turun lagi ke N.
 * - `eliminated` = gugur di babak `round` (bisa dikembalikan).
 * - `isCandidate` = ditandai kandidat juara, kapan saja di babak mana pun.
 * - Foto tanpa tanda = masih hidup di Babak 1.
 */

export interface JudgingPhotoRef {
  photoId: string
  registrationId: string
}

export type JudgingPhotoState = 'alive' | 'advanced' | 'eliminated' | 'pending'

/** Keadaan satu foto saat melihat babak `round`. */
export const judgingPhotoState = (
  mark: JudgingMark | undefined,
  round: number,
): JudgingPhotoState => {
  if (!mark) return round <= 1 ? 'alive' : 'pending'
  if (mark.round > round) return 'advanced'
  if (mark.round < round) return 'pending'
  return mark.eliminated ? 'eliminated' : 'alive'
}

/** Foto yang tampil di babak `round`: yang hidup, sudah lolos dari
 *  babak itu, atau gugur di babak itu (supaya bisa dikembalikan).
 *  Foto yang belum mencapai babak itu tidak tampil. */
export const judgingRoundPool = <T extends JudgingPhotoRef>(
  photos: T[],
  marks: JudgingMark[],
  round: number,
): T[] => {
  const byPhoto = new Map(marks.map((m) => [m.photoId, m]))
  return photos.filter((p) => judgingPhotoState(byPhoto.get(p.photoId), round) !== 'pending')
}

/** Berapa foto peserta ini yang sudah lolos DARI babak `round`. */
export const judgingAdvancedCount = (
  photos: JudgingPhotoRef[],
  marks: JudgingMark[],
  round: number,
  registrationId: string,
): number => {
  const byPhoto = new Map(marks.map((m) => [m.photoId, m]))
  return photos.filter((p) =>
    p.registrationId === registrationId &&
    judgingPhotoState(byPhoto.get(p.photoId), round) === 'advanced',
  ).length
}

/** Batas lunak 2 foto per peserta per babak: meloloskan foto ketiga
 *  memunculkan peringatan konfirmasi, tetap boleh lanjut. */
export const JUDGING_SOFT_LIMIT = 2
export const judgingNeedsSoftLimitWarning = (
  photos: JudgingPhotoRef[],
  marks: JudgingMark[],
  round: number,
  registrationId: string,
  photoId: string,
): boolean => {
  const byPhoto = new Map(marks.map((m) => [m.photoId, m]))
  if (judgingPhotoState(byPhoto.get(photoId), round) === 'advanced') return false
  return judgingAdvancedCount(photos, marks, round, registrationId) >= JUDGING_SOFT_LIMIT
}

/** Babak berjalan satu kategori = babak tertinggi yang sudah dicapai
 *  foto mana pun di kategori itu (minimal 1). */
export const judgingCurrentRound = (marks: JudgingMark[], category: Category): number =>
  marks
    .filter((m) => m.category === category)
    .reduce((max, m) => Math.max(max, m.round), 1)

/** Foto kandidat juara (bertanda bintang), urutan pool dipertahankan. */
export const judgingCandidates = <T extends JudgingPhotoRef>(
  photos: T[],
  marks: JudgingMark[],
): T[] => {
  const candidateIds = new Set(marks.filter((m) => m.isCandidate).map((m) => m.photoId))
  return photos.filter((p) => candidateIds.has(p.photoId))
}

/** Ringkasan progres satu babak untuk label "Babak N · X foto tersisa dari Y". */
export const judgingRoundProgress = (
  photos: JudgingPhotoRef[],
  marks: JudgingMark[],
  round: number,
): { pool: number; advanced: number; alive: number; eliminated: number } => {
  const byPhoto = new Map(marks.map((m) => [m.photoId, m]))
  let advanced = 0
  let alive = 0
  let eliminated = 0
  for (const p of photos) {
    const st = judgingPhotoState(byPhoto.get(p.photoId), round)
    if (st === 'advanced') advanced += 1
    else if (st === 'alive') alive += 1
    else if (st === 'eliminated') eliminated += 1
  }
  return { pool: advanced + alive + eliminated, advanced, alive, eliminated }
}
