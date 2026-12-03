# STORE_API — Kontrak Fondasi lt2 (2026-12-03)

Kontrak data model + store + aturan bisnis untuk agen UI. Semua tipe ada di
`lt2/app/src/types.ts`, aksi di `lt2/app/src/store/store.tsx` (hook `useStore()`),
aturan di `lt2/app/src/lib/utils.ts`, P&L di `lt2/app/src/lib/finance.ts`,
ekspor di `lt2/app/src/lib/exportData.ts`, hashing di `lt2/app/src/lib/hash.ts`.
State tersimpan di `localStorage` key `laksha-tuah-studio-v1`, `schemaVersion = 4`.

> **Baca dulu — dua tabrakan nama.** Tipe legacy `EventPackage` (id number,
> `packageCode`/`packageName`, di `event.packages`) dan `Coupon` (GT/VO terbitan
> pemenang: `couponCode`, `couponType: FREE_3_PHOTO | VOUCHER_10K`) dipakai
> wizard daftar, keuangan, dan alur lama — **bentuknya tidak diubah**. Tipe baru
> memakai nama berbeda:
> - Spesifikasi "EventPackage" dari tugas → **`CatalogPackage`** (slice `state.eventPackages`).
> - Spesifikasi "Coupon" dari tugas → **`EventCoupon`** (slice `state.eventCoupons`).
> - Akun staf berkredensial → **`StaffUser`** (slice `state.staffUsers`); `AppUser`
>   legacy (tanpa kata sandi, slice `state.users`) tetap ada dan dicerminkan otomatis.

> **Hasil aksi.** Aksi yang bisa ditolak mengembalikan `{ ok: boolean; message: string }`
> (`ActionResult`). **UI WAJIB memeriksa `ok` sebelum toast sukses** dan menampilkan
> `message` bila `ok === false`. Aksi `void` selalu berhasil (upsert).

## 1. Tipe baru (`src/types.ts`)

### `Prize`
```ts
interface Prize {
  id: string; eventId: number; name: string
  kind: 'Piala' | 'Medali' | 'Emas' | 'Uang Tunai' | 'Piagam/Sertifikat' | 'Lainnya'
  cash: number                       // Rp; dihitung sebagai biaya P&L HANYA bila ada pemenang
  trophyText: string                 // mis. 'Piala 4 Kaki' / 'Piala Marmer'
  certificate: 'Piagam' | 'E-Piagam' | null
  scope: 'Baby' | 'Kids' | 'Semua'
  group: 'Utama' | 'Giveaway'
  sortOrder: number
  medalMaterial?: string; medalFinish?: string   // khusus kind 'Medali'
  goldGrams?: number                             // khusus kind 'Emas'; biaya = jml × gram × harga/gram
  linkedCostId?: string | null                   // baris buku biaya terkait (1 hadiah ↔ 1 baris)
}
```

### `CatalogPackage` — paket katalog kaya (bukan `EventPackage` legacy)
```ts
interface CatalogPackage {
  id: string; eventId: number; name: string; price: number; photoQuota: number
  group: string                    // 'Reguler' | 'Promo Anti Zonk' | bebas
  trophyText?: string; benefits: string[]; sortOrder: number
  featured?: boolean; active: boolean
  icon: string | null              // nama ikon (12 ikon Owner + 'Otomatis'); null = otomatis
}
```
Seed: id `cat-<eventId>-<packageCode>` (mis. `cat-3-REG_1`). Kedua paket Anti Zonk
membawa benefit `'Free Ongkir Pulau Jawa'`.

### `PaymentMethod`
```ts
interface PaymentMethod {
  id: string; eventId: number; kind: 'QRIS' | 'Bank' | 'E-Wallet'; label: string
  accountNumber?: string; accountName?: string; qrisImageKey?: string; active: boolean
}
```

