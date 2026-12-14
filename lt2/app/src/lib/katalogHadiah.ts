import type { CostItem } from '../types'

/**
 * KATALOG HADIAH (keputusan Owner 2026-12-14 21:37 WIB):
 * "kenapa gak langsung aja buku modal nya itu simple adalah seluruh
 * katalog hadiah dengan Harga modal nya, kan ada piala, golden
 * ticket, voucher, uang tunai, piala ada varian nya, antizonk 1 kaki
 * dll. Nanti pas aku buat event kan aku menentukan hadiah event nya,
 * misal aku setting best of the best piala nya yang mana, uang
 * tunai nya berapa dll kan"
 *
 * Jadi buku modal = katalog datar seluruh jenis hadiah + harga modal
 * per biji. TIDAK ada kelompok per pemenang/per peserta/jumlah
 * rencana di tampilan Owner — pengelompokan hanya per JENIS hadiah.
 * Pilihan varian + uang tunai + jumlah tiket/voucher ditentukan di
 * form hadiah event (menu Hadiah), tersimpan per event lewat tautan
 * CostItem.prizeId + Prize.cashAmount yang sudah ada. Basis jumlah
 * internal (costBasis.ts) tetap dipakai hitungan keuangan di balik
 * layar supaya angka tidak berubah, tapi tidak membebani UI.
 */

export type KatalogKind = 'PIALA' | 'TIKET_VOUCHER' | 'PIAGAM' | 'LAINNYA'

export const KATALOG_KIND_ORDER: KatalogKind[] = ['PIALA', 'TIKET_VOUCHER', 'PIAGAM', 'LAINNYA']

export const KATALOG_KIND_META: Record<KatalogKind, { label: string; desc: string }> = {
  PIALA: { label: 'Piala', desc: 'Semua varian piala — 1 kaki, 2 kaki, 4 kaki, marmer, Anti Zonk, dan varian lain yang kamu tambah.' },
  TIKET_VOUCHER: { label: 'Golden Ticket & Voucher', desc: 'Harga modalnya = nilai hadiah/potongan per klaim. Berapa biji untuk event ini diatur di menu Hadiah.' },
  PIAGAM: { label: 'Piagam', desc: 'Piagam fisik dan e-piagam/sertifikat.' },
  LAINNYA: { label: 'Lainnya', desc: 'Medali, emas, operasional, dan hadiah lain di luar katalog di atas.' },
}

/** Jenis katalog satu baris, dari kategori biayanya. */
export const katalogKindOf = (c: Pick<CostItem, 'category'>): KatalogKind => {
  if (c.category === 'PIALA' || c.category === 'PIALA_ANTI_ZONK') return 'PIALA'
  if (c.category === 'VOUCHER' || c.category === 'GOLDEN_TICKET') return 'TIKET_VOUCHER'
  if (c.category === 'SERTIFIKAT') return 'PIAGAM'
  return 'LAINNYA'
}

/** Kelompok katalog datar per jenis, urutan tetap, kelompok kosong dibuang. */
export const katalogGroups = (items: CostItem[]): { kind: KatalogKind; items: CostItem[] }[] =>
  KATALOG_KIND_ORDER
    .map((kind) => ({ kind, items: items.filter((c) => katalogKindOf(c) === kind) }))
    .filter((g) => g.items.length > 0)

/** Varian piala yang bisa dipilih di form hadiah event. */
export const katalogPiala = (items: CostItem[], eventId: number): CostItem[] =>
  items.filter((c) => Number(c.eventId) === Number(eventId) && katalogKindOf(c) === 'PIALA')

/** Nama varian bersih untuk teks piala hadiah: buang awalan nama
 *  predikat lama ("Piala Best of the Best (4 Kaki)" -> "Piala 4 Kaki",
 *  "Giveaway 3 Piala Marmer" -> "Piala Marmer"). Nama yang sudah
 *  berupa varian dibiarkan apa adanya. */
export const katalogVariantName = (name: string): string => {
  const paren = name.match(/piala[^()]*\(([^)]+)\)/i)
  if (paren) return `Piala ${paren[1].trim()}`
  const marmer = name.match(/piala\s+marmer/i)
  if (marmer && !/^piala\s+marmer$/i.test(name.trim())) return 'Piala Marmer'
  return name.trim()
}
