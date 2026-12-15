// Nomor event adalah identitas asli event (keputusan user 2026-12-15):
// judul TIDAK diketik bebas — sistem menyusunnya dari nomor event, jadi
// judul dan nomor tidak pernah bisa beda. Tema tetap bebas diganti Owner.
// Satu-satunya pengecualian: penanda TEST pada event uji dipertahankan
// (isTestEventTitle di utils membaca kata TEST dari judul).
export function canonicalEventTitle(eventNumber: number, existingTitle?: string): string {
  const base = `Laksha Tuah Photo Contest Event Ke-${eventNumber}`
  return existingTitle && /\bTEST\b/i.test(existingTitle) ? `${base} — TEST (Data Dummy)` : base
}

/** Nomor event berikutnya: nomor terbesar + 1 (bukan jumlah event + 1,
 *  karena nomor boleh melompat — mis. event resmi langsung Ke-4). */
export function nextEventNumber(events: { eventNumber: number }[]): number {
  return events.reduce((max, e) => Math.max(max, e.eventNumber || 0), 0) + 1
}

/** Event lain yang sudah memakai nomor ini (null bila bebas). */
export function eventNumberConflict<T extends { id: number; eventNumber: number }>(
  events: T[], eventNumber: number, excludeId?: number,
): T | null {
  return events.find((e) => e.eventNumber === eventNumber && e.id !== excludeId) ?? null
}

export function isValidEventNumber(n: unknown): boolean {
  return Number.isInteger(n) && (n as number) >= 1
}
