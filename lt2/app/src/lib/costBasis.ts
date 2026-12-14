import type { CostItem, CostQtyBasis, Prize } from '../types'

/**
 * Basis jumlah buku modal (keputusan Owner 2026-12-14: "Rapikan buku
 * modal jadi murni harga satuan").
 *
 * Buku modal adalah daftar HARGA SATUAN. Setiap baris tetap
 * harga satuan × jumlah, tetapi sumber jumlahnya kini eksplisit:
 * - PER_PEMENANG  : otomatis dari slot hadiah tertaut (kategori aktif)
 * - PER_PESERTA   : otomatis dari pembeli paket terkait (Anti Zonk)
 * - SEKALI_EVENT  : selalu 1 (operasional sekali per event)
 * - RENCANA       : diisi Owner (voucher/golden ticket/giveaway/dll)
 *
 * Klasifikasi ini TIDAK mengubah rumus laba: total baris tetap
 * quantity × unitCost (× gram) seperti sebelumnya; yang berubah hanya
 * pengelompokan, label sumber jumlah, dan penguncian edit jumlah
 * otomatis. Data lama tanpa qtyBasis diturunkan dari kategori/tautan.
 */

export const COST_QTY_BASIS_ORDER: CostQtyBasis[] = ['PER_PEMENANG', 'PER_PESERTA', 'SEKALI_EVENT', 'RENCANA']

export const COST_QTY_BASIS_META: Record<CostQtyBasis, { label: string; unitLabel: string; desc: string }> = {
  PER_PEMENANG: {
    label: 'Per pemenang',
    unitLabel: 'per pemenang',
    desc: 'Harga satuan per pemenang — jumlahnya otomatis mengikuti slot kategori hadiahnya, tidak perlu kamu hitung.',
  },
  PER_PESERTA: {
    label: 'Per peserta',
    unitLabel: 'per peserta',
    desc: 'Harga satuan per peserta paketnya — jumlahnya otomatis mengikuti pembeli paket Anti Zonk.',
  },
  SEKALI_EVENT: {
    label: 'Sekali per event',
    unitLabel: 'sekali per event',
    desc: 'Harga satuan sekali keluar untuk satu event — jumlahnya selalu satu.',
  },
  RENCANA: {
    label: 'Jumlah rencana',
    unitLabel: 'per biji',
    desc: 'Harga satuan × jumlah rencana yang kamu tentukan sendiri, misalnya voucher dan golden ticket.',
  },
}

const VALID: CostQtyBasis[] = ['PER_PEMENANG', 'PER_PESERTA', 'SEKALI_EVENT', 'RENCANA']

export const isCostQtyBasis = (v: unknown): v is CostQtyBasis =>
  typeof v === 'string' && (VALID as string[]).includes(v)

/** Turunkan basis jumlah baris lama (tanpa qtyBasis tersimpan).
 *  Aturan jujur, tidak menebak berlebihan:
 *  - Piala Anti Zonk            -> PER_PESERTA
 *  - Voucher / Golden Ticket    -> RENCANA (jumlah klaim rencana)
 *  - tertaut hadiah utama       -> PER_PEMENANG (slot kategori)
 *  - tertaut giveaway           -> RENCANA (mis. tepat 3 piala marmer)
 *  - Operasional                -> SEKALI_EVENT
 *  - sisanya (termasuk Lainnya) -> RENCANA, ditandai perlu dicek bila meragukan */
export const deriveCostQtyBasis = (
  c: Pick<CostItem, 'category' | 'prizeId' | 'qtyBasis'>,
  linkedPrize?: Prize,
): CostQtyBasis => {
  if (isCostQtyBasis(c.qtyBasis)) return c.qtyBasis
  if (c.category === 'PIALA_ANTI_ZONK') return 'PER_PESERTA'
  if (c.category === 'VOUCHER' || c.category === 'GOLDEN_TICKET') return 'RENCANA'
  if (c.prizeId !== undefined && linkedPrize) {
    return linkedPrize.awardGroup === 'GIVEAWAY_LUCKY' ? 'RENCANA' : 'PER_PEMENANG'
  }
  if (c.category === 'OPERASIONAL') return 'SEKALI_EVENT'
  return 'RENCANA'
}

/** Item meragukan yang tidak boleh dihapus/diklasifikasi diam-diam:
 *  kategori Lainnya, atau nama yang menyerupai hadiah tunai
 *  (Harapan/Favorite) / piala yang tidak ada paketnya (Anti Zonk 4 Kaki).
 *  Ditampilkan dengan tanda "perlu dicek Owner". */
