import type { Category, JudgingMark } from '../types'

/**
 * Penjurian bertahap — logika murni babak seleksi foto.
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

/**
 * Kandidat yang sekaligus GUGUR: bintang kandidat tidak gugur otomatis
 * saat foto dieliminasi (data tidak diubah), jadi UI kandidat wajib
 * menandainya jelas (badge Gugur) dan tidak menawarkan penetapan
 * predikat sebelum foto dikembalikan — aturan yang sama di tab
 * Kandidat, tray Mode Fokus, dan panel banding.
 */
export const judgingIsEliminated = (mark: JudgingMark | undefined): boolean =>
  !!mark?.eliminated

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

/**
 * Label progres babak yang masuk akal di semua keadaan. "Tersisa"
 * berarti belum diputus (alive) — foto yang sudah lolos bukan sisa.
 * Babak yang semua fotonya sudah diputus disebut selesai, bukan
 * "0 foto tersisa dari N" yang membingungkan.
 */
export const judgingRoundLabel = (
  round: number,
  progress: { pool: number; advanced: number; alive: number; eliminated: number },
): string => {
  if (progress.pool === 0) return `Babak ${round} · belum ada foto`
  if (progress.alive === 0) {
    return `Babak ${round} selesai diputus — ${progress.advanced} lolos · ${progress.eliminated} gugur dari ${progress.pool} foto`
  }
  return `Babak ${round} · ${progress.alive} foto tersisa dari ${progress.pool} untuk diputus`
}

/** Antrean Mode Fokus: foto babak `round` yang belum diputus (alive),
 *  urutan pool dipertahankan. Kosong = babak selesai diputus semua. */
export const judgingFocusQueue = <T extends JudgingPhotoRef>(
  photos: T[],
  marks: JudgingMark[],
  round: number,
): T[] => {
  const byPhoto = new Map(marks.map((m) => [m.photoId, m]))
  return photos.filter((p) => judgingPhotoState(byPhoto.get(p.photoId), round) === 'alive')
}

/** Foto kini di Mode Fokus: foto belum-diputus pertama menurut urutan
 *  sesi (urutan bisa berubah karena Lewati). Keputusan Lolos/Gugur
 *  mengeluarkan foto dari antrean, jadi foto berikutnya maju otomatis. */
export const judgingFocusNext = <T extends JudgingPhotoRef>(
  order: string[],
  photos: T[],
  marks: JudgingMark[],
  round: number,
): T | undefined => {
  const queue = new Map(judgingFocusQueue(photos, marks, round).map((p) => [p.photoId, p]))
  for (const id of order) {
    const hit = queue.get(id)
    if (hit) return hit
  }
  // Urutan sesi basi (foto baru masuk) — ambil antrean pertama apa adanya.
  return queue.values().next().value as T | undefined
}

/** Lewati di Mode Fokus: pindahkan foto ke akhir urutan sesi. */
export const judgingFocusSkip = (order: string[], photoId: string): string[] =>
  [...order.filter((id) => id !== photoId), photoId]

/** Progres Mode Fokus untuk label "Babak N · X dari Y diputus". */
export const judgingFocusProgress = (
  photos: JudgingPhotoRef[],
  marks: JudgingMark[],
  round: number,
): { decided: number; total: number; remaining: number } => {
  const p = judgingRoundProgress(photos, marks, round)
  return { decided: p.advanced + p.eliminated, total: p.pool, remaining: p.alive }
}

/** Ambang geser Mode Fokus (px): kanan = Lolos, kiri = Gugur. */
export const JUDGING_SWIPE_THRESHOLD = 90
export const judgingSwipeDecision = (
  dx: number,
  threshold = JUDGING_SWIPE_THRESHOLD,
): 'advance' | 'eliminate' | null => {
  if (dx >= threshold) return 'advance'
  if (dx <= -threshold) return 'eliminate'
  return null
}

export type JudgingGridFilter = 'all' | 'pending' | 'advanced' | 'eliminated' | 'candidate'

/** Filter cepat grid seleksi bertahap per keadaan foto di babak yang dilihat. */
export const judgingGridFilter = <T extends JudgingPhotoRef>(
  photos: T[],
  marks: JudgingMark[],
  round: number,
  filter: JudgingGridFilter,
  candidateIds: Set<string>,
): T[] => {
  if (filter === 'all') return photos
  if (filter === 'candidate') return photos.filter((p) => candidateIds.has(p.photoId))
  const byPhoto = new Map(marks.map((m) => [m.photoId, m]))
  const want: JudgingPhotoState = filter === 'pending' ? 'alive' : filter
  return photos.filter((p) => judgingPhotoState(byPhoto.get(p.photoId), round) === want)
}

/** Info membantu keputusan: foto ke-berapa milik peserta ini di pool
 *  babak, dan berapa foto saudaranya yang sudah lolos dari babak ini
 *  (peringatan dini sebelum batas lunak foto ketiga). */
