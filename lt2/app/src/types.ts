/**
 * types.ts — REKONSILIASI live ↔ lt2 (port literal, cabang live-port).
 *
 * BASIS = tipe webapp live (`laksha-live-source/client/src/types.ts`),
 * nama & field persis seperti live, karena file layar live disalin verbatim
 * dan mengacu ke nama-nama itu.
 *
 * TAMBAHAN lt2 (di bawah, ditandai "LT2"): tipe/field yang hanya ada di lt2
 * dan masih dipakai kode lt2 (gas.ts, gasMap.ts, seed.ts, store, exportData).
 * Aturan yang dipakai:
 * - Nama berbeda, bentuk berbeda → kedua nama dipertahankan
 *   (live `PaymentMethodItem` vs lt2 `PaymentMethod`; live `TestimonialItem`
 *   vs lt2 `Testimonial`; live `Coupon` vs lt2 `EventCoupon`).
 * - Nama sama, bentuk cocok → field lt2 yang hilang digabung sebagai
 *   opsional ke tipe live (mis. `Registration.isTwin`, `Winner` alamat
 *   terstruktur, `Coupon.lockedAt`, `HomeSlide.imageKey`).
 * - Nama sama, bentuk TAK BISA digabung (id number vs string) → tipe live
 *   yang menang; bentuk lt2 dipertahankan di bawah nama `*Local` sebagai
 *   jembatan migrasi untuk pekerja data/store (`PrizeLocal`,
 *   `CostItemLocal`, `LocalSession`). Hapus alias itu setelah gasMap /
 *   seed / store termigrasi ke tipe live.
 * - `StaffSession` = sesi live `{ token, userId, name, email, role }`.
 *   Catatan sesi lt2 lama `{ id, userId, createdAt, lastActiveAt }` =
 *   `LocalSession` (dipakai `AppState.sessions` sampai store dimigrasi).
 */

export type Role = 'PUBLIC' | 'ADMIN' | 'OWNER'

export type EventStatus = 'DRAFT' | 'OPEN' | 'CLOSED_JUDGING' | 'ANNOUNCED' | 'ARCHIVED'

export type TrophyType = '1_LEG' | '2_LEGS' | '4_LEGS' | 'MARBLE'

export type CertificateKind = 'NONE' | 'PIAGAM' | 'E_PIAGAM'

/** Jenis hadiah: tidak selalu piala — bisa medali, emas, uang, piagam, atau lainnya. */
export type PrizeType = 'PIALA' | 'MEDALI' | 'EMAS' | 'UANG_TUNAI' | 'PIAGAM' | 'GOLDEN_TICKET' | 'VOUCHER' | 'LAINNYA'

/** Satu baris daftar hadiah per event yang dikelola Owner. */
export interface Prize {
  id: number
  eventId: number
  title: string
  cashAmount: number
  /** Teks bebas, mis. "Piala 4 Kaki" / "Piala Marmer"; hanya untuk jenis PIALA. */
  trophyText?: string
  prizeType: PrizeType
  /** Detail bebas menurut jenis: bahan/finishing medali ("Medali emas") atau nama jenis LAINNYA. */
  typeDetail?: string
  /** Berat emas per hadiah dalam gram; hanya untuk jenis EMAS. */
  goldGrams?: number
  certificate: CertificateKind
  categoryScope: Category | 'ALL'
  awardGroup: 'MAIN_CATEGORY' | 'GIVEAWAY_LUCKY'
  sortOrder: number
  /** Jumlah pemenang yang memakai hadiah ini (tidak boleh dihapus bila > 0). */
  /** Slot bebas Owner: >0 = jumlah slot persis ini; 0/kosong = otomatis
   *  satu slot per kategori yang dipakai hadiah ini. */
  slotCount?: number
  /** Kategori yang dipakai hadiah ini, CSV "BABY,KIDS" — bebas dipilih
   *  Owner; kosong = semua kategori aktif event. */
  categories?: string
  /** Boleh ditukar: pemenang memilih uang tunai ATAU piala ini
   *  (mis. "Piala 1 Kaki" untuk Juara Harapan/Favorite tanpa piala). */
  swapTrophyText?: string
  usageCount: number
  /** Item buku biaya yang tertaut ke hadiah ini + total modal barangnya. */
  linkedCostCount: number
  linkedCostTotal: number
}

export type Category = 'BABY' | 'KIDS' | 'OPEN'

export type TemplateType =
  | 'PARTICIPANT_FRAME'
  | 'WINNER_SINGLE_FRAME'
  | 'GRID_20_GOLDEN_TICKET'
  | 'GRID_20_VOUCHER'
  | 'E_CERTIFICATE'
  | 'TROPHY_STICKER_1_LEG'
  | 'TROPHY_STICKER_2_LEGS'
  | 'TROPHY_STICKER_4_LEGS'
  /* LT2: 7 jenis template tambahan yang dipakai seed lt2 (makeTemplates)
     dan tidak ada di live. Union diperluas — layar live hanya memakai
     8 nilai pertama, jadi tidak ada yang berubah bagi layar live. */
  | 'TEASER_OPENING'
  | 'MAIN_BANNER'
  | 'TERMS_SLIDE'
  | 'CRITERIA_SLIDE'
  | 'ANTI_ZONK_POSTER'
  | 'GIVEAWAY_POSTER'
  | 'CLOSE_BANNER'

export type TextKey = 'nama_anak' | 'nomor_peserta' | 'kategori' | 'predikat_juara' | 'tema_event' | 'usia' | 'domisili' | 'biaya_daftar'

export interface BoxConfig {
  x: number
  y: number
  width: number
  height: number
  /** 'ARCH' warisan — ditolak user; render selalu rounded-rectangle (A13).
   *  Nilai 'ARCH' di data lama tetap dibaca, tetapi tidak lagi memengaruhi bentuk. */
  shape: 'RECT' | 'ARCH'
}

