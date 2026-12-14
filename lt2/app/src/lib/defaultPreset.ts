import type { Category, CostItem, FaqItem, PaymentMethodItem, Prize } from '../types'
import { makeCatalogPackages, makeCostItems, makeFaqItems, makePackages, makePrizes, makeTemplates } from '../data/seed'
import { CRITERIA, OFFICIAL_IG, OFFICIAL_WA, REQUIREMENTS } from './utils'

/**
 * DEFAULT PRESET Laksha Tuah (keputusan Owner 2026-12-14): install baru
 * TIDAK membuat event; begitu Owner membuat event pertama (atau event
 * baru tanpa duplikat), preset ini terpasang utuh ke event itu. Owner
 * tinggal mengecek, menambah, atau mengurangi — tidak mengisi dari nol.
 * Cermin GAS: DEFAULT_PRESET_ + applyDefaultPreset_ di Code.gs.
 * Event yang sudah ada TIDAK pernah ditimpa preset ini.
 */
export const DEFAULT_ENABLED_CATEGORIES: Category[] = ['BABY', 'KIDS', 'OPEN']
export const DEFAULT_DESCRIPTION = 'Lomba foto Laksha Tuah Photo Contest — tema bebas, untuk semua usia.'
export const DEFAULT_GIVEAWAY_TITLE = 'Giveaway 3 Piala Marmer'
export const DEFAULT_PAYMENT_INFO = 'Pilih QRIS, DANA, atau transfer BNI a.n. Laksha Tuah, lalu unggah bukti bayar di langkah pembayaran.'
export const DEFAULT_TERMS = REQUIREMENTS.map((t) =>
  t.replace('Anak berusia 0–13 tahun', 'Peserta dari semua usia (Baby, Kids, dan Open 14+)'))
export const DEFAULT_CRITERIA = CRITERIA
export const DEFAULT_CONTACTS = { wa: OFFICIAL_WA, ig: OFFICIAL_IG }

/** QRIS relatif terhadap repo yang menyajikan webapp — ikut pindah saat
 *  install di GitHub resmi lakshatuah, tidak mengunci ke kimikuid. */
export const DEFAULT_QRIS_IMAGE_KEY = 'qris/qris-1797125209888.jpg'

export const makeDefaultPaymentMethods = (eventId: number, baseId: number): PaymentMethodItem[] => [
  { id: baseId + 1, eventId, methodType: 'QRIS', label: 'QRIS Laksha Tuah', detail: '', accountName: 'Laksha Tuah', qrisImageKey: DEFAULT_QRIS_IMAGE_KEY, isActive: true, sortOrder: 1, usageCount: 0 },
  { id: baseId + 2, eventId, methodType: 'EWALLET', label: 'DANA', detail: '0895324577770', accountName: 'Laksha Tuah', isActive: true, sortOrder: 2, usageCount: 0 },
  { id: baseId + 3, eventId, methodType: 'TRANSFER', label: 'BNI', detail: '2145523986', accountName: 'Laksha Tuah', isActive: true, sortOrder: 3, usageCount: 0 },
]

export interface DefaultPreset {
  packages: ReturnType<typeof makePackages>
  catalogPackages: ReturnType<typeof makeCatalogPackages>
  prizes: Prize[]
  costItems: CostItem[]
  faqItems: FaqItem[]
  templates: ReturnType<typeof makeTemplates>
  paymentMethods: PaymentMethodItem[]
}

/** Preset utuh untuk satu event baru. Harga buku modal Rp 0 (Owner
 *  mengisi harga sebenarnya); qty piala mengikuti kategori aktif. */
export const makeDefaultPreset = (eventId: number, paymentBaseId = 0): DefaultPreset => {
  const prizes = makePrizes(eventId)
  const costItems = makeCostItems(eventId, prizes, DEFAULT_ENABLED_CATEGORIES.length)
  for (const p of prizes) {
    const linked = costItems.filter((c) => c.prizeId === p.id)
    p.linkedCostCount = linked.length
    p.linkedCostTotal = linked.reduce((sum, c) => sum + c.totalCost, 0)
  }
  return {
    packages: makePackages(eventId, eventId * 100),
    catalogPackages: makeCatalogPackages(eventId),
    prizes,
    costItems,
    faqItems: makeFaqItems(eventId),
    templates: makeTemplates(eventId),
    paymentMethods: makeDefaultPaymentMethods(eventId, paymentBaseId),
  }
}