### `CostItem`
```ts
type CostCategory = 'Piala' | 'Sertifikat' | 'Piala Anti Zonk' | 'Voucher' | 'Golden Ticket' | 'Operasional' | 'Lainnya'
type CostStatus = 'Rencana' | 'Sudah dibeli' | 'Sudah dibayar'
interface CostItem {
  id: string; eventId: number; name: string; category: CostCategory
  quantity: number; unitCost: number   // total baris = quantity × unitCost
  status: CostStatus; purchaseLink?: string; notes?: string
  prizeId?: string | null
}
```

### `EventCoupon` — kupon umum per event (bukan `Coupon` legacy)
```ts
type EventCouponKind = 'Golden Ticket' | 'Voucher'
type EventCouponStatus = 'ACTIVE' | 'LOCKED' | 'REDEEMED' | 'EXPIRED'
interface EventCoupon {
  id: string; eventId: number; kind: EventCouponKind; code: string
  discountType: 'fixed' | 'percent'; discountValue: number
  appliesToPackageIds: string[]   // id CatalogPackage (string); KOSONG = semua paket
  limit: number                   // batas klaim total; 0 = tanpa batas
  usedCount: number; expiresAt?: string; status: EventCouponStatus
  lockedByRegistrationId?: string | null; lockedAt?: string | null  // klaim basi >48 jam dilepas
}
```

### Konten & beranda
```ts
interface Announcement { id: string; eventId: number; title: string; body: string;
  kind: 'info' | 'penutupan' | 'pemenang' | 'urgent'; startAt?: string; endAt?: string }
interface ParticipantNotification { id: string; registrationId: string; message: string; createdAt: string; read?: boolean }
interface HomeSlide { id: string; eventId: number; imageKey: string; alt: string; sortOrder: number; visible: boolean }
interface FaqItem { id: string; eventId: number; question: string; answer: string; sortOrder: number }
type TestimonialStatus = 'PENDING' | 'APPROVED' | 'HIDDEN'
interface Testimonial { id: string; eventId: number; name: string; role: string; eventLabel: string; body: string; status: TestimonialStatus }
// Testimoni HANYA dari slice state.testimonials — tidak ada contoh hardcode di mana pun.
interface HomeConfig {
  eventId: number; heroTitle?: string; heroText?: string; ctaLabel?: string
  sections: Record<string, boolean>   // 8 kunci: hero, howTo, packages, requirements, criteria, prizes, gallery, testimonials
  howToSteps: string[]; categoryNote?: string; contactTitle?: string; contactText?: string
}
const HOME_SECTION_IDS = ['hero','howTo','packages','requirements','criteria','prizes','gallery','testimonials'] as const
```

### Staf, sesi, laporan uji, meta
```ts
interface StaffUser {
  id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'
  passwordHash: string | null   // format `salt$hex` (SHA-256 bersalt); null = belum diatur (first-run setup)
  active: boolean; isPrimaryOwner?: boolean
  recoveryCodeHash?: string | null; recoverySalt?: string | null   // HANYA hash kode pemulihan yang disimpan
  recoveryAttempts?: number; recoveryLockedUntil?: number | null   // epoch ms
}
interface StaffSession { id: string; userId: string; createdAt: string; lastActiveAt: string }
interface TestReport { id: string; eventId: number; title: string; body: string; createdAt: string }
interface AppMeta { lastExportAt?: string | null }   // state.appMeta
```

### Perluasan tipe lama
```ts
// Winner (tambahan; selectedPhotoId kini opsional — null/kosong = foto pertama peserta)
selectedPhotoId?: string | null
prizeId?: string | null
recipientName?: string; addressLine?: string; districtCity?: string; postalCode?: string; recipientPhone?: string
shippingSubmittedBy?: 'WINNER' | 'ADMIN' | null; shippingSubmittedAt?: string | null
// shippingAddress: string — string berlabel hasil formatWinnerAddress(), ditulis submitWinnerAddress.

// Registration (tambahan)
isTwin?: boolean; twinName?: string            // kembar = SATU entri (satu paket/nomor/kuota)
paymentMethodId?: string | null; paymentMethodLabel?: string  // label 'Lainnya' bila tidak ada metode
// couponId sudah ada (legacy Coupon). EventCoupon TIDAK dipakai oleh addRegistration.

// Coupon legacy (tambahan opsional — agar couponDiscount bisa menghormati daftar paket)
appliesToPackageIds?: string[]; lockedAt?: string | null
```