export interface TextConfig {
  id: string
  key: TextKey
  x: number
  y: number
  width: number
  fontSize: number
  fontFamily: string
  color: string
  align: 'left' | 'center' | 'right'
  strokeColor: string
  strokeWidth: number
  bold: boolean
}

export interface LayoutConfig {
  photoBox: BoxConfig
  texts: TextConfig[]
  gridArea?: BoxConfig
  /** Font override per nama layer teks (layer → family). Disimpan di
   *  template (Template Designer → pemilih font); dipakai mesin render
   *  (psdEngine/canvasEngine/assetGenerator) menggantikan font PSD layer.
   *  '' / tidak ada = font PSD bawaan layer. */
  layerFonts?: Record<string, string>
  /** Varian desain AKTIF kategori ini untuk event ini (id desain di
   *  TEMPLATE_DESIGNS, mis. 'maroon' / 'pink' untuk Frame Peserta).
   *  Dipilih sekali per event di Template Designer; generate/preview
   *  memakai desain ini. Kosong / id tidak dikenal = desain default
   *  (desain pertama di registry). Disimpan di baris template event
   *  (layoutConfig JSON) — tidak ada kolom Sheet baru. */
  designId?: string
  /** Override nama tampilan varian (designId → nama baru), dari fitur
   *  Kelola Desain di Template Designer (mis. 'pink' → 'Pink Ceria').
   *  Tanpa override, nama bawaan dari registry yang dipakai. */
  designLabels?: Record<string, string>
  /** Varian yang DISEMBUNYIKAN dari pemilih desain (fitur Kelola Desain).
   *  Desain bawaan yang "dihapus" hanya disembunyikan — file master
   *  tetap di bundle. Desain aktif yang disembunyikan otomatis fallback
   *  ke desain default; minimal satu desain harus tetap terlihat. */
  hiddenDesigns?: string[]
  /** Desain hasil upload master PSD (Template Designer → "Upload Master
   *  PSD") untuk template ini. Didefinisikan di baris template event
   *  (layoutConfig JSON) — tidak ada kolom Sheet baru. Tiap desain
   *  mencatat id (`custom-<slug>`), nama tampilan, nama file master di
   *  `lt2/app/public/templates/`, mapping layer, dan mesin yang
   *  memakainya (`master` — selalu jalur mesin lama, karena mesin baru
   *  dibangun dari kode dan tidak membaca master PSD).
   *  Kelola Desain: rename/sembunyikan/pulihkan seperti desain bawaan,
   *  plus HAPUS (file dihapus dari repo bila tidak dipakai template
   *  lain; file master bawaan TIDAK pernah dihapus fisik). */
  customDesigns?: CustomDesign[]
}

/** Satu desain hasil upload master PSD (lihat `LayoutConfig.customDesigns`). */
export interface CustomDesign {
  /** Id desain, unik per templateType: `custom-<slug>` dari nama desain. */
  id: string
  /** Nama tampilan di pemilih desain (boleh di-rename dari Kelola Desain). */
  name: string
  /** Nama file master PSD di `lt2/app/public/templates/` (mis. `frame-biru.psd`). */
  file: string
  /** Mapping layer master → token (mis. `nama_anak` → `Nama`). Dipakai
   *  jalur mesin lama saat generate; diisi otomatis dari layer PSD saat
   *  upload (auto-map + MASTER_PSD_DEFAULT_LAYERS). */
  mapping?: Record<string, string>
}

export interface PhotopeaTemplate {
  assetKey: string
  fontKeys?: string[]
  layers: Record<string, string>
  photoBounds?: { x: number; y: number; width: number; height: number }
  fileName?: string
}

export interface EventTemplate {
  id: string
  eventId: number
  templateType: TemplateType
  canvasWidth: number
  canvasHeight: number
  overlayImageUrl?: string
  artworkKey?: string
  customBackground?: boolean
  photopea?: PhotopeaTemplate
  layoutConfig: LayoutConfig
  updatedAt: string
}

export interface GeneratedDesign {
  id: string
  eventId: number
  registrationId?: string
  templateType: TemplateType
  variant?: string
  /** Varian desain yang dipakai saat generate (id desain, mis. 'pink')
   *  + nama tampilannya (sudah termasuk override rename Kelola Desain).
   *  Dipakai hasil generate menampilkan desainnya (badge "Frame Peserta
   *  — Pink Ceria") dan bertahan lewat meta (assetStore). */
  designId?: string
  designLabel?: string
  title: string
  pngKey: string
  psdKey?: string
  /** A11 — pelaku generate (nama/email staf) untuk jejak audit. */
  generatedBy?: string
  /** A11 — status PSD menyusul: 'pending' saat PNG jadi, 'ready' bila PSD
   *  berhasil dibuat, 'failed' bila PSD gagal (PNG tetap ada). */
  psdStatus?: 'pending' | 'ready' | 'failed'
  /** Penyesuaian live-edit terakhir (v1): foto yang dipakai, geser/zoom
   *  foto, varian desain, dan override teks. Disimpan supaya editor dibuka
   *  lagi dari penyesuaian yang sama, dan bertahan lewat meta (assetStore). */
  edit?: DesignEdit
  createdAt: string
}

/**
 * Penyesuaian posisi foto di dalam kotak foto (live-edit v1).
 * `dx`/`dy` = geser sebagai fraksi lebar/tinggi kotak foto (-0.5..0.5,
 * positif = ke kanan / ke bawah); `zoom` = pengali skala cover-fit
 * (>= 1; 1 = seperti generate biasa).
 */
export interface PhotoFit {
  dx: number
  dy: number
  zoom: number
}