export const costNeedsOwnerCheck = (c: Pick<CostItem, 'category' | 'name'>): boolean => {
  const name = c.name.toLowerCase()
  // "Piala Anti Zonk 4 Kaki" varian resmi katalog (Owner 2026-12-14
  // 23:08) — walau baris lama masih berkategori Lainnya sebelum migrasi.
  if (/anti\s*zonk\s*4\s*kaki/.test(name)) return false
  if (c.category === 'LAINNYA') return true
  if (/^(juara\s+)?(harapan|favorite|favourite)$/.test(name.trim())) return true
  return false
}

export interface CostQtyContext {
  /** Slot hadiah tertaut (kategori aktif) untuk PER_PEMENANG. */
  prizeSlots?: number
  /** Pembeli paket terkait untuk PER_PESERTA. */
  packageBuyers?: number
}

/** Jumlah otomatis basis ini (default per event). */
export const automaticCostQty = (basis: CostQtyBasis, c: Pick<CostItem, 'quantity'>, ctx: CostQtyContext = {}): number => {
  if (basis === 'PER_PESERTA') return ctx.packageBuyers ?? 0
  if (basis === 'SEKALI_EVENT') return 1
  if (basis === 'PER_PEMENANG') return ctx.prizeSlots ?? c.quantity
  return c.quantity
}

/** Jumlah efektif yang DITAMPILKAN untuk event ini. Jumlah hidup per
 *  event: Owner boleh menimpa jumlah otomatis (qtyManual) — mis.
 *  Golden Ticket 40 di event ini, 20 di event lain — tanpa mengubah
 *  harga satuan dan tanpa memengaruhi event lain. Untuk PER_PESERTA
 *  tanpa timpaan, jumlah tersimpan hanya penanda 1 dan jumlah
 *  sebenarnya pembeli paket (sama dengan hitungan finance.ts). */
export const effectiveCostQty = (
  basis: CostQtyBasis,
  c: Pick<CostItem, 'quantity' | 'qtyManual'>,
  ctx: CostQtyContext = {},
): number => (c.qtyManual ? c.quantity : automaticCostQty(basis, c, ctx))

/** Total EFEKTIF satu baris yang ditampilkan: jumlah efektif basis
 *  (slot pemenang / pembeli paket / sekali / rencana / timpaan Owner)
 *  × harga satuan (× gram untuk PER_GRAM). Ini satu-satunya total
 *  baris buku modal — footer tab Biaya, laba prakiraan/aktual, dan
 *  laporan WAJIB menjumlah nilai ini, bukan `totalCost`/`quantity`
 *  tersimpan yang bisa basi (mis. quantity sudah 3 slot tetapi
 *  totalCost masih total 2 slot: baris tampil Rp450.000, footer lama
 *  Rp300.000 — selisih live 2026-12-14). */
export const effectiveCostRowTotal = (
  basis: CostQtyBasis,
  c: Pick<CostItem, 'quantity' | 'qtyManual' | 'unitCost' | 'unitBasis' | 'gramsPerUnit'>,
  ctx: CostQtyContext = {},
): number => {
  const qty = effectiveCostQty(basis, c, ctx)
  return c.unitBasis === 'PER_GRAM'
    ? Math.round(qty * (c.gramsPerUnit ?? 1) * c.unitCost)
    : qty * c.unitCost
}

/** Label sumber jumlah satu baris, mis. "otomatis: 3 slot kategori"
 *  atau "diatur untuk event ini (otomatis: 3 slot kategori)". */
export const costQtySourceLabel = (
  basis: CostQtyBasis,
  ctx: CostQtyContext = {},
  qtyManual = false,
): string => {
  const auto = (() => {
    switch (basis) {
      case 'PER_PEMENANG': return `otomatis: ${ctx.prizeSlots ?? 0} slot kategori`
      case 'PER_PESERTA': return `otomatis: ${ctx.packageBuyers ?? 0} peserta paket ini`
      case 'SEKALI_EVENT': return 'sekali per event'
      case 'RENCANA': return 'rencana kamu'
    }
  })()
  return qtyManual && basis !== 'RENCANA' ? `diatur untuk event ini (${auto})` : auto
}

/** Jumlah selalu bisa diatur Owner per event; basis hanya menentukan
 *  default otomatisnya. Harga satuan tidak pernah ikut berubah. */
export const costQtyEditable = (_basis: CostQtyBasis): boolean => true