### Slice baru di `AppState`
`prizes`, `eventPackages` (`CatalogPackage[]`), `paymentMethods`, `costItems`,
`eventCoupons`, `announcements`, `notifications`, `homeSlides`, `faqItems`,
`testimonials`, `homeConfigs`, `staffUsers`, `sessions`, `testReports`,
`appMeta?: AppMeta`. Semua default `[]` (seed/migrasi). Migrasi v3→v4 di `loadState`:
`eventPackages` diturunkan dari paket legacy bila kosong (Anti Zonk dapat benefit
Free Ongkir), `staffUsers` diturunkan dari `users` (password `null`), `homeConfigs`
default per event.

## 2. Aksi store (`useStore()`)

### Hadiah / paket / metode bayar / buku biaya
| Aksi | Tanda tangan | Perilaku |
|---|---|---|
| `savePrize` | `(prize: Prize) => void` | Upsert + audit. |
| `deletePrize` | `(id: string) => void` | Hapus hadiah; baris biaya terkait dilepas kaitannya (tidak dihapus). |
| `linkPrizeCost` | `(prizeId: string, costId: string) => void` | Taut dua arah (`prize.linkedCostId` + `cost.prizeId`); kaitan lama di sisi mana pun dibersihkan. |
| `unlinkPrizeCost` | `(prizeId: string) => void` | Lepas kaitan dua arah. |
| `saveCatalogPackage` | `(pkg: CatalogPackage) => void` | Upsert + audit. |
| `deleteCatalogPackage` | `(id: string) => ActionResult` | **Ditolak** bila paket dipakai pendaftar (cocok via paket legacy berkode sama di event itu) — "Nonaktifkan saja." **Ditolak** bila itu paket aktif terakhir event. |
| `setCatalogPackageActive` | `(id: string, active: boolean) => ActionResult` | Nonaktifkan **ditolak** bila itu paket aktif terakhir event. |
| `savePaymentMethod` | `(method: PaymentMethod) => void` | Upsert + audit. |
| `deletePaymentMethod` | `(id: string) => ActionResult` | **Ditolak** bila dipakai pendaftar (`registration.paymentMethodId`) atau metode aktif terakhir event. |
| `setPaymentMethodActive` | `(id: string, active: boolean) => ActionResult` | Nonaktifkan **ditolak** bila itu metode aktif terakhir event. |
| `saveCostItem` | `(item: CostItem) => void` | Upsert. |
| `deleteCostItem` | `(id: string) => void` | Hapus baris; `prize.linkedCostId` yang menunjuknya dibersihkan. |

### Kupon event
| Aksi | Tanda tangan | Perilaku |
|---|---|---|
| `saveEventCoupon` | `(coupon: EventCoupon) => void` | Upsert + audit. |
| `deleteEventCoupon` | `(id: string) => void` | Hapus. |
| `claimEventCoupon` | `(code: string, packageId: number \| string) => { ok, coupon?, message }` | Cari kode (case-insensitive) → cek aktif/limit/kedaluwarsa/`appliesToPackageIds` → kunci (`LOCKED` + `lockedAt`). Ditolak bila sedang dikunci pendaftar lain. |
| `releaseEventCoupon` | `(id: string) => ActionResult` | Lepas klaim manual (`LOCKED` → `ACTIVE`, atau `EXPIRED` bila `usedCount >= limit`). Hanya bila sedang `LOCKED`. |
| `redeemEventCoupon` | `(id: string) => ActionResult` | `LOCKED` → `REDEEMED`, `usedCount + 1`. |
| `releaseStaleEventCouponClaims` | `() => number` | Lepas klaim basi **>48 jam** (kupon legacy + event). Kembalikan jumlah yang dilepas. |