/** Penyesuaian live-edit satu hasil generate (disimpan di desain). */
import type { ProtoFrameDoc } from './lib/protoEngine/layerModel'
import type { ProtoPosterDoc } from './lib/protoEngine/posterDesign'
import type { ProtoAwardDoc } from './lib/protoEngine/awardDesign'
import type { ProtoGridDoc } from './lib/protoEngine/gridDesign'
import type { ProtoBannerDoc } from './lib/protoEngine/bannerDesign'

export interface DesignEdit {
  /** Id foto peserta yang dipakai render (bila beda dari default varian). */
  photoId?: string
  /** Geser + zoom foto. */
  photoFit?: PhotoFit
  /** Varian desain override (mis. 'pink') — bila beda dari designId desain. */
  designId?: string
  /** Override teks (kosong = pakai nilai asli pendaftaran). */
  textOverrides?: {
    nama_anak?: string
    nomor_peserta?: string
    predikat_juara?: string
    tema_event?: string
  }
  /**
   * Dokumen layer mesin prototipe (Frame Peserta): urutan layer, teks,
   * dekor, filter, dan ekstra — JSON-serializable, bertahan lewat meta
   * hasil generate. Hanya untuk PARTICIPANT_FRAME (Fase 1).
   */
  protoDoc?: ProtoFrameDoc
  /** Dokumen layer Poster Pemenang mesin prototipe (Fase 2). */
  protoPosterDoc?: ProtoPosterDoc
  /** Dokumen layer E-Sertifikat/Stiker mesin prototipe (Fase 3). */
  protoAwardDoc?: ProtoAwardDoc
  /** Dokumen layer Grid 20 mesin prototipe (Fase 3 Tahap B). */
  protoGridDoc?: ProtoGridDoc
  /** Dokumen layer banner/slide mesin prototipe (Fase 3 Tahap C). */
  protoBannerDoc?: ProtoBannerDoc
}

/** Status pekerjaan auto-generate aset (latar belakang, per pendaftaran /
 *  pemenang): 'generating' saat render berjalan, 'ready' bila hasilnya
 *  masuk generatedDesigns, 'failed' bila gagal (aksi utama tetap berhasil),
 *  'skipped' bila asetnya sudah ada sehingga tidak digenerate ulang. */
export type AutoGenerateStatus = 'generating' | 'ready' | 'failed' | 'skipped'

export interface AutoGenerateJob {
  /** `frame:<registrationId>` atau `poster:<winnerId>`. */
  key: string
  templateType: TemplateType
  status: AutoGenerateStatus
  /** Pesan untuk pengguna — alasan gagal / lokasi hasil. */
  message: string
  updatedAt: string
}

export interface EventPackage {
  id: number
  eventId: number
  packageCode: string
  packageName: string
  photoQuota: number
  price: number
  includesTrophy: boolean
  trophyType?: TrophyType
  /** Ikon paket pilihan Owner (kunci katalog ikon); kosong = ikon otomatis. */
  icon?: string | null
  /** Kelompok tampil dari Manajer Paket Owner ("Paket Reguler" / "Promo Anti Zonk" / label kustom). */
  groupLabel: string
  /** Deskripsi piala teks bebas dari Owner (mengalahkan label trophyType warisan). */
  trophyText?: string
  /** Baris benefit tambahan yang ditulis Owner untuk paket ini. */
  benefits: string[]
  isActive: boolean
  sortOrder: number
  /** Lencana "Paling dipilih" yang diatur Owner. */
  isFeatured: boolean
  /** Jumlah pendaftaran yang memakai paket ini (riwayat). */
  usageCount: number
}

/** Pengaturan tampilan Beranda per event yang diatur Owner (menu Konten
 *  Beranda). Semua field opsional — yang kosong memakai tampilan baku. */
export interface HomeConfig {
  heroTitle?: string
  heroText?: string
  ctaPrimaryLabel?: string
  ctaSecondaryLabel?: string
  showCountdown?: boolean
  showStats?: boolean
  showSchedule?: boolean
  showSteps?: boolean
  stepsTitle?: string
  stepsSubtitle?: string
  steps?: { title: string; text: string }[]
  showCategories?: boolean
  categoryNote?: string
  showContact?: boolean
  contactTitle?: string
  contactText?: string
  showSeries?: boolean
  showFaq?: boolean
  /* LT2 (opsional, dipakai store/utils lt2): */
  /** Id event pemilik config (lt2 menyimpan HomeConfig per event di AppState.homeConfigs). */
  eventId?: number
  /** Label CTA tunggal versi lt2. */
  ctaLabel?: string
  /** 8 seksi Beranda yang bisa dihidupkan/dimatikan Owner per event (lt2). */
  sections?: Record<string, boolean>
  /** Langkah "Cara Ikut" versi lt2 (string per langkah). */
  howToSteps?: string[]
}

