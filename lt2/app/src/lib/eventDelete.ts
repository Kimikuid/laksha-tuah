import type { AppState } from '../types'

/**
 * Hapus Event + penyimpanan Telegram (2026-12-13).
 * Server (GAS deleteEventPreview/deleteEventStep) adalah sumber kebenaran
 * hitungan & progres; file ini hanya tipe + helper murni + ringkasan
 * mode lokal (dummy, tanpa Telegram).
 */

export interface EventDeleteCounts {
  registrations: number
  photos: number
  winners: number
  coupons: number
  promos: number
  topics: number
  sharedMessages: number
  summaryTopic: number
  skippedNoMessageId: number
}

export interface EventDeletePreview {
  ok: boolean
  message?: string
  eventId: number
  eventNumber: number
  title: string
  status: string
  confirmPhrase: string
  counts: EventDeleteCounts
  paidRegistrations: number
  dataRows: number
  telegramWork: number
  jobInProgress: boolean
}

export interface EventDeleteStep {
  ok: boolean
  message: string
  done: boolean
  phase: 'telegram' | 'data' | 'done'
  eventId: number
  remaining: number
  telegramRemaining: number
  dataRowsRemaining: number
  topicsDeleted: number
  messagesDeleted: number
  dataRowsDeleted: number
  failures: number
  failuresThisStep: number
  rateLimited: boolean
  skippedNoMessageId: number
  lastError: string
}

/** Frasa konfirmasi ketik — cermin eventDeleteConfirmPhrase_ server. */
export const eventDeleteConfirmPhrase = (eventNumber: number): string =>
  `HAPUS EVENT ${eventNumber}`

/** Konfirmasi cocok? (tidak peka huruf besar/kecil + spasi tepi) */
export const eventDeleteConfirmMatches = (input: string, eventNumber: number): boolean =>
  input.trim().toUpperCase() === eventDeleteConfirmPhrase(eventNumber)

/**
 * Persen progres dari sisa pekerjaan terhadap total awal.
 * Total 0 (event kosong) = 100.
 */
export const eventDeleteProgressPct = (remaining: number, totalWork: number): number => {
  if (totalWork <= 0) return 100
  const done = Math.max(0, totalWork - Math.max(0, remaining))
  return Math.min(100, Math.round((done / totalWork) * 100))
}

/** Baris ringkasan yang akan terhapus (untuk dialog konfirmasi). */
export const eventDeleteSummaryLines = (preview: EventDeletePreview): string[] => {
  const c = preview.counts
  const lines = [
    `${c.registrations} pendaftar (${preview.paidRegistrations} berbayar) dan ${c.photos} foto`,
    `${c.winners} pemenang, ${c.coupons} kupon, ${c.promos} promo khusus event ini`,
    `Penyimpanan Telegram: ${c.topics} topik peserta, ${c.sharedMessages} pesan di topik bersama${c.summaryTopic ? ', topik ringkasan event' : ''}`,
    'Paket, hadiah, metode pembayaran, biaya, pengumuman, FAQ, slide, template, penjurian, upgrade, dan testimoni event ini',
  ]
  if (c.skippedNoMessageId > 0) {
    lines.push(`${c.skippedNoMessageId} foto lama tanpa ID pesan Telegram tidak bisa dihapus otomatis — hapus manual di Telegram bila masih ada`)
  }
  return lines
}

/** Ringkasan mode lokal dari state (tanpa Telegram — data dummy). */
export const localEventDeletePreview = (state: AppState, eventId: number): EventDeletePreview | null => {
  const ev = state.events.find((e) => e.id === eventId)
  if (!ev) return null
  const regs = state.registrations.filter((r) => r.eventId === eventId)
  const photos = regs.reduce((n, r) => n + (r.photos?.length ?? 0), 0)
  const counts: EventDeleteCounts = {
    registrations: regs.length,
    photos,
    winners: state.winners.filter((w) => w.eventId === eventId).length,
    coupons: (state.eventCoupons ?? []).filter((c) => c.eventId === eventId).length,
    promos: state.specialOffers.filter((o) => o.eventId === eventId).length,
    topics: 0,
    sharedMessages: 0,
    summaryTopic: 0,
    skippedNoMessageId: 0,
  }
  return {
    ok: true,
    eventId,
    eventNumber: ev.eventNumber,
    title: ev.title,
    status: ev.status,
    confirmPhrase: eventDeleteConfirmPhrase(ev.eventNumber),
    counts,
    paidRegistrations: regs.filter((r) => r.status !== 'REJECTED' && r.status !== 'PENDING_VERIFY' && (r.finalAmount ?? 0) > 0).length,
    dataRows: 1 + regs.length + photos,
    telegramWork: 0,
    jobInProgress: false,
  }
}