### Konten
| Aksi | Tanda tangan | Perilaku |
|---|---|---|
| `saveAnnouncement` / `deleteAnnouncement` | `(a: Announcement) => void` / `(id) => void` | Upsert/hapus (+ audit saat simpan). |
| `saveHomeSlide` / `deleteHomeSlide` | sama | Upsert/hapus. |
| `saveFaqItem` / `deleteFaqItem` | sama | Upsert/hapus. |
| `saveTestimonial` | `(t: Testimonial) => ActionResult` | **Ditolak** bila `validateTestimonial` gagal (gibberish). |
| `setTestimonialStatus` | `(id, status: TestimonialStatus) => void` | Ubah `PENDING`/`APPROVED`/`HIDDEN`. |
| `saveHomeConfig` | `(config: HomeConfig) => void` | Upsert per `eventId` + audit. |
| `restoreHomeConfig` | `(eventId: number) => void` | Kembalikan ke `defaultHomeConfig(eventId)` + audit. |

### Notifikasi
`markNotificationRead(id)`, `markAllNotificationsRead(registrationId?)`,
`clearNotifications(registrationId?)` — semua `void`. Notifikasi **otomatis tercatat**
pada setiap perubahan status peserta: `approveRegistration`, `rejectRegistration`,
`setRegistrationStatus`, `markPosted`, `publishWinners` (per pemenang),
`updateWinner`/`updateFulfillment` saat `COMPLETED`.

### Staf & auth
| Aksi | Tanda tangan | Perilaku |
|---|---|---|
| `saveStaffUser` | `(user: StaffUser) => void` | Upsert + cermin ke `state.users` (AppUser) + audit. |
| `deleteStaffUser` | `(id: string) => ActionResult` | **Ditolak** bila Owner utama atau Owner aktif terakhir. |
| `loginStaff` | `(email: string, password: string) => ActionResult` | Email case-insensitive; akun nonaktif / kata sandi belum diatur / salah → ditolak. Berhasil: `currentRole`/`currentUser` terisi + `StaffSession` baru dicatat. |
| `changeOwnPassword` | `(userId, oldPassword, newPassword) => ActionResult` | Kata sandi lama harus benar; baru minimal 8 karakter. |
| `setPassword` | `(userId, newPassword) => ActionResult` | **Hanya Owner** (`currentRole === 'OWNER'`); minimal 8 karakter. |
| `issueRecoveryCode` | `(userId: string) => { ok, code?, message }` | **Hanya Owner.** Kembalikan kode `XXXX-XXXX-XXXX-XXXX` (16 karakter, alfabet tanpa 0/O/1/I/l) **SEKALI** — yang disimpan hanya `hashRecoveryCode(code, salt)` + salt. |
| `verifyRecoveryCode` | `(userId: string, code: string) => ActionResult` | Benar → **kode dibakar** (hash/salt dihapus, sekali pakai). Salah → `recoveryAttempts + 1`; **5x salah → kunci 30 menit** (`recoveryLockedUntil`). |

> Catatan keamanan: `login(role)` demo lama dan `addUser`/`removeUser` (AppUser)
> tetap ada untuk kompatibilitas; `logout()` juga menghapus sesi staf user tersebut.
> `passwordHash` memakai format `salt$hex` (lihat `src/lib/hash.ts`).