export interface ContestEvent {
  id: number
  eventNumber: number
  title: string
  theme: string
  description: string
  openDate: string
  closeDate: string
  announcementDate: string
  status: EventStatus
  isAntiZonkActive: boolean
  isGiveawayActive: boolean
  giveawayTitle: string
  qrisImageKey?: string
  paymentInfo?: string
  /** Kontak resmi per event (kosong = pakai kontak baku Laksha Tuah). */
  waNumber?: string
  igHandle?: string
  /** Batas usia kategori dalam bulan (default Baby 30, Kids 156). */
  babyMaxMonths: number
  kidsMaxMonths: number
  /** Saklar kategori per event (2026-12-14): kategori yang dibuka untuk
   *  pendaftaran baru. Kosong/tidak ada (event lama) = Baby + Kids. */
  enabledCategories?: Category[]
  /** Pengaturan tampilan Beranda dari Owner; null = tampilan baku. */
  homeConfig?: HomeConfig | null
  /** Syarat & kriteria per event, sudah dipecah per baris (tanpa nomor). Null = pakai teks baku SOP. */
  termsText?: string[] | null
  criteriaText?: string[] | null
  packages: EventPackage[]
  templates: EventTemplate[]
  createdAt: string
  /** Hitungan pendaftaran dari ringkasan server (tersedia untuk tamu —
   *  daftar pendaftaran lengkap hanya untuk staf). */
  totalRegistrations?: number
  pendingCount?: number
  approvedCount?: number
  /** Jumlah baris Winner event ini (dari getEvent: stats.winnerCount) —
   *  dipakai Dashboard agar hitungan Pemenang konsisten dengan server. */
  winnerCount?: number
  /** OC-5 — total tunai yang diumumkan per slot pemenang (dari getEvent:
   *  tiap hadiah × jumlah slot kategori; ALL = 2 slot, Baby/Kids = 1). */
  totalCashPrizes?: number
  /** Rincian total tunai per predikat (dari getEvent: prizeCashBreakdown). */
  prizeCashBreakdown?: { prizeId: string | number; name: string; cashPerSlot: number; slots: number; totalCash: number }[]
  /** OC-6 — nilai kupon REDEEMED event ini (dari getEvent: couponCost). */
  couponCost?: number
  /** Total nilai hadiah = tunai per slot + nilai kupon (dari getEvent). */
  totalPrizeValue?: number
}

export interface RegistrationPhoto {
  id: string
  photoIndex: number
  rawPhotoUrl: string
  framedPhotoUrl?: string
  isShortlisted: boolean
}

export type RegistrationStatus =
  | 'PENDING_VERIFY'
  | 'REGISTERED'
  | 'PUBLISHED'
  | 'JUDGED'
  | 'FULFILLED'
  | 'REJECTED'

export interface Registration {
  id: string
  eventId: number
  participantNumber?: number
  childFullName: string
  birthDate: string
  ageDisplay: string
  category: Category
  domicile: string
  instagramHandle: string
  whatsappNumber: string
  packageId: number
  /** Nama tampil paket (diisi server lookup / lookupStatus lokal; kosong bila paket tidak ditemukan). */
  packageName?: string
  couponId?: string
  originalAmount: number
  discountAmount: number
  finalAmount: number
  paymentMethod?: string
  /* LT2: id metode bayar di lt2 adalah string (PaymentMethod.id) atau
     null bila hanya kind+label yang tersimpan (catatan gasMap: GAS tidak
     menyimpan paymentMethodId di Registrations). Live memakai number
     (PaymentMethodItem.id) — tipe digabung agar kedua sisi lolos. */
  paymentMethodId?: number | string | null
  /** Id foto bukti bayar di RegistrationPhotos (server: paymentProofPhotoId;
   *  paymentProofUrl selalu kosong — konten diambil lewat getPhoto). */
  paymentProofPhotoId?: string
  paymentProofUrl?: string
  intakeSource: 'SELF_SERVICE' | 'ADMIN_MANUAL'
  status: RegistrationStatus
  rejectionReason?: string
  isPostedToIg: boolean
  /** Akumulasi interaksi Instagram untuk kategori Best Popular (SOP: like + komentar terbanyak). */
  likes?: number
  comments?: number
  engagementUpdatedAt?: string
  approvedBy?: string
  approvedAt?: string
  createdAt: string
  photos: RegistrationPhoto[]
  /* LT2 (opsional): */
  /** Kupon event (Golden Ticket / Voucher) yang diklaim saat daftar; ditebus saat approve, dilepas saat reject/hapus. */
  eventCouponId?: string | null
  /** Label metode bayar yang tampil; 'Lainnya' bila tidak ada metode yang dipilih. */
  paymentMethodLabel?: string
  /** Special Offer yang dipakai (id promo server); kosong bila kupon yang menang / tanpa promo. */
  specialOfferId?: string
  /** Judul promo saat dipakai (jejak tampil Admin/Owner + laporan). */
  specialOfferTitle?: string
  /** Potongan promo (harga normal − harga promo); 0/kosong bila bukan promo. */
  promoDiscountAmount?: number
  /** Anak kembar didaftarkan sebagai SATU entri (SOP: satu paket, satu nomor, satu kuota foto). */
  isTwin?: boolean
  /** Nama anak kembar kedua (hanya bila isTwin). */
  twinName?: string
}

export type AwardGroup = 'MAIN_CATEGORY' | 'GIVEAWAY_LUCKY' | 'GOLDEN_TICKET' | 'VOUCHER_EXTRA'

export type FulfillmentStatus = 'PENDING' | 'TRANSFERRED' | 'SHIPPED' | 'COMPLETED'