export const judgingParticipantPhotoInfo = (
  photos: JudgingPhotoRef[],
  marks: JudgingMark[],
  round: number,
  photoId: string,
): { index: number; total: number; advancedSiblings: number } => {
  const pool = judgingRoundPool(photos, marks, round)
  const self = pool.find((p) => p.photoId === photoId)
  if (!self) return { index: 0, total: 0, advancedSiblings: 0 }
  const siblings = pool.filter((p) => p.registrationId === self.registrationId)
  return {
    index: siblings.findIndex((p) => p.photoId === photoId) + 1,
    total: siblings.length,
    advancedSiblings: judgingAdvancedCount(photos, marks, round, self.registrationId),
  }
}

/** Tumpukan urungkan bertingkat, dibatasi supaya sesi panjang tidak
 *  menumpuk tanpa akhir. */
export const JUDGING_UNDO_LIMIT = 30
export const judgingUndoPush = <T,>(stack: T[], entry: T, limit = JUDGING_UNDO_LIMIT): T[] =>
  [...stack, entry].slice(-limit)
export const judgingUndoPop = <T,>(stack: T[]): { entry: T | undefined; stack: T[] } => ({
  entry: stack[stack.length - 1],
  stack: stack.slice(0, -1),
})

export interface JudgingPredicateSlot {
  prizeId: number
  title: string
  /** Judul tampil dengan pembeda bila ada hadiah bernama sama
   *  (prizeDisplayTitle dari utils, disuntik pemanggil) — title polos
   *  tetap dipakai sebagai awardTitle tersimpan. */
  displayTitle: string
  category: Category
}

/** Slot predikat utama yang masih kosong untuk satu kategori: hadiah
 *  utama yang berlaku untuk kategori itu dan belum ada pemenangnya
 *  (awardTitle sama + categoryScope kategori itu). */
export const judgingEmptyPredicateSlots = (
  prizes: { id: number; title: string; categoryScope: Category | 'ALL'; categories?: string; prizeType?: string }[],
  winners: { awardTitle: string; categoryScope: Category | 'ALL'; prizeId?: number | string | null }[],
  category: Category,
  displayTitleFor?: (prize: { id: number; title: string; categoryScope: Category | 'ALL'; categories?: string; prizeType?: string }) => string,
): JudgingPredicateSlot[] => {
  const eligible = prizes
    .filter((p) => p.prizeType !== 'GOLDEN_TICKET' && p.prizeType !== 'VOUCHER')
    .filter((p) => {
      const chosen = String(p.categories ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean)
      if (chosen.length) return chosen.includes(category)
      return p.categoryScope === 'ALL' || p.categoryScope === category
    })
  // Dua hadiah bernama sama (mis. dua "Juara Umum") adalah DUA slot:
  // satu pemenang hanya mengisi satu slot, bukan menghapus keduanya.
  // Pemenang ber-prizeId mengisi slot hadiah itu; pemenang tanpa
  // prizeId mengisi slot bernama sama berikutnya menurut urutan.
  const filledPrizeIds = new Set(winners.filter((w) => w.categoryScope === category).map((w) => w.prizeId).filter((x) => x != null).map(String))
  const unlinkedByTitle = new Map<string, number>()
  for (const w of winners) {
    if (w.categoryScope !== category || w.prizeId != null) continue
    const key = w.awardTitle.trim().toLowerCase()
    unlinkedByTitle.set(key, (unlinkedByTitle.get(key) ?? 0) + 1)
  }
  const empty = eligible.filter((p) => {
    if (filledPrizeIds.has(String(p.id))) return false
    const key = p.title.trim().toLowerCase()
    const unlinked = unlinkedByTitle.get(key) ?? 0
    if (unlinked > 0) { unlinkedByTitle.set(key, unlinked - 1); return false }
    return true
  })
  const titleCounts = new Map<string, number>()
  for (const p of empty) titleCounts.set(p.title.trim().toLowerCase(), (titleCounts.get(p.title.trim().toLowerCase()) ?? 0) + 1)
  const seen = new Map<string, number>()
  return empty.map((p) => {
    const key = p.title.trim().toLowerCase()
    const nth = (seen.get(key) ?? 0) + 1
    seen.set(key, nth)
    const base = displayTitleFor ? displayTitleFor(p) : p.title
    // Pembeda terakhir bila judul tampil masih persis sama antar slot.
    const displayTitle = (titleCounts.get(key) ?? 0) > 1 && base === p.title ? `${p.title} (${nth})` : base
    return { prizeId: p.id, title: p.title, displayTitle, category }
  })
}

/** Kategori yang tampil di penjurian satu event: kategori AKTIF ditambah
 *  kategori yang sudah punya peserta terverifikasi atau pemenang —
 *  kategori yang dimatikan sesudah ada pesertanya tetap bisa dinilai
 *  dan diumumkan (saklar hanya memblokir pendaftaran baru). */
export const judgingCategories = (
  enabled: readonly Category[],
  registrations: { category: Category }[],
  winners: { categoryScope: Category | 'ALL' }[],
): Category[] => {
  const present = new Set<Category>(enabled)
  for (const r of registrations) present.add(r.category)
  for (const w of winners) if (w.categoryScope !== 'ALL') present.add(w.categoryScope)
  return (['BABY', 'KIDS', 'OPEN'] as Category[]).filter((c) => present.has(c))
}
