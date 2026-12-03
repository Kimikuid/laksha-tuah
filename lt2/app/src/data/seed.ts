import type {
  AppState, CatalogPackage, ContestEvent, CostItem, Coupon, EventPackage, EventTemplate, FaqItem, LayoutConfig,
  Prize, Registration, RegistrationPhoto, StaffUser, TemplateType, TextKey, Winner,
} from '../types'
import { classifyAge, defaultHomeConfig, uid } from '../lib/utils'

const svgPhoto = (bg: string, label: string, accent = '#fb9a26') =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${bg}"/><stop offset="1" stop-color="#0f172a"/></linearGradient></defs><rect width="600" height="750" fill="url(#g)"/><circle cx="300" cy="300" r="120" fill="${accent}" opacity="0.85"/><circle cx="262" cy="285" r="13" fill="#fff"/><circle cx="338" cy="285" r="13" fill="#fff"/><path d="M255 335 Q300 380 345 335" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round"/><text x="300" y="520" font-family="Arial" font-size="48" fill="#fff" text-anchor="middle" font-weight="bold">${label}</text><text x="300" y="570" font-family="Arial" font-size="24" fill="#fff" text-anchor="middle" opacity="0.8">Laksha Tuah Photo Contest</text></svg>`,
  )}`

const text = (
  id: string, key: TextKey, x: number, y: number, width: number, fontSize: number,
  align: 'left' | 'center' | 'right' = 'center', color = '#ffffff', bold = true,
) => ({
  id, key, x, y, width, fontSize, align, color, bold,
  fontFamily: 'Georgia', strokeColor: '#0f172a', strokeWidth: 3,
})

const defaultLayout = (type: TemplateType): LayoutConfig => {
  if (type.startsWith('GRID_20')) {
    return {
      photoBox: { x: 5, y: 12, width: 90, height: 80, shape: 'RECT' },
      gridArea: { x: 5, y: 12, width: 90, height: 80, shape: 'RECT' },
      texts: [text('t_theme', 'tema_event', 5, 3, 90, 5), text('t_title', 'predikat_juara', 5, 94, 90, 4)],
    }
  }
  if (type === 'E_CERTIFICATE') {
    return {
      photoBox: { x: 38, y: 30, width: 24, height: 30, shape: 'ARCH' },
      texts: [
        text('t_title', 'predikat_juara', 10, 10, 80, 6),
        text('t_name', 'nama_anak', 10, 66, 80, 7),
        text('t_cat', 'kategori', 10, 74, 80, 4),
        text('t_theme', 'tema_event', 10, 82, 80, 3.5),
      ],
    }
  }
  if (type.startsWith('TROPHY_STICKER')) {
    return {
      photoBox: { x: 50, y: 42, width: 30, height: 38, shape: 'ARCH' },
      texts: [
        text('t_title', 'predikat_juara', 5, 12, 90, 7),
        text('t_name', 'nama_anak', 5, 30, 90, 6),
        text('t_num', 'nomor_peserta', 5, 84, 90, 5),
      ],
    }
  }
  return {
    photoBox: { x: 14, y: 12, width: 72, height: 66, shape: 'ARCH' },
    texts: [
      text('t_name', 'nama_anak', 8, 81, 84, 6),
      text('t_num', 'nomor_peserta', 8, 88, 42, 4, 'left'),
      text('t_cat', 'kategori', 50, 88, 42, 4, 'right'),
      text('t_theme', 'tema_event', 8, 94, 84, 3),
    ],
  }
}

const TEMPLATE_TYPES: TemplateType[] = [
  'PARTICIPANT_FRAME', 'WINNER_SINGLE_FRAME', 'GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER',
  'E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS',
]

const dims: Record<TemplateType, [number, number]> = {
  PARTICIPANT_FRAME: [1080, 1350],
  WINNER_SINGLE_FRAME: [1080, 1350],
  GRID_20_GOLDEN_TICKET: [1080, 1350],
  GRID_20_VOUCHER: [1080, 1350],
  E_CERTIFICATE: [2480, 3508],
  TROPHY_STICKER_1_LEG: [1200, 1600],
  TROPHY_STICKER_2_LEGS: [2400, 1200],
  TROPHY_STICKER_4_LEGS: [3600, 1200],
}

export const makeTemplates = (eventId: number): EventTemplate[] =>
  TEMPLATE_TYPES.map((type) => ({
    id: uid('tpl'),
    eventId,
    templateType: type,
    canvasWidth: dims[type][0],
    canvasHeight: dims[type][1],
    layoutConfig: defaultLayout(type),
    updatedAt: new Date().toISOString(),
  }))

export const makePackages = (eventId: number, base: number): EventPackage[] => [
  { id: base + 1, eventId, packageCode: 'REG_1', packageName: 'Reguler 1 Foto', photoQuota: 1, price: 20000, includesTrophy: false },
  { id: base + 2, eventId, packageCode: 'REG_3', packageName: 'Reguler 3 Foto', photoQuota: 3, price: 30000, includesTrophy: false },
  { id: base + 3, eventId, packageCode: 'REG_6', packageName: 'Reguler 6 Foto', photoQuota: 6, price: 50000, includesTrophy: false },
  { id: base + 4, eventId, packageCode: 'ANTI_ZONK_1LEG', packageName: 'Anti Zonk 10 Foto + Piala 1 Kaki', photoQuota: 10, price: 100000, includesTrophy: true, trophyType: '1_LEG' },
  { id: base + 5, eventId, packageCode: 'ANTI_ZONK_2LEGS', packageName: 'Anti Zonk 10 Foto + Piala 2 Kaki', photoQuota: 10, price: 185000, includesTrophy: true, trophyType: '2_LEGS' },
]

/** Paket katalog kaya (CatalogPackage) — cermin makePackages dengan benefit/ikon/grup. */
export const makeCatalogPackages = (eventId: number): CatalogPackage[] => [
  { id: `cat-${eventId}-REG_1`, eventId, name: 'Reguler 1 Foto', price: 20000, photoQuota: 1, group: 'Reguler', benefits: ['1 foto peserta', 'Dinilai juri', 'E-sertifikat'], sortOrder: 1, active: true, icon: null },
  { id: `cat-${eventId}-REG_3`, eventId, name: 'Reguler 3 Foto', price: 30000, photoQuota: 3, group: 'Reguler', benefits: ['3 foto peserta', 'Dinilai juri', 'E-sertifikat'], sortOrder: 2, featured: true, active: true, icon: null },
  { id: `cat-${eventId}-REG_6`, eventId, name: 'Reguler 6 Foto', price: 50000, photoQuota: 6, group: 'Reguler', benefits: ['6 foto peserta', 'Dinilai juri', 'E-sertifikat'], sortOrder: 3, active: true, icon: null },
  { id: `cat-${eventId}-ANTI_ZONK_1LEG`, eventId, name: 'Anti Zonk 10 Foto + Piala 1 Kaki', price: 100000, photoQuota: 10, group: 'Promo Anti Zonk', trophyText: 'Piala 1 Kaki', benefits: ['10 foto peserta', 'Piala 1 Kaki', 'Free Ongkir Pulau Jawa', 'E-sertifikat'], sortOrder: 4, active: true, icon: null },
  { id: `cat-${eventId}-ANTI_ZONK_2LEGS`, eventId, name: 'Anti Zonk 10 Foto + Piala 2 Kaki', price: 185000, photoQuota: 10, group: 'Promo Anti Zonk', trophyText: 'Piala 2 Kaki', benefits: ['10 foto peserta', 'Piala 2 Kaki', 'Free Ongkir Pulau Jawa', 'E-sertifikat'], sortOrder: 5, active: true, icon: null },
]

/** 6 hadiah SOP (MAIN_AWARDS + Giveaway 3 Piala Marmer). */
export const makePrizes = (eventId: number): Prize[] => [
  { id: `prz-${eventId}-best`, eventId, name: 'Best of the Best', kind: 'Uang Tunai', cash: 200000, trophyText: 'Piala 4 Kaki', certificate: 'Piagam', scope: 'Semua', group: 'Utama', sortOrder: 1 },
  { id: `prz-${eventId}-umum`, eventId, name: 'Juara Umum', kind: 'Uang Tunai', cash: 100000, trophyText: 'Piala 2 Kaki', certificate: 'Piagam', scope: 'Semua', group: 'Utama', sortOrder: 2 },
  { id: `prz-${eventId}-harapan`, eventId, name: 'Juara Harapan', kind: 'Uang Tunai', cash: 75000, trophyText: 'Piala 1 Kaki', certificate: 'Piagam', scope: 'Semua', group: 'Utama', sortOrder: 3 },
  { id: `prz-${eventId}-favorite`, eventId, name: 'Juara Favorite', kind: 'Uang Tunai', cash: 50000, trophyText: 'Piala 1 Kaki', certificate: 'Piagam', scope: 'Semua', group: 'Utama', sortOrder: 4 },
  { id: `prz-${eventId}-popular`, eventId, name: 'Best Popular', kind: 'Piala', cash: 0, trophyText: 'Piala 1 Kaki', certificate: 'E-Piagam', scope: 'Semua', group: 'Utama', sortOrder: 5 },
  { id: `prz-${eventId}-giveaway`, eventId, name: 'Giveaway 3 Piala Marmer', kind: 'Piala', cash: 0, trophyText: 'Piala Marmer', certificate: null, scope: 'Semua', group: 'Giveaway', sortOrder: 6 },
]

/**
 * 11 baris buku biaya awal (semua Rp 0 / RENCANA): 6 terkait ke 6 hadiah SOP,
 * sisanya tanpa kaitan — Piala Anti Zonk, E-Piagam, Voucher, Golden Ticket,
 * Operasional. Harga diisi Owner saat belanja nyata.
 */
export const makeCostItems = (eventId: number, prizes: Prize[]): CostItem[] => {
  const prizeId = (name: string) => prizes.find((p) => p.name === name)?.id ?? null
  const row = (name: string, category: CostItem['category'], quantity: number, linkedPrize?: string): CostItem => ({
    id: uid('cost'), eventId, name, category, quantity, unitCost: 0, status: 'Rencana',
    prizeId: linkedPrize ? prizeId(linkedPrize) : null,
  })
  return [
    row('Piala Best of the Best', 'Piala', 1, 'Best of the Best'),
    row('Piala Juara Umum', 'Piala', 1, 'Juara Umum'),
    row('Piala Juara Harapan', 'Piala', 1, 'Juara Harapan'),
    row('Piala Juara Favorite', 'Piala', 1, 'Juara Favorite'),
    row('Piala Best Popular', 'Piala', 1, 'Best Popular'),
    row('Piala Marmer Giveaway', 'Piala', 3, 'Giveaway 3 Piala Marmer'),
    row('Piala Anti Zonk 1 Kaki', 'Piala Anti Zonk', 1),
    row('E-Piagam Best Popular', 'Sertifikat', 1),
    row('Voucher 10rb', 'Voucher', 20),
    row('Golden Ticket', 'Golden Ticket', 20),
    row('Biaya operasional event', 'Operasional', 1),
  ]
}

export const makeFaqItems = (eventId: number): FaqItem[] => [
  { id: uid('faq'), eventId, question: 'Berapa batas usia peserta?', answer: 'Anak berusia 0–13 tahun, dihitung pada tanggal buka event. Kategori Baby sampai 30 bulan, Kids 31 bulan sampai 13 tahun.', sortOrder: 1 },
  { id: uid('faq'), eventId, question: 'Bagaimana cara mendaftar?', answer: 'Pilih paket, isi data anak, unggah foto sesuai kuota paket, lalu lakukan pembayaran. Pendaftaran diverifikasi Admin sebelum nomor peserta diterbitkan.', sortOrder: 2 },
  { id: uid('faq'), eventId, question: 'Apakah anak kembar bisa ikut?', answer: 'Bisa. Anak kembar didaftarkan sebagai satu entri: satu paket, satu nomor peserta, dan satu kuota foto.', sortOrder: 3 },
]

const makeEvent = (
  id: number, eventNumber: number, status: ContestEvent['status'], theme: string,
): ContestEvent => ({
  id,
  eventNumber,
  title: `Laksha Tuah Photo Contest Event Ke-${eventNumber}`,
  theme,
  description: 'Lomba foto anak sejahtera dengan tema bebas dan kategori Baby serta Kids.',
  openDate: `2026-0${id}-01T00:00:00.000Z`,
  closeDate: `2026-0${id + 1}-01T00:00:00.000Z`,
  announcementDate: `2026-0${id + 1}-10T00:00:00.000Z`,
  status,
    isAntiZonkActive: true,
    isGiveawayActive: true,
    giveawayTitle: 'Giveaway 3 Piala Marmer',
    paymentInfo: 'Transfer BCA 1234567890 a.n. Laksha Tuah Photo Contest. Setelah bayar, unggah bukti transfer di langkah pembayaran.',
    packages: makePackages(id, id * 10),
  templates: makeTemplates(id),
  createdAt: '2026-01-01T00:00:00.000Z',
})

const makeReg = (
  eventId: number, name: string, birth: string, domisili: string, handle: string,
  packageId: number, status: Registration['status'], number: number | undefined,
  photos: number, source: Registration['intakeSource'] = 'SELF_SERVICE',
  couponId?: string, likes = 0, comments = 0, isPostedToIg = false,
): Registration => {
  const { category, ageDisplay } = classifyAge(birth, new Date('2026-03-01T00:00:00.000Z'))
  const pkg = makePackages(eventId, eventId * 10).find((p) => p.id === packageId)!
  const list: RegistrationPhoto[] = Array.from({ length: photos }, (_, i) => ({
    id: uid('photo'),
    photoIndex: i + 1,
    rawPhotoUrl: svgPhoto(['#3b82f6', '#ec4899', '#10b981', '#8b5cf6', '#f59e0b'][i % 5], `${name.split(' ')[0]} ${i + 1}`),
    isShortlisted: false,
  }))
  return {
    id: uid('reg'), eventId, participantNumber: number,
    childFullName: name, birthDate: birth, ageDisplay, category,
    domicile: domisili, instagramHandle: handle, whatsappNumber: '081234567890',
    packageId, couponId,
      originalAmount: pkg.price, discountAmount: 0, finalAmount: pkg.price,
      paymentMethod: ['QRIS', 'TRANSFER', 'EWALLET'][photos % 3],
      intakeSource: source, status, isPostedToIg,
      likes, comments,
      approvedAt: status !== 'PENDING_VERIFY' && status !== 'REJECTED' ? '2026-03-02T00:00:00.000Z' : undefined,
    createdAt: '2026-03-01T00:00:00.000Z', photos: list,
  }
}

export const createSeedState = (): AppState => {
  const events = [
    makeEvent(1, 1, 'ARCHIVED', 'Bebas'),
    makeEvent(2, 2, 'ANNOUNCED', 'Keluarga'),
    makeEvent(3, 3, 'OPEN', 'Bebas'),
    makeEvent(4, 4, 'DRAFT', 'Bebas'),
  ]

  const registrations: Registration[] = [
    makeReg(2, 'Alya Putri', '2024-01-15', 'Bandung', '@alya.putri', 23, 'FULFILLED', 7, 3, 'SELF_SERVICE', undefined, 342, 58, true),
    makeReg(2, 'Bima Pratama', '2020-05-10', 'Jakarta', '@bima.pratama', 22, 'JUDGED', 8, 3, 'SELF_SERVICE', undefined, 187, 31, true),
    makeReg(3, 'Cinta Aulia', '2024-06-20', 'Surabaya', '@cintaaulia', 32, 'REGISTERED', 1, 3, 'SELF_SERVICE', undefined, 128, 24, false),
    makeReg(3, 'Daffa Rizky', '2018-03-12', 'Yogyakarta', '@daffarizky', 33, 'REGISTERED', 2, 6, 'SELF_SERVICE', undefined, 96, 18, false),
    makeReg(3, 'Elsa Maharani', '2023-11-05', 'Malang', '@elsamaharani', 32, 'PENDING_VERIFY', undefined, 3),
    makeReg(3, 'Fajar Nugroho', '2017-08-25', 'Semarang', '@fajarnugroho', 31, 'PENDING_VERIFY', undefined, 1, 'ADMIN_MANUAL'),
    makeReg(3, 'Gita Salsabila', '2025-02-14', 'Depok', '@gitasalsabila', 34, 'PUBLISHED', 3, 10, 'SELF_SERVICE', undefined, 210, 41, true),
  ]
  const byName = (name: string) => registrations.find((r) => r.childFullName === name)!

  const winners: Winner[] = [
    {
      id: uid('win'), eventId: 2, registrationId: byName('Alya Putri').id,
      selectedPhotoId: byName('Alya Putri').photos[0].id,
      awardGroup: 'MAIN_CATEGORY', categoryScope: 'BABY', awardTitle: 'Best of the Best',
      cashPrize: 200000, trophyType: '4_LEGS', fulfillmentStatus: 'COMPLETED',
      trackingNumber: 'JNE1234567890', shippingAddress: 'Bandung', paymentAccount: 'BCA 1234567890',
      createdAt: '2026-03-10T00:00:00.000Z',
    },
    {
      id: uid('win'), eventId: 2, registrationId: byName('Bima Pratama').id,
      selectedPhotoId: byName('Bima Pratama').photos[0].id,
      awardGroup: 'MAIN_CATEGORY', categoryScope: 'KIDS', awardTitle: 'Juara Umum',
      cashPrize: 100000, trophyType: '2_LEGS', fulfillmentStatus: 'SHIPPED',
      trackingNumber: 'JNE0987654321', shippingAddress: 'Jakarta', paymentAccount: 'BCA 9876543210',
      createdAt: '2026-03-10T00:00:00.000Z',
    },
  ]

  const coupons: Coupon[] = [
    {
      id: uid('cpn'), couponCode: 'LT2-GT-0842', couponType: 'FREE_3_PHOTO', discountValue: 30000,
      issuedFromEventId: 2, ownerInstagram: 'alsya.putri', ownerChildName: 'Alya Putri',
      status: 'ACTIVE', createdAt: '2026-03-10T00:00:00.000Z',
    },
    {
      id: uid('cpn'), couponCode: 'LT2-VO-1190', couponType: 'VOUCHER_10K', discountValue: 10000,
      issuedFromEventId: 2, ownerInstagram: 'bimapr', ownerChildName: 'Bima Pratama',
      status: 'ACTIVE', createdAt: '2026-03-10T00:00:00.000Z',
    },
  ]

  // Hadiah SOP + buku biaya Event Ke-3 (OPEN). Hadiah ↔ biaya ditaut dua arah.
  const seedPrizes = makePrizes(3)
  const seedCostItems = makeCostItems(3, seedPrizes)
  for (const p of seedPrizes) {
    const linked = seedCostItems.find((c) => c.prizeId === p.id)
    if (linked) p.linkedCostId = linked.id
  }

  return {
    currentRole: 'PUBLIC',
    currentUser: null,
    events,
    registrations,
    winners,
    coupons,
    users: [
      { id: 'usr_owner', name: 'Rangga Laksha', email: 'owner@laksha.id', role: 'OWNER', isActive: true },
      { id: 'usr_admin', name: 'Dina Rahmawati', email: 'admin@laksha.id', role: 'ADMIN', isActive: true },
    ],
    auditLog: [],
    schemaVersion: 4,
    // --- Slice fondasi baru (skema v4) ---
    prizes: seedPrizes,
    eventPackages: events.flatMap((e) => makeCatalogPackages(e.id)),
    paymentMethods: [],
    costItems: seedCostItems,
    eventCoupons: [],
    announcements: [],
    notifications: [],
    homeSlides: [],
    faqItems: makeFaqItems(3),
    testimonials: [],
    homeConfigs: events.map((e) => defaultHomeConfig(e.id)),
    staffUsers: [
      { id: 'usr_owner', name: 'Rangga Laksha', email: 'owner@laksha.id', role: 'OWNER', passwordHash: null, active: true, isPrimaryOwner: true, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null },
      { id: 'usr_admin', name: 'Dina Rahmawati', email: 'admin@laksha.id', role: 'ADMIN', passwordHash: null, active: true, isPrimaryOwner: false, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null },
    ] as StaffUser[],
    sessions: [],
    testReports: [],
    appMeta: { lastExportAt: null },
  }
}