### Event
- `duplicateEvent(eventId: number): number | null` — salin DRAFT baru: paket legacy +
  paket katalog + hadiah (kind dipertahankan) + metode bayar + template + FAQ +
  HomeConfig + **struktur buku biaya dengan harga direset Rp 0 / `Rencana`** (kaitan
  hadiah↔biaya dipetakan ulang ke id baru). **TIDAK menyalin**: pendaftaran, pemenang,
  kupon (legacy + event), desain. Kembalikan id event baru (`null` bila sumber tak ada).
- `setEventStatus(eventId, status): ActionResult` — **baru: mengembalikan hasil.**
  Re-OPEN (`status === 'OPEN'`) **ditolak** bila event sudah punya pemenang
  ("Cabut pemenang terlebih dahulu…"). Panggil lama yang mengabaikan hasil tetap kompilasi.
- `createEvent` tetap seperti dulu (paket legacy via `makePackages` + paket katalog +
  HomeConfig default untuk event baru).

### Data uji / laporan uji / hapus pendaftaran
| Aksi | Tanda tangan | Perilaku |
|---|---|---|
| `seedTestData` | `(eventId: number) => { ok, message, adminPassword? }` | **Hanya Owner.** Hanya pada event **DRAFT yang judulnya mengandung kata utuh TEST** (case-insensitive). **Menolak jalan kedua** (sudah ada pendaftar `Uji*`). Seed: ~10 pendaftar dummy `Uji*` di **semua 6 status** incl. satu entri kembar (`isTwin`, `twinName`), hadiah Medali + Emas 1 gram, 3 metode bayar dummy (QRIS/Bank/E-Wallet), kupon Golden Ticket + Voucher, 1 pengumuman, FAQ, testimoni, baris biaya terisi, 1 Admin dummy (`uji-admin@laksha.test`) dengan kata sandi acak yang **dikembalikan sekali** via `adminPassword` (tidak pernah disimpan plaintext). |
| `deleteRegistration` | `(id: string) => ActionResult` | **Ditolak** bila pendaftaran sudah jadi pemenang. Berhasil: hapus pendaftaran + **lepas kupon terkunci** (legacy `LOCKED` → `ACTIVE`; event `LOCKED` → `ACTIVE`/`EXPIRED`) + hapus notifikasinya + audit. |
| `deleteTestEvent` | `(eventId: number) => ActionResult` | Hanya event **DRAFT + judul TEST**. Hapus event + **seluruh datanya** (pendaftaran, pemenang, kupon, hadiah, paket, metode bayar, biaya, pengumuman, slide, FAQ, testimoni, HomeConfig, laporan uji, desain) **termasuk akun Admin uji**. |
| `saveTestReport` / `deleteTestReport` | `(report: TestReport) => void` / `(id) => void` | Upsert/hapus (+ audit saat simpan). |
| `listTestReports` | `(eventId: number) => TestReport[]` | Daftar laporan uji satu event. |

### Ekspor
- `exportCsv(section: 'registrations' | 'winners' | 'costs' | 'finance', eventId = 0): { filename, content }` — CSV per seksi; **mencatat `appMeta.lastExportAt`**.
- `exportBackup(): { filename, content }` — backup JSON lengkap (`{ exportedAt, schemaVersion, state }`); **mencatat `appMeta.lastExportAt`**.
- Implementasi CSV/JSON di `src/lib/exportData.ts` (`buildSectionCsv`, `buildBackupJson`).

### Alamat pemenang
- `submitWinnerAddress(winnerId: string, whatsappNumber: string, input: WinnerAddressInput): { ok, message, errors? }`
  - **Hanya pemenang, via kecocokan WA EKS AK** (normalisasi `08`/`+62`/`62`; bukan substring/nama).
  - Validasi: semua field wajib, kode pos tepat 5 digit, HP format Indonesia.
  - Simpan field terstruktur + string berlabel (`formatWinnerAddress`) ke `winner.shippingAddress`,
    `shippingSubmittedBy: 'WINNER'`, `shippingSubmittedAt: now`.
  - **Ditolak** bila fulfillment sudah `COMPLETED` (alamat terkunci).
  - Admin tetap memakai `updateWinner` langsung (halaman Pengiriman).
