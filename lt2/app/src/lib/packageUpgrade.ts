/**
 * Upgrade Paket (2026-12-13) — logika murni, cermin aturan server
 * (Code.gs packageUpgradeEligibility_/upgradeAmountDue_).
 *
 * Aturan uang: nilai paket awal PENUH dikreditkan — termasuk diskon
 * kupon/promo yang sudah dipakai (diskon tidak hangus, kupon tidak
 * bisa dipakai ulang). Sisa bayar = harga paket tujuan - nilai paket
 * awal (originalAmount). Total uang masuk = yang sudah dibayar + sisa
 * = harga tujuan - diskon awal, persis finalAmount baru sesudah
 * disetujui: omzet tercatat sekali, tidak dobel.
 *
 * Batas aman: hanya event OPEN, pendaftaran REGISTERED/PUBLISHED,
 * paket tujuan aktif di event yang sama dan lebih mahal, satu
 * pengajuan PENDING per peserta.
 */
import type { AppState, EventPackage, PackageUpgrade, Registration } from '../types'
import { normalizeWa } from './utils'

/** Sisa bayar upgrade: harga tujuan - nilai paket awal penuh. */
export const upgradeAmountDue = (
  reg: Pick<Registration, 'originalAmount'>,
  toPrice: number,
): number => toPrice - reg.originalAmount

export interface UpgradeOption {
  /** Id paket tujuan: id server (string) di mode GAS, id lokal (string angka) di mode lokal. */
  id: string
  name: string
  price: number
  photoQuota: number
  trophyText: string
  amountDue: number
}

export interface UpgradePaymentMethod {
  id: string
  kind: string
  label: string
  accountNumber: string
  accountName: string
  /** Kunci gambar QRIS metode ini (kosong untuk transfer biasa). */
  qrisImageKey: string
  sortOrder?: number
}

/**
 * Verifikasi identitas kuat aksi upgrade sensitif (2026-12-13, temuan
 * user): Cek Status bisa dibuka siapa pun yang tahu nomor WA / nomor
 * peserta, jadi mengajukan upgrade dan menambah foto wajib membuktikan
 * kepemilikan dengan nomor WA pendaftaran + tanggal lahir anak yang
 * cocok persis. Server menegakkan aturan yang sama (+ batas percobaan
 * + audit); ini cermin mode lokal. Pesan gagal GENERIK — tidak
 * membocorkan data mana yang salah.
 */
export const UPGRADE_IDENTITY_FAIL_MESSAGE =
  'Verifikasi identitas gagal. Periksa nomor WhatsApp dan tanggal lahir anak yang dipakai saat mendaftar, lalu coba lagi.'

export const verifyUpgradeIdentity = (
  reg: Pick<Registration, 'whatsappNumber' | 'birthDate'>,
  whatsappNumber: string,
  childBirthDate: string,
): { ok: boolean; message: string } => {
  const waOk = !!whatsappNumber.trim()
    && normalizeWa(reg.whatsappNumber) === normalizeWa(whatsappNumber)
  const dobOk = !!childBirthDate.trim()
    && childBirthDate.trim().slice(0, 10) === String(reg.birthDate ?? '').slice(0, 10)
  return waOk && dobOk
    ? { ok: true, message: '' }
    : { ok: false, message: UPGRADE_IDENTITY_FAIL_MESSAGE }
}

export interface UpgradeLatest {
  id: string
  status: string
  fromPackageName: string
  toPackageName: string
  amountDue: number
  /** Foto tambahan formulir upgrade yang menunggu verifikasi Admin. */
  pendingPhotoCount: number
  rejectionReason: string
  createdAt: string
  decidedAt: string
}

/** Info upgrade satu hasil Cek Status (bentuk sama dari server GAS
 *  lookupRegistration maupun perhitungan lokal). */
export interface UpgradeInfo {
  eligible: boolean
  reason: string
  currentPackageName: string
  /** Nilai paket awal penuh yang dikreditkan (originalAmount). */
  currentAmount: number
  /** Yang benar-benar sudah dibayar (finalAmount). */
  paidAmount: number
  /** Diskon kupon/promo awal yang tetap berlaku. */
  discountKept: number
  options: UpgradeOption[]
  paymentMethods: UpgradePaymentMethod[]
  photoCount: number
  photoQuota: number
  canAddPhotos: boolean
  latest: UpgradeLatest | null
}

/** Maks foto tambahan dalam formulir daftar-ulang upgrade: selisih
 *  kuota paket tujuan terhadap foto lomba yang sudah ada (server
 *  menegakkan batas yang sama). */
export const upgradeMaxAdditionalPhotos = (
  photoCount: number,
  toPhotoQuota: number,
): number => Math.max(0, toPhotoQuota - photoCount)

/** Opsi upgrade dari daftar paket lokal: aktif, event sama, lebih mahal. */
export const upgradeOptionsFor = (
  reg: Registration,
  packages: EventPackage[],
): UpgradeOption[] => packages
  .filter((p) => p.eventId === reg.eventId && p.isActive && p.id !== reg.packageId
    && upgradeAmountDue(reg, p.price) > 0)
  .sort((a, b) => a.price - b.price || a.sortOrder - b.sortOrder)
  .map((p) => ({
    id: String(p.id),
    name: p.packageName,
    price: p.price,
    photoQuota: p.photoQuota,
    trophyText: p.trophyText ?? '',
    amountDue: upgradeAmountDue(reg, p.price),
  }))