export interface Winner {
  id: string
  eventId: number
  registrationId: string
  /* LT2: boleh null — tanpa foto terpilih, dipakai foto pertama peserta
     (resolveWinnerPhoto). Live selalu mengisi string. */
  selectedPhotoId: string | null
  /** Data peserta yang digabung server (tampil publik di halaman Pemenang). */
  childFullName?: string
  instagramHandle?: string
  participantNumber?: number
  category?: Category
  domicile?: string
  ageDisplay?: string
  selectedPhotoUrl?: string
  awardGroup: AwardGroup
  categoryScope: Category | 'ALL'
  awardTitle: string
  cashPrize: number
  /** Pilihan pemenang hadiah yang bisa ditukar: 'CASH' uang tunai atau
   *  'TROPHY' piala pengganti (bukan keduanya). */
  prizeChoice?: 'CASH' | 'TROPHY'
  trophyType?: TrophyType
  /** Hadiah dari daftar hadiah yang dipakai pemenang ini (null = custom / tanpa hadiah). */
  /* LT2: id hadiah di lt2 adalah string (PrizeLocal.id). Live memakai
     number (Prize.id) — tipe digabung agar kedua sisi lolos. */
  prizeId?: number | string | null
  prizeTitle?: string
  prizeTrophyText?: string
  /** Label bentuk hadiah sesuai jenisnya ("Emas 1 gram", "Medali emas", "Piala 2 Kaki"). */
  prizeGiftLabel?: string
  prizeCertificate?: CertificateKind
  notes?: string
  posterUrl?: string
  certificateUrl?: string
  stickerUrl?: string
  fulfillmentStatus: FulfillmentStatus
  trackingNumber: string
  shippingAddress: string
  /** Asal alamat kirim: 'WINNER' = diisi pemenang sendiri lewat Cek Status,
   *  'ADMIN' = terakhir diisi/diubah Admin di modal Kelola. */
  shippingSubmittedBy?: 'WINNER' | 'ADMIN' | null
  /** Waktu alamat terakhir dikirim/diubah (ISO), bila tercatat. */
  shippingSubmittedAt?: string | null
  /** Metode bayar transfer hadiah tunai pemenang ini (Transfer/E-Wallet/dll. —
   *  updateFulfillment server). */
  paymentMethod?: string
  paymentAccount: string
  createdAt: string
  /* LT2 (opsional): field alamat terstruktur (diisi pemenang lewat
     Cek Status / Admin; shippingAddress adalah versi terkomposisi). */
  recipientName?: string
  addressLine?: string
  districtCity?: string
  postalCode?: string
  recipientPhone?: string
}

export type CouponType = 'FREE_3_PHOTO' | 'VOUCHER_10K'
export type CouponStatus = 'ACTIVE' | 'LOCKED' | 'REDEEMED' | 'EXPIRED'

export type CouponKind = 'LEGACY' | 'GOLDEN_TICKET' | 'VOUCHER'
export type CouponDisplayStatus = 'AKTIF' | 'LOCKED' | 'REDEEMED' | 'HABIS' | 'KEDALUWARSA' | 'NONAKTIF'

export interface Coupon {
  id: string
  couponCode: string
  couponType: CouponType
  discountValue: number
  issuedFromEventId: number
  ownerInstagram: string
  ownerChildName: string
  status: CouponStatus
  redeemedInRegistrationId?: string
  createdAt: string
  /** LEGACY = kupon retensi hasil undian/publish; GOLDEN_TICKET/VOUCHER = kelolaan Owner. */
  kind: CouponKind
  /** Untuk VOUCHER kelolaan: potongan nominal (FIXED) atau persen (PERCENT). */
  discountKind?: 'FIXED' | 'PERCENT'
  /** Id paket yang berlaku; undefined/kosong = semua paket. */
  /* LT2: id paket di lt2 adalah string (CatalogPackage.id / kode paket).
     Live memakai number (EventPackage.id) — tipe digabung. */
  appliesToPackageIds?: (number | string)[]
  usageLimit?: number
  usedCount: number
  expiresAt?: string
  isDisabled: boolean
  displayStatus: CouponDisplayStatus | string
  /* LT2 (opsional): waktu klaim dikunci (ISO) — klaim basi >48 jam
     dilepas oleh releaseStaleCouponClaims. */
  lockedAt?: string | null
}

export type AnnouncementKind = 'INFO' | 'CLOSING' | 'WINNER' | 'URGENT'

export interface Announcement {
  id: string
  title: string
  body: string
  kind: AnnouncementKind
  startsAt: string
  endsAt?: string
  isActive: boolean
  createdAt: string
  /* LT2 (opsional): id event pemilik + penamaan field lama. */
  eventId?: number
  startAt?: string
  endAt?: string
}

export interface ParticipantNotification {
  id: string
  registrationId: string
  eventId: number
  kind: 'APPROVED' | 'REJECTED' | 'POSTED' | 'JUDGED' | 'WINNER' | string
  title: string
  message: string
  createdAt: string
  /* LT2 (opsional): penanda sudah dibaca. */
  read?: boolean
}

export interface HomeSlide {
  id: string
  /** Kunci ilustrasi bawaan ('hero' | 'foto' | 'piala') bila bukan unggahan. */
  builtin?: string
  url?: string
  alt: string
  sortOrder: number
  isActive: boolean
  /* LT2 (opsional): id event pemilik, kunci blob IndexedDB, visibilitas. */
  eventId?: number
  imageKey?: string
  /** URL relatif publik (mis. 'slides/hero-lomba.webp') — dipakai langsung
   *  tanpa assetStore; diisi untuk 3 slide builtin live. */
  imageUrl?: string
  visible?: boolean
}

export interface FaqItem {
  id: string
  question: string
  answer: string
  sortOrder: number
  isActive: boolean
  /* LT2 (opsional): id event pemilik. */
  eventId?: number
}

export type TestimonialStatus = 'PENDING' | 'APPROVED' | 'HIDDEN'

export interface TestimonialItem {
  id: string
  name: string
  role: string
  eventLabel: string
  quote: string
  status: TestimonialStatus
  createdAt: string
  /** Media testimoni pemenang ('' = teks saja). */
  mediaType?: '' | 'photo' | 'video'
  /** Referensi file Telegram (bukan URL) — konten diambil lewat getTestimonialMedia. */
  mediaFileId?: string
  /** Link postingan/reel Instagram pemenang ('' bila tidak ada). */
  postUrl?: string
  /** Id pendaftaran pemenang ('' untuk testimoni teks publik). */
  registrationId?: string
}

/** Sesi login staf di perangkat ini (token + ringkasan akun, tanpa hash). */
export interface StaffSession {
  token: string
  userId: string
  name: string
  email: string
  role: Exclude<Role, 'PUBLIC'>
}