- `updateWinner(id, patch: Partial<Winner>)` — bila `patch.selectedPhotoId` diberikan,
  divalidasi milik peserta itu; **tidak valid / kosong → foto pertama peserta**.
- `updateFulfillment(id, status: FulfillmentStatus, trackingNumber?)` — wrapper bernama
  untuk alur pengiriman; `COMPLETED` memindahkan pendaftaran pemenang `JUDGED → FULFILLED`
  (sama seperti `updateWinner` dengan `fulfillmentStatus: 'COMPLETED'`) + notifikasi.

## 3. Aturan (`src/lib/utils.ts`)

| Helper | Tanda tangan | Perilaku |
|---|---|---|
| `normalizeWa` | `(wa: string) => string` | Ke bentuk `62...` (`08`→`62`, `+62`→`62`, hapus spasi/strip). |
| `validateWaNumber` | `(wa) => { ok, message? }` | Diawali `08` atau `+62`/`62`, total 9–14 digit. |
| `findRegistrationByWa` | `(regs, wa) => Registration \| undefined` | **Exact match saja** (setelah normalisasi). Bukan substring/nama. |
| `isDuplicateRegistration` | `(regs, eventId, name, ig, excludeId?) => boolean` | Nama + IG sama (case-insensitive, `@` diabaikan) pada event sama. `REJECTED` dikecualikan. **Hanya helper validasi UI** — `addRegistration` sengaja TIDAK menolak duplikat (test lama memakai salinan pendaftaran). |
| `checkPhotoQuota` | `(count, quota) => { ok, message? }` | Jumlah foto harus **tepat sama** dengan kuota paket. |
| `validateAgeAtEvent` | `(birthDate, openDate) => { ok, months, message? }` | Usia dihitung dari **tanggal buka event**; >156 bulan (>13 th) ditolak. |
| `couponDiscount` | `(coupon: Coupon \| null, pkg: EventPackage) => number` | Legacy: `FREE_3_PHOTO` menutup harga penuh; **bila kupon membawa `appliesToPackageIds`, berlaku untuk paket-paket itu** (kode atau id); tanpa daftar → hanya `REG_3` (legacy). Voucher → `min(discountValue, harga)`. |
| `eventCouponDiscount` | `(coupon, pkg: { id, price }) => number` | Kupon event untuk **paket APAPUN** (tidak ada hardcode): `appliesToPackageIds` kosong = semua paket; `fixed` → `min(nilai, harga)`; `percent` → `min(harga, round(harga × % / 100))`, % dijepit 0–100. |
| `checkCooldown` | `(childName, instagram, currentEventNumber, winners, events, registrations) => CooldownResult` | Pemenang **Best of the Best** diblokir daftar reguler selama 3 event (`nextEvent = winEvent + 3`). |
| `validateTestimonial` | `(body) => { ok, message? }` | Tolak gibberish: <4 kata bermakna (kata = mengandung ≥2 huruf), atau tanpa spasi. Pesan: "Testimoni terlalu pendek atau tidak jelas. Tulis minimal 4 kata yang bermakna tentang pengalaman Anda." |
| `ctaForStatus` | `(status) => string` | `OPEN`→`Daftar`, `ANNOUNCED`→`Lihat Pemenang`, `CLOSED_JUDGING`→`Lihat Galeri Peserta`, `ARCHIVED`→`Lihat Pemenang`, `DRAFT`→`Segera Hadir`. |
| `canReopenEvent` | `(eventId, winners) => { ok, message? }` | `ok: false` bila event sudah punya pemenang. Dipakai guard `setEventStatus`. |
| `resolveWinnerPhoto` | `(regs, registrationId, photoId?) => string` | Foto terpilih bila milik peserta; bila tidak → foto pertama; tanpa foto → `''`. |
| `validateWinnerAddress` | `(input: WinnerAddressInput) => { ok, errors }` | Semua field wajib (alamat ≥10 karakter), kode pos 5 digit, HP Indonesia. |
| `formatWinnerAddress` | `(input) => string` | String berlabel 5 baris (`Penerima/Alamat/Kecamatan/Kota/Kode Pos/No. HP`). |
| `isTestEventTitle` | `(title) => boolean` | Mengandung kata utuh `TEST` (`/\bTEST\b/i`). |
| `staleLockedCouponIds` | `(coupons, nowMs?) => string[]` | Id kupon `LOCKED` lebih dari 48 jam (`STALE_CLAIM_MS`). |
| `eventCouponClaimError` | `(coupon \| undefined, packageId, nowMs?) => string \| null` | Pesan penolakan klaim kupon event (tidak ada/tidak aktif/kuota habis/kedaluwarsa/paket tidak berlaku), `null` bila boleh diklaim. |
| `defaultHomeConfig` | `(eventId) => HomeConfig` | Semua 8 seksi aktif, 4 langkah cara ikut default. |
| `WinnerAddressInput` | `{ recipientName, addressLine, districtCity, postalCode, recipientPhone }` | Tipe input alamat pemenang. |