/** Pengajuan upgrade terakhir satu pendaftaran dari state lokal. */
export const latestUpgradeFor = (
  upgrades: PackageUpgrade[] | undefined,
  registrationId: string,
): PackageUpgrade | null => {
  let latest: PackageUpgrade | null = null
  for (const u of upgrades ?? []) {
    if (u.registrationId === registrationId) latest = u
  }
  return latest
}

/** Info upgrade mode lokal (cermin packageUpgradeInfo_ server). */
export const localUpgradeInfo = (state: AppState, reg: Registration): UpgradeInfo => {
  const event = state.events.find((e) => e.id === reg.eventId)
  const pkg = event?.packages.find((p) => p.id === reg.packageId)
  const options = upgradeOptionsFor(reg, event?.packages ?? [])
  const latest = latestUpgradeFor(state.packageUpgrades, reg.id)
  const photoQuota = pkg?.photoQuota ?? reg.photos.length
  let reason = ''
  if (!event || event.status !== 'OPEN') reason = 'Upgrade paket hanya bisa selama pendaftaran event masih dibuka.'
  else if (reg.status === 'PENDING_VERIFY') reason = 'Upgrade bisa diajukan setelah pendaftaran terverifikasi Admin.'
  else if (reg.status !== 'REGISTERED' && reg.status !== 'PUBLISHED') reason = 'Upgrade paket sudah tidak bisa diajukan pada tahap ini.'
  else if (latest?.status === 'PENDING') reason = 'Pengajuan upgrade sedang menunggu verifikasi Admin.'
  else if (options.length === 0) reason = 'Paketmu sudah yang tertinggi di event ini.'
  return {
    eligible: !reason,
    reason,
    currentPackageName: pkg?.packageName ?? reg.packageName ?? '',
    currentAmount: reg.originalAmount,
    paidAmount: reg.finalAmount,
    discountKept: reg.discountAmount,
    options,
    paymentMethods: state.paymentMethods
      .filter((m) => m.eventId === reg.eventId && m.isActive)
      .map((m) => ({
        id: String(m.id), kind: m.methodType, label: m.label,
        accountNumber: m.detail ?? '', accountName: m.accountName ?? '',
        qrisImageKey: m.qrisImageKey ?? '', sortOrder: m.sortOrder,
      })),
    photoCount: reg.photos.length,
    photoQuota,
    canAddPhotos: !!event && event.status === 'OPEN'
      && (reg.status === 'REGISTERED' || reg.status === 'PUBLISHED')
      && reg.photos.length < photoQuota,
    latest: latest ? {
      id: latest.id, status: latest.status,
      fromPackageName: latest.fromPackageName, toPackageName: latest.toPackageName,
      amountDue: latest.amountDue,
      pendingPhotoCount: latest.status === 'PENDING' ? (latest.pendingPhotoIds?.length ?? 0) : 0,
      rejectionReason: latest.rejectionReason ?? '',
      createdAt: latest.createdAt, decidedAt: latest.decidedAt ?? '',
    } : null,
  }
}

/** Normalisasi info upgrade dari server (lookup GAS) — nilai liar
 *  tidak boleh merusak Cek Status. */
export const normalizeUpgradeInfo = (raw: unknown): UpgradeInfo | null => {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
  const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
  const options = Array.isArray(r.options) ? r.options.map((o) => {
    const x = (o ?? {}) as Record<string, unknown>
    return {
      id: str(x.id), name: str(x.name), price: num(x.price),
      photoQuota: num(x.photoQuota), trophyText: str(x.trophyText),
      amountDue: num(x.amountDue),
    }
  }).filter((o) => o.id && o.amountDue > 0) : []
  const paymentMethods = Array.isArray(r.paymentMethods) ? r.paymentMethods.map((o) => {
    const x = (o ?? {}) as Record<string, unknown>
    return {
      id: str(x.id), kind: str(x.kind), label: str(x.label),
      accountNumber: str(x.accountNumber), accountName: str(x.accountName),
      qrisImageKey: str(x.qrisImageKey), sortOrder: num(x.sortOrder) || undefined,
    }
  }).filter((m) => m.id) : []
  const latestRaw = (r.latest && typeof r.latest === 'object')
    ? r.latest as Record<string, unknown> : null
  return {
    eligible: r.eligible === true,
    reason: str(r.reason),
    currentPackageName: str(r.currentPackageName),
    currentAmount: num(r.currentAmount),
    paidAmount: num(r.paidAmount),
    discountKept: num(r.discountKept),
    options,
    paymentMethods,
    photoCount: num(r.photoCount),
    photoQuota: num(r.photoQuota),
    canAddPhotos: r.canAddPhotos === true,
    latest: latestRaw ? {
      id: str(latestRaw.id), status: str(latestRaw.status),
      fromPackageName: str(latestRaw.fromPackageName),
      toPackageName: str(latestRaw.toPackageName),
      amountDue: num(latestRaw.amountDue),
      pendingPhotoCount: num(latestRaw.pendingPhotoCount),
      rejectionReason: str(latestRaw.rejectionReason),
      createdAt: str(latestRaw.createdAt), decidedAt: str(latestRaw.decidedAt),
    } : null,
  }
}
