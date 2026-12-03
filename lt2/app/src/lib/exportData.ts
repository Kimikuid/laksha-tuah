import type { AppState } from '../types'
import { buildFinance, costItemTotal } from './finance'

export type ExportSection = 'registrations' | 'winners' | 'costs' | 'finance'

const csvCell = (v: string | number | undefined | null): string =>
  `"${String(v ?? '').replace(/"/g, '""')}"`

const toCsv = (header: string[], rows: (string | number | undefined | null)[][]): string =>
  [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')

/** CSV per seksi (pendaftaran / pemenang / buku biaya / keuangan). */
export const buildSectionCsv = (state: AppState, section: ExportSection, eventId = 0): { filename: string; content: string } => {
  const suffix = eventId ? `event-${eventId}` : 'semua-event'
  if (section === 'registrations') {
    const rows = state.registrations.filter((r) => !eventId || r.eventId === eventId)
    return {
      filename: `pendaftaran-${suffix}.csv`,
      content: toCsv(
        ['Nama Anak', 'Nama Kembar', 'Nomor', 'Status', 'Kategori', 'Usia', 'Domisili', 'Instagram', 'WhatsApp', 'Paket', 'Harga Awal', 'Diskon', 'Total', 'Metode Bayar', 'Like', 'Komentar', 'Tanggal Daftar'],
        rows.map((r) => {
          const event = state.events.find((e) => e.id === r.eventId)
          const pkg = event?.packages.find((p) => p.id === r.packageId)
          return [r.childFullName, r.isTwin ? r.twinName ?? '' : '', r.participantNumber ?? '', r.status, r.category, r.ageDisplay, r.domicile, r.instagramHandle, r.whatsappNumber, pkg?.packageName ?? '', r.originalAmount, r.discountAmount, r.finalAmount, r.paymentMethodLabel ?? r.paymentMethod ?? '', r.likes ?? 0, r.comments ?? 0, r.createdAt.slice(0, 10)]
        }),
      ),
    }
  }
  if (section === 'winners') {
    const rows = state.winners.filter((w) => !eventId || w.eventId === eventId)
    return {
      filename: `pemenang-${suffix}.csv`,
      content: toCsv(
        ['Predikat', 'Nama Anak', 'Kategori', 'Hadiah Tunai', 'Status Pengiriman', 'No. Resi', 'Alamat Pengiriman', 'Rekening'],
        rows.map((w) => {
          const reg = state.registrations.find((r) => r.id === w.registrationId)
          return [w.awardTitle, reg?.childFullName ?? '', w.categoryScope, w.cashPrize, w.fulfillmentStatus, w.trackingNumber, w.shippingAddress.replace(/\n/g, '; '), w.paymentAccount]
        }),
      ),
    }
  }
  if (section === 'costs') {
    const rows = (state.costItems ?? []).filter((c) => !eventId || c.eventId === eventId)
    return {
      filename: `buku-biaya-${suffix}.csv`,
      // OM-4 (bagian CSV emas saja): Total memakai costItemTotal (PER_GRAM =
      // quantity × gram × harga/gram), + kolom Basis & Gram per Unit —
      // sama seperti ekspor "Keuangan & Buku Biaya" di Ekspor.tsx.
      // Seksi 'finance' di bawah TIDAK diubah (definisi laba DITUNDA).
      content: toCsv(
        ['Nama Biaya', 'Kategori', 'Jumlah', 'Harga Satuan', 'Basis', 'Gram per Unit', 'Total', 'Status', 'Hadiah Terkait'],
        rows.map((c) => {
          const prize = (state.prizes ?? []).find((p) => p.id === c.prizeId)
          return [c.name, c.category, c.quantity, c.unitCost, c.unitBasis ?? 'PER_UNIT', c.gramsPerUnit ?? '', costItemTotal(c), c.status, prize?.title ?? (prize as any)?.name ?? '']
        }),
      ),
    }
  }
  const f = buildFinance(state, eventId)
  return {
    filename: `keuangan-${suffix}.csv`,
    content: toCsv(
      ['Keterangan', 'Nilai'],
      [
        ['Mode laporan', f.mode],
        ['Omzet kotor', f.gross],
        ['Diskon kupon', f.discount],
        ['Omzet bersih', f.net],
        ['Biaya buku biaya (tanpa Voucher/Golden Ticket)', f.costItemsTotal],
        ['Hadiah tunai (hanya bila ada pemenang)', f.prizeCash],
        ['Total biaya', f.totalCosts],
        ['Laba/rugi', f.profit],
        ['Verdict', f.verdict],
        ['Margin (%)', f.margin],
        ['Rata-rata order', f.avgOrder],
        ['Break-even (pendaftar)', f.breakEvenRegistrations],
        ['Pendaftar disetujui', f.approved.length],
        ['Pendaftar menunggu', f.pending.length],
        ['Nilai menunggu', f.pendingValue],
      ],
    ),
  }
}

/** Backup JSON lengkap (seluruh AppState) untuk halaman Akun & Audit. */
export const buildBackupJson = (state: AppState): { filename: string; content: string } => ({
  filename: `laksha-backup-${new Date().toISOString().slice(0, 10)}.json`,
  content: JSON.stringify({ exportedAt: new Date().toISOString(), schemaVersion: state.schemaVersion ?? 4, state }, null, 2),
})
