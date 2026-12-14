import type { AppState } from '../types'
import { buildFinance, effectiveCostItemQty, effectiveCostItemTotal } from './finance'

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
      // Jumlah & Total efektif basis (sama dengan tab Biaya & laba),
      // + kolom Basis & Gram per Unit —
      // sama seperti ekspor "Keuangan & Buku Biaya" di Ekspor.tsx.
      // Seksi 'finance' di bawah memakai definisi laba tunggal OC-6.
      content: toCsv(
        ['Nama Biaya', 'Kategori', 'Jumlah', 'Harga Satuan', 'Basis', 'Gram per Unit', 'Total', 'Status', 'Hadiah Terkait'],
        rows.map((c) => {
          const prize = (state.prizes ?? []).find((p) => p.id === c.prizeId)
          return [c.name, c.category, effectiveCostItemQty(state, c), c.unitCost, c.unitBasis ?? 'PER_UNIT', c.gramsPerUnit ?? '', effectiveCostItemTotal(state, c), c.status, prize?.title ?? (prize as any)?.name ?? '']
        }),
      ),
    }
  }
  const f = buildFinance(state, eventId)
  // OC-6: seksi keuangan memakai definisi laba TUNGGAL yang sama dengan
  // server (buildFinance_) dan halaman Keuangan — pemasukan KOTOR,
  // biaya kupon REDEEMED sebagai baris hadiah, hadiah tunai per baris
  // Winner, laba prakiraan/aktual. Field deprecated (profit/prizeCash/
  // margin/breakEvenRegistrations) tidak lagi diekspor.
  return {
    filename: `keuangan-${suffix}.csv`,
    content: toCsv(
      ['Keterangan', 'Nilai'],
      [
        ['Mode laporan', f.mode],
        ['Pendapatan kotor (Σ harga paket pendaftar belum ditolak)', f.grossIncome],
        ['Biaya kupon REDEEMED (GT = harga paket penuh, Voucher = diskon)', f.couponCost],
        ['Pendapatan setelah biaya kupon', f.netIncome],
        ['Hadiah tunai (per baris Winner)', f.cashPrizes],
        ['Total nilai hadiah (tunai + kupon)', f.totalPrizeValue],
        ['Biaya barang prakiraan (tanpa Voucher/Golden Ticket)', f.goodsCostForecast],
        ['Biaya barang aktual (tanpa Voucher/Golden Ticket)', f.goodsCostActual],
        ['Laba/rugi prakiraan', f.profitForecast],
        ['Laba/rugi aktual', f.profitActual],
        ['Margin prakiraan (%)', f.marginForecast],
        ['Verdict', f.verdict],
        ['Omzet bersih disetujui (untuk rincian paket/metode)', f.net],
        ['Diskon kupon pendaftar disetujui', f.discount],
        ['Rata-rata order disetujui', f.avgOrder],
        ['Pendaftar dihitung (belum ditolak)', f.counted.length],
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
