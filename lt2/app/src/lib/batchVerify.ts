import type { Registration } from '../types'

/** Hasil satu pendaftaran dari verifikasi massal (server atau lokal). */
export interface BatchVerifyResult {
  registrationId: string
  ok: boolean
  participantNumber?: number
  message: string
}

export interface BatchVerifySummaryItem {
  registrationId: string
  name: string
  participantNumber?: number
  message: string
}

export interface BatchVerifySummary {
  success: BatchVerifySummaryItem[]
  failure: BatchVerifySummaryItem[]
  successCount: number
  failureCount: number
  headline: string
}

/**
 * Ringkas hasil verifikasi massal untuk ditampilkan ke Admin: yang
 * berhasil dan yang gagal (nama + alasan) — kegagalan satu pendaftaran
 * tidak menyembunyikan keberhasilan yang lain.
 */
export function summarizeBatchVerify(
  results: BatchVerifyResult[],
  registrations: Registration[],
): BatchVerifySummary {
  const nameOf = (id: string) =>
    registrations.find((r) => r.id === id)?.childFullName ?? 'Pendaftaran tidak dikenal'
  const success: BatchVerifySummaryItem[] = []
  const failure: BatchVerifySummaryItem[] = []
  for (const r of results) {
    const item: BatchVerifySummaryItem = {
      registrationId: r.registrationId,
      name: nameOf(r.registrationId),
      participantNumber: r.participantNumber,
      message: r.message,
    }
    if (r.ok) success.push(item)
    else failure.push(item)
  }
  return {
    success,
    failure,
    successCount: success.length,
    failureCount: failure.length,
    headline: `${success.length} dari ${results.length} pendaftaran berhasil diproses.`,
  }
}