## 4. P&L — `buildFinance(state, eventId = 0)` (`src/lib/finance.ts`)

**Satu-satunya** sumber perhitungan keuangan (dipakai Keuangan + Histori). Field baru di
`FinanceSummary`: `costItemsTotal`, `excludedCosts`, `prizeCash`, `totalCosts`,
`breakEvenRegistrations`, `mode: 'Aktual' | 'Prakiraan'`, `verdict: 'Untung' | 'Impas' | 'Rugi'`.
Field lama dipertahankan (`prizes` = jumlah `cashPrize` Winner; `gross`/`discount`/`net`
dari pendaftar disetujui; `byPayment`/`byPackage`/`monthly`/`avgOrder`/`antiZonk`/`regular`).

Aturan:
- Pemasukan = omzet bersih pendaftar disetujui (kotor − diskon).
- Biaya buku biaya = baris berstatus `Sudah dibeli`/`Sudah dibayar`, **KECUALI kategori
  `Voucher` dan `Golden Ticket`** (nilainya sudah tercermin sebagai diskon — jangan
  dihitung dua kali). Nilai yang dikecualikan dilaporkan di `excludedCosts`.
- Hadiah tunai (`Prize.cash`) dihitung sebagai biaya **HANYA bila sudah ada pemenang**
  untuk hadiah itu (cocok via `winner.prizeId`, lalu nama hadiah); **satu hadiah
  dihitung maksimal sekali**. Pemenang lama tanpa baris `Prize` memakai `winner.cashPrize`.
- `totalCosts = costItemsTotal + prizeCash`; `profit = net − totalCosts`;
  `margin = round(profit / net × 100)`; `breakEvenRegistrations = ceil(totalCosts / avgOrder)`
  (0 bila `avgOrder` 0).
- `mode`: `Aktual` bila event `CLOSED_JUDGING`/`ANNOUNCED`/`ARCHIVED` (atau semua event
  final bila tanpa `eventId`), selain itu `Prakiraan`. `verdict` dari tanda `profit`.

## 5. Hashing (`src/lib/hash.ts`, murni TS — tanpa `node:crypto`/`crypto.subtle`)

- `sha256Hex(input: string): string` — SHA-256 standar (FIPS 180-4), hex lowercase.
- `randomRecoveryCode(): string` — `XXXX-XXXX-XXXX-XXXX`, alfabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- `normalizeRecoveryCode(code): string`, `randomSalt(): string`,
  `hashRecoveryCode(code, salt): string` — `sha256Hex(salt + ':' + kodeNormalisasi)`.
- `hashPassword(password): string` — format simpan `salt$hex`; `verifyPassword(password, stored): boolean`.
- `randomPassword(length = 12): string` — huruf+angka tanpa karakter ambigu.