export type PaymentMethodType = 'QRIS' | 'TRANSFER' | 'EWALLET'

/** Metode pembayaran per event yang dikelola Owner. */
export interface PaymentMethodItem {
  id: number
  eventId: number
  methodType: PaymentMethodType
  label: string
  detail?: string
  accountName?: string
  qrisImageKey?: string
  qrisUrl?: string
  isActive: boolean
  sortOrder: number
  /** Jumlah pendaftaran yang sudah memakai metode ini (tidak boleh dihapus permanen). */
  usageCount: number
}

export type CostCategory =
  | 'PIALA' | 'MEDALI' | 'EMAS' | 'SERTIFIKAT' | 'PIALA_ANTI_ZONK' | 'VOUCHER' | 'GOLDEN_TICKET' | 'OPERASIONAL' | 'LAINNYA'

export type CostStatus = 'RENCANA' | 'DIBELI' | 'DIBAYAR'

/** Basis harga satuan biaya: per buah, atau per gram untuk hadiah emas. */
export type CostUnitBasis = 'PER_UNIT' | 'PER_GRAM'

/** Basis JUMLAH satu baris buku modal (keputusan Owner 2026-12-14:
 *  buku modal = daftar harga satuan murni; yang membedakan baris
 *  adalah dari mana jumlahnya berasal).
 *  - PER_PEMENANG: jumlah otomatis = slot hadiah tertaut (kategori aktif).
 *  - PER_PESERTA: jumlah otomatis = pembeli paket terkait (Anti Zonk).
 *  - SEKALI_EVENT: jumlah selalu 1 (operasional sekali per event).
 *  - RENCANA: jumlah diisi Owner (voucher/golden ticket/giveaway) —
 *    tetap harga satuan × rencana, dilabeli jujur sebagai rencana. */
export type CostQtyBasis = 'PER_PEMENANG' | 'PER_PESERTA' | 'SEKALI_EVENT' | 'RENCANA'

/** Satu baris buku biaya modal Owner. totalCost = quantity × unitCost
 *  (× gramsPerUnit bila basis PER_GRAM). */
export interface CostItem {
  id: number
  eventId: number
  name: string
  category: CostCategory
  /** Hadiah yang ditautkan (opsional); biaya Operasional dsb. tanpa tautan. */
  prizeId?: number
  /** Basis jumlah (lihat CostQtyBasis). Kosong = data lama, diturunkan
   *  dari kategori/tautan oleh deriveCostQtyBasis (lib/costBasis). */
  qtyBasis?: CostQtyBasis
  /** Jumlah baris ini diatur manual Owner untuk event ini, menimpa
   *  jumlah otomatis basisnya (slot/peserta/sekali). Harga satuan
   *  tidak ikut berubah dan event lain tidak terpengaruh — jumlah
   *  hidup per event, buku modal hanya harga satuan murni. */
  qtyManual?: boolean
  quantity: number
  /** Harga modal per unit; untuk VOUCHER/GOLDEN_TICKET = nilai potongan/hadiah per klaim; untuk PER_GRAM = harga per gram. */
  unitCost: number
  unitBasis: CostUnitBasis
  /** Gram per unit bila basis PER_GRAM (mengikuti berat emas hadiahnya). */
  gramsPerUnit?: number
  totalCost: number
  status: CostStatus
  purchaseUrl?: string
  /** Foto produk dari link pembelian (og:image toko / link foto manual). */
  purchaseImageUrl?: string
  notes?: string
}

export interface AppUser {
  id: string
  name: string
  email: string
  role: Exclude<Role, 'PUBLIC'>
  isActive: boolean
  /** Apakah akun sudah punya password/PIN (hash tidak pernah diekspos). */
  hasPassword: boolean
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  detail: string
}

/**
 * Special Offer — promo terbatas satu paket per event, tampil di Beranda
 * dengan hitung mundur. Satu promo aktif per event. `packageId` adalah id
 * paket legacy/numerik lokal (hasil pemetaan gasMap); `gasPackageId`
 * id paket di Sheet untuk aksi server. claimLimit 0 = tanpa batas
 * jumlah; remainingClaims null = tanpa batas.
 */
export type SpecialOfferDisplayType = 'card' | 'popup' | 'bar'

/** Frekuensi tampil popup/bar pilihan Owner (2026-12-13), terpisah
 *  per tipe: setiap kunjungan / tiap jam / sekali sehari / sekali
 *  saja sampai promo berakhir. Promo lama tanpa nilai = 'daily'. */
export type SpecialOfferFrequency = 'every_visit' | 'hourly' | 'daily' | 'once'

export interface SpecialOffer {
  id: string
  eventId: number
  title: string
  packageId: number
  gasPackageId?: string
  packageCode?: string
  packageName?: string
  normalPrice?: number
  promoPrice: number
  endsAt: string
  claimLimit: number
  claimedCount: number
  remainingClaims: number | null
  blurb: string
  /** Tipe tampilan pilihan Owner; promo lama tanpa kolom ini = ['card']. */
  displayTypes?: SpecialOfferDisplayType[]
  /** Frekuensi popup pilihan Owner; promo lama tanpa kolom = 'daily'. */
  popupFrequency?: SpecialOfferFrequency
  /** Frekuensi bar lengket pilihan Owner; promo lama = 'daily'. */
  barFrequency?: SpecialOfferFrequency
  isActive: boolean
}

/** Tanda penjurian bertahap satu foto (tersimpan server, tabel
 *  JudgingMarks). round = babak foto kini berada; eliminated = gugur
 *  di babak itu; isCandidate = kandidat juara; score opsional 0–100. */
export interface JudgingMark {
  id: string
  eventId: number
  category: Category
  registrationId: string
  photoId: string
  round: number
  eliminated: boolean
  isCandidate: boolean
  score?: number
  updatedBy?: string
  updatedAt?: string
}