## 6. Seed (`src/data/seed.ts`, `schemaVersion: 4`)

Seed lama **tidak diubah** (Event Ke-3 OPEN dst.). Tambahan:
- `makePrizes(eventId)` — 6 hadiah SOP Event Ke-3 (Best of the Best Rp 200rb, Juara Umum
  Rp 100rb, Juara Harapan Rp 75rb, Juara Favorite Rp 50rb, Best Popular, Giveaway 3 Piala Marmer).
- `makeCostItems(eventId, prizes)` — **11 baris Rp 0 / `Rencana`**: 6 terkait ke 6 hadiah;
  tanpa kaitan: Piala Anti Zonk, E-Piagam, Voucher (20), Golden Ticket (20), Operasional.
  `Prize.linkedCostId` ditaut balik.
- `makeCatalogPackages(eventId)` — cermin `makePackages` dengan benefit/grup/ikon
  (id `cat-<eventId>-<packageCode>`); `makeFaqItems(eventId)` — 3 FAQ Event Ke-3.
- `paymentMethods`, `eventCoupons`, `announcements`, `testimonials`: **kosong** (baris asli saja).
- `staffUsers`: Owner + Admin dari `users`, `passwordHash: null` (first-run setup).
- `homeConfigs`: `defaultHomeConfig` per event. `appMeta: { lastExportAt: null }`.
- Helper baru yang bisa dipakai ulang: `makeCatalogPackages`, `makePrizes`,
  `makeCostItems`, `makeFaqItems`.

## 7. Identitas visual (di `lt2/app/AGENTS.md`)

Kanvas krim `#FAF6EF`, marun dusty `#7C1D3E` / dalam `#5E142E`, emas `#BD8A24` /
pucat `#EAD9A8`, **Inter saja, self-hosted via `@fontsource/inter`** (tanpa Google Fonts),
label sentence-case, bingkai foto **rounded-rectangle (rim marun + pita emas)**,
**TIDAK ADA bentuk arch**. (Dulu oranye `#ee7d0c`.) Dependensi `@fontsource/inter`
sudah terpasang di `package.json`; **agen UI yang mengimpor bobot fontnya**
(mis. `@fontsource/inter/400.css` dst. di `main.tsx`/`index.css`).

## 8. Yang TIDAK dilakukan / batasan untuk agen UI

- **Tidak menyentuh**: `src/App.tsx`, `src/components/*`, `src/features/*`,
  `src/index.css`, `src/lib/psdEngine.ts`, `src/lib/canvasEngine.ts`,
  `src/lib/assetGenerator.ts`, artefak live, data/password live.
- `Testimoni.tsx` publik masih memakai data statis di komponen (catatan AGENTS.md lama) —
  **agen UI wajib menggantinya dengan `state.testimonials`** (slice sudah tersedia, seed kosong).
- `addRegistration` **tidak** menegakkan duplikat/kuota/usia/WA di store — panggil helper
  §3 dari wizard (`Daftar.tsx`/`Manual.tsx`) sebelum `addRegistration`.
- `Registration.couponId` hanya merujuk kupon legacy. Alur klaim `EventCoupon` di wizard
  (klaim → kunci → tebus saat approve) belum dirangkaikan ke `addRegistration` —
  agen UI yang merangkaikannya memakai `claimEventCoupon`/`redeemEventCoupon`/`releaseEventCoupon`.
- `setPassword`/`issueRecoveryCode` butuh `currentRole === 'OWNER'`; tidak ada alur
  "lupa kata sandi tanpa Owner login" — Owner menerbitkan kode pemulihan selagi login.
- `vite build` sengaja **tidak** dijalankan di tugas ini (koordinator yang menjalankan);
  `tsc` bersih, `npm test` 129/129, `npm run test:smoke` 27/27 (2026-12-03).