/** Pengajuan Upgrade Paket (2026-12-13): peserta naik ke paket lebih
 *  mahal dengan membayar selisihnya. fromAmount = nilai paket awal
 *  penuh yang dikreditkan (originalAmount, termasuk diskon kupon/promo
 *  yang dipertahankan); amountDue = toAmount - fromAmount. */
export interface PackageUpgrade {
  id: string
  eventId: number
  registrationId: string
  /** Id paket lokal (numerik hasil pemetaan GAS; 0 bila tak dikenal). */
  fromPackageId: number
  fromPackageName: string
  toPackageId: number
  toPackageName: string
  fromAmount: number
  toAmount: number
  amountDue: number
  paidBefore: number
  discountKept: number
  /** Id baris foto bukti transfer sisa (hanya staf yang bisa melihat). */
  proofPhotoId?: string
  /** Foto tambahan formulir daftar-ulang yang MENUNGGU verifikasi
   *  Admin: GAS = id baris foto (draftId upgrade-pending-…, hanya staf
   *  yang bisa melihat), lokal = data URL. Resmi jadi foto lomba hanya
   *  saat disetujui; dibuang saat ditolak. */
  pendingPhotoIds?: string[]
  paymentMethodLabel?: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  rejectionReason?: string
  createdAt: string
  decidedBy?: string
  decidedAt?: string
}

export interface AppState {
  currentRole: Role
  currentUser: AppUser | null
  activeEventId?: number
  events: ContestEvent[]
  registrations: Registration[]
  winners: Winner[]
  prizes: Prize[]
  coupons: Coupon[]
  users: AppUser[]
  paymentMethods: PaymentMethodItem[]
  costItems: CostItem[]
  auditLog: AuditEntry[]
  generatedDesigns?: GeneratedDesign[]
  /** Pekerjaan auto-generate aset (frame/poster otomatis) — status sementara
   *  per pendaftaran/pemenang; hasil PNG/PSD-nya hidup di generatedDesigns. */
  autoGenerateJobs?: Record<string, AutoGenerateJob>
  /** Pengumuman yang sedang tampil di Beranda (banner + seksi). */
  announcements: Announcement[]
  /** Notifikasi peserta dari perubahan status (untuk Cek Status). */
  notifications: ParticipantNotification[]
  homeSlides: HomeSlide[]
  /** Special Offer (promo terbatas Beranda) — publik hanya yang live,
   *  staf semua promo termasuk nonaktif/kedaluwarsa. */
  specialOffers: SpecialOffer[]
  /** Tanda penjurian bertahap (funnel) — hanya staf; publik kosong. */
  judgingMarks: JudgingMark[]
  /** Pengajuan upgrade paket — hanya staf; publik kosong (peserta
   *  melihat statusnya sendiri lewat lookup Cek Status). */
  packageUpgrades: PackageUpgrade[]
  faqs: FaqItem[]
  /** Testimoni kiriman publik yang sudah disetujui Owner. */
  testimonials: TestimonialItem[]
  /** Waktu ekspor/cadangan terakhir (ISO) + bagiannya, dari catatan server. */
  lastExportAt?: string
  lastExportSection?: string
  schemaVersion?: number
  /* LT2 (opsional — slice fondasi lt2 yang tidak ada di live; dipertahankan
     agar impor & akses state lama tidak patah sampai store/gasMap/seed
     dimigrasi ke model live): */
  /** Paket katalog kaya (tipe CatalogPackage) — bedakan dari EventPackage live di event.packages. */
  eventPackages?: CatalogPackage[]
  /** Kupon umum per event (Golden Ticket / Voucher kelolaan Owner). */
  eventCoupons?: EventCoupon[]
  /** Akun staf lt2 (dengan hash kata sandi). */
  staffUsers?: StaffUser[]
  /** Catatan sesi lt2 (bentuk lama — lihat LocalSession). */
  sessions?: LocalSession[]
  /** Laporan uji Owner (Test Mode). */
  testReports?: TestReport[]
  /** HomeConfig per event versi lt2 (live memakai event.homeConfig). */
  homeConfigs?: HomeConfig[]
  /** Alias lt2 untuk `faqs` (dipakai seed/gasMap/store lama). */
  faqItems?: FaqItem[]
  /** Meta ekspor lt2. */
  appMeta?: AppMeta
}

/* ============================================================================
 * TIPE LT2 (dipertahankan dari lt2/app/src/types.ts)
 *
 * Catatan penamaan: `EventPackage` dan `Coupon` di atas adalah tipe live
 * yang dipakai wizard daftar, keuangan, dan alur GT/VO — TIDAK diubah
 * bentuknya. Tipe di bawah memakai nama berbeda agar tidak bertabrakan:
 * `CatalogPackage` = spesifikasi paket kaya, `EventCoupon` = kupon umum
 * per event. Lihat ~/workspace/lt2/STORE_API.md untuk kontrak lengkap.
 * ========================================================================== */

export type PrizeKind = 'Piala' | 'Medali' | 'Emas' | 'Uang Tunai' | 'Piagam/Sertifikat' | 'Lainnya'

/**
 * Bentuk Prize lt2 lama (id string, field Indonesia) — JEMBATAN MIGRASI.
 * Layar live memakai `Prize` (id number, title/cashAmount/prizeType).
 * gasMap/seed/store masih membangun Prize bentuk ini sampai pekerja data
 * memigrasikan pemetaan hadiah ke `Prize` live; hapus tipe ini setelah itu.
 */
export interface PrizeLocal {
  id: string
  eventId: number
  name: string
  kind: PrizeKind
  /** Hadiah tunai (Rp). Dihitung sebagai biaya di P&L HANYA bila sudah ada pemenang. */
  cash: number
  /** Teks piala, mis. 'Piala 4 Kaki' / 'Piala Marmer'; null = hadiah tanpa piala (live: Juara Harapan & Juara Favorite null). */
  trophyText: string | null
  certificate: 'Piagam' | 'E-Piagam' | null
  scope: 'Baby' | 'Kids' | 'Semua'
  group: 'Utama' | 'Giveaway'
  sortOrder: number
  /** Khusus kind 'Medali'. */
  medalMaterial?: string
  medalFinish?: string
  /** Khusus kind 'Emas': berat dalam gram. Biaya terkait = jumlah × gram × harga/gram. */
  goldGrams?: number
  /** Baris buku biaya yang terkait (satu hadiah ↔ satu baris biaya). */
  linkedCostId?: string | null
}

/**
 * Bentuk CostItem lt2 lama (id string, kategori/status Indonesia) —
 * JEMBATAN MIGRASI. Layar live memakai `CostItem` (id number,
 * kategori/status enum live, unitBasis, totalCost). Hapus setelah
 * gasMap/seed/store termigrasi.
 */
export interface CostItemLocal {
  id: string
  eventId: number
  name: string
  category: 'Piala' | 'Sertifikat' | 'Piala Anti Zonk' | 'Voucher' | 'Golden Ticket' | 'Operasional' | 'Lainnya'
  quantity: number
  /** Harga satuan (Rp). Total baris = quantity × unitCost. */
  unitCost: number
  status: 'Rencana' | 'Sudah dibeli' | 'Sudah dibayar'
  purchaseLink?: string
  notes?: string
  /** Hadiah yang terkait (bila ada) — satu baris biaya ↔ satu hadiah. */
  prizeId?: string | null
}

/** Paket katalog kaya (tampilan publik/Admin) — bedakan dari `EventPackage` live (event.packages). */
export interface CatalogPackage {
  id: string
  eventId: number
  name: string
  price: number
  photoQuota: number
  /** 'Reguler' | 'Promo Anti Zonk' | grup lain (string bebas). */
  group: string
  trophyText?: string
  benefits: string[]
  sortOrder: number
  featured?: boolean
  active: boolean
  /** Nama ikon (12 ikon Owner + 'Otomatis'); null = otomatis dari grup. */
  icon: string | null
}

/** Metode bayar lt2 (id string) — bedakan dari `PaymentMethodItem` live (id number). */
export interface PaymentMethod {
  id: string
  eventId: number
  kind: 'QRIS' | 'Bank' | 'E-Wallet'
  label: string
  accountNumber?: string
  accountName?: string
  qrisImageKey?: string
  active: boolean
}

export type EventCouponKind = 'Golden Ticket' | 'Voucher'
export type EventCouponStatus = 'ACTIVE' | 'LOCKED' | 'REDEEMED' | 'EXPIRED'

/** Kupon umum per event — bedakan dari `Coupon` live (GT/VO terbitan pemenang). */
export interface EventCoupon {
  id: string
  eventId: number
  kind: EventCouponKind
  code: string
  /** 'full' = Golden Ticket menutup harga paket penuh (C5/OC-7 — server
   *  couponDiscount_ mengembalikan pkg.price; klien meniru di
   *  eventCouponDiscount). */
  discountType: 'fixed' | 'percent' | 'full'
  discountValue: number
  /** Id paket katalog (string) yang berlaku; kosong = semua paket. */
  appliesToPackageIds: string[]
  /** Batas klaim total; 0 = tanpa batas. */
  limit: number
  usedCount: number
  expiresAt?: string
  status: EventCouponStatus
  lockedByRegistrationId?: string | null
  /** Waktu klaim dikunci (ISO) — klaim basi >48 jam dilepas otomatis. */
  lockedAt?: string | null
}

/** Testimoni lt2 (field `body`, ada eventId) — bedakan dari `TestimonialItem` live (field `quote`). */
export interface Testimonial {
  id: string
  eventId: number
  name: string
  role: string
  eventLabel: string
  body: string
  status: TestimonialStatus
}

/** 8 seksi Beranda yang bisa dihidupkan/dimatikan Owner per event. */
export const HOME_SECTION_IDS = [
  'hero',
  'howTo',
  'packages',
  'requirements',
  'criteria',
  'prizes',
  'gallery',
  'testimonials',
] as const

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number]

/** Akun staf dengan kredensial (Owner/Admin). Beda dari `AppUser` live (tanpa kata sandi). */
export interface StaffUser {
  id: string
  name: string
  email: string
  role: 'OWNER' | 'ADMIN'
  /** Hash kata sandi format `salt$hex` (SHA-256 bersalt); null = belum diatur (first-run setup). */
  passwordHash: string | null
  active: boolean
  isPrimaryOwner?: boolean
  /** Hash bersalt kode pemulihan — kode plaintext TIDAK PERNAH disimpan. */
  recoveryCodeHash?: string | null
  recoverySalt?: string | null
  recoveryAttempts?: number
  /** Epoch ms sampai kapan verifikasi kode pemulihan terkunci (null = tidak terkunci). */
  recoveryLockedUntil?: number | null
}

/**
 * Catatan sesi lt2 lama — JEMBATAN MIGRASI. `StaffSession` (live) adalah
 * sesi token `{ token, userId, name, email, role }`; bentuk lama ini
 * dipakai `AppState.sessions` sampai store dimigrasi ke model sesi live.
 */
export interface LocalSession {
  id: string
  userId: string
  createdAt: string
  lastActiveAt: string
}

export interface TestReport {
  id: string
  eventId: number
  title: string
  body: string
  createdAt: string
}

export interface AppMeta {
  /** Waktu ekspor terakhir (ISO) — CSV per seksi / backup JSON. */
  lastExportAt?: string | null
}
