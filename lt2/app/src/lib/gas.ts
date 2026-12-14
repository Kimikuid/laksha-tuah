/**
 * Klien backend Google Apps Script (GAS) untuk Laksha Tuah Photo Contest.
 *
 * Arsitektur: frontend (GitHub Pages) → Apps Script Web App (API JSON)
 * → Google Sheets (database) + channel Telegram privat (penyimpanan foto).
 * Detail setup + kuota ada di `~/workspace/laksha-gas/SETUP.md`.
 *
 * Mode GAS aktif hanya bila `VITE_GAS_API_URL` terisi. Bila kosong, aplikasi
 * berjalan dalam mode lokal (localStorage) seperti biasa — file ini tidak
 * dipakai sama sekali. Token API (`VITE_GAS_API_TOKEN`) ikut terbawa ke
 * bundle frontend publik dan BISA dilihat lewat DevTools; token ini bukan
 * kata sandi — aksi sensitif tetap butuh sesi staf (`staffLogin`, 24 jam).
 */

import type { FontEntry } from './fonts'

export interface GasConfig {
  url: string
  token: string
}

/** Kunci localStorage untuk token sesi staf GAS (terpisah dari state utama). */
export const GAS_SESSION_KEY = 'laksha-gas-session'
/** Foto di-resize dulu di browser: sisi terpanjang maks. 1600px, JPEG 0.8. */
export const GAS_MAX_PHOTO_SIDE = 1600
export const GAS_JPEG_QUALITY = 0.8
/** Batas Bot API Telegram: 20 MB per foto. */
export const GAS_MAX_PHOTO_BYTES = 20 * 1024 * 1024
/** Batas media testimoni (foto/video): 10 MB — sama dengan proksi getPhoto
 *  (base64 ±13 MB, jauh di bawah batas respons doPost ±50 MB; di bawah
 *  batas Bot API sendPhoto 10 MB & sendVideo 50 MB). */
export const TESTIMONIAL_MEDIA_MAX_BYTES = 10 * 1024 * 1024

/** Batas waktu satu panggilan GAS (M10): tanpa ini layar loading bisa menggantung selamanya bila koneksi menggantung. */
export const GAS_REQUEST_TIMEOUT_MS = 30_000
/** Batas waktu khusus upload/hapus master PSD: commit file multi-MB ke
 *  GitHub lewat UrlFetchApp + cold start GAS bisa melewati 30 detik —
 *  panggilan ini digugurkan di 30 detik pada uji live 2026-12-10 padahal
 *  server masih bekerja. Masih jauh di bawah batas eksekusi GAS (6 menit). */
export const GAS_UPLOAD_TIMEOUT_MS = 120_000

const readEnv = (key: string): string => {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    if (env && typeof env[key] === 'string') return env[key] as string
  } catch {
    // Bukan lingkungan Vite — lanjut ke process.env.
  }
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
  if (proc?.env && typeof proc.env[key] === 'string') return proc.env[key] as string
  return ''
}

export const getGasConfig = (): GasConfig => ({
  url: readEnv('VITE_GAS_API_URL').trim(),
  token: readEnv('VITE_GAS_API_TOKEN').trim(),
})

/** Mode GAS aktif bila URL backend terisi (token dicek saat memanggil). */
export const isGasEnabled = (): boolean => getGasConfig().url.length > 0

export class GasError extends Error {
  /** Kode penolakan server bila ada (mis. SPECIAL_OFFER_UNAVAILABLE). */
  code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.name = 'GasError'
    this.code = code
  }
}

/** Bangun body JSON untuk satu aksi GAS (murni — bisa diuji unit). */
export const buildGasPayload = (
  action: string,
  params: Record<string, unknown>,
  token: string,
  session?: string | null,
): Record<string, unknown> => ({
  action,
  token,
  ...(session ? { session } : {}),
  ...params,
})

/** Petakan respons GAS `{ok, error}` menjadi nilai, atau lempar GasError (murni). */
export const unwrapGasResponse = <T>(json: unknown): T => {
  const r = (json ?? {}) as { ok?: boolean; error?: string; code?: string }
  if (r.ok !== true) {
    throw new GasError(
      typeof r.error === 'string' && r.error
        ? r.error
        : 'Backend mengembalikan respons yang tidak dikenal.',
      typeof r.code === 'string' ? r.code : undefined,
    )
  }
  return json as T
}

// --- Sesi staf GAS (token dari staffLogin, berlaku 24 jam) ---
// Masa kedaluwarsa dicatat di localStorage berdampingan dengan token
// (MA-3: RequireStaff menolak sesi kedaluwarsa tanpa menunggu server).
let sessionMemory: string | null = null
const GAS_SESSION_EXPIRY_KEY = 'laksha-gas-session-expires-at'

export const getGasSession = (): string | null => {
  if (sessionMemory) return sessionMemory
  try {
    sessionMemory = localStorage.getItem(GAS_SESSION_KEY)
  } catch {
    sessionMemory = null
  }
  return sessionMemory
}

/** Masa kedaluwarsa token GAS (ISO) — null bila tidak tercatat. */
export const getGasSessionExpiry = (): string | null => {
  try {
    return localStorage.getItem(GAS_SESSION_EXPIRY_KEY)
  } catch {
    return null
  }
}

/** Token GAS ada DAN belum kedaluwarsa (bila expiry tercatat). Token lama
 *  tanpa expiry tercatat dibiarkan lolos — server yang akan menolaknya. */
export const isGasSessionValid = (): boolean => {
  if (!getGasSession()) return false
  const exp = getGasSessionExpiry()
  if (!exp) return true
  return new Date(exp).getTime() > Date.now()
}

export const setGasSession = (token: string | null, expiresAt?: string | null): void => {
  sessionMemory = token
  try {
    if (token) localStorage.setItem(GAS_SESSION_KEY, token)
    else localStorage.removeItem(GAS_SESSION_KEY)
    if (expiresAt) localStorage.setItem(GAS_SESSION_EXPIRY_KEY, expiresAt)
    else if (!token) localStorage.removeItem(GAS_SESSION_EXPIRY_KEY)
  } catch {
    // Penyimpanan tidak tersedia — sesi hanya di memori.
  }
}

export const clearGasSession = (): void => setGasSession(null)

/**
 * Panggil satu aksi GAS. `withSession: true` untuk aksi staf (wajib login
 * dulu lewat `staffLogin`); aksi publik cukup membawa token API.
 * `Content-Type: text/plain` dipakai supaya tidak ada preflight CORS.
 * `timeoutMs` menimpa batas default — dipakai upload master PSD yang
 * men-commit file multi-MB ke GitHub (lihat GAS_UPLOAD_TIMEOUT_MS).
 */
export async function gas<T>(
  action: string,
  params: Record<string, unknown> = {},
  opts: { withSession?: boolean; timeoutMs?: number } = {},
): Promise<T> {
  const cfg = getGasConfig()
  if (!cfg.url) {
    throw new GasError('Backend Google Apps Script belum dikonfigurasi (VITE_GAS_API_URL kosong).')
  }
  if (!cfg.token) {
    throw new GasError('Token API backend belum dikonfigurasi (VITE_GAS_API_TOKEN kosong).')
  }
  const session = opts.withSession ? getGasSession() : null
  if (opts.withSession && !session) {
    throw new GasError('Sesi login staf tidak ditemukan. Silakan login dulu.')
  }
  let res: Response
  const controller = new AbortController()
  const timeoutMs = opts.timeoutMs ?? GAS_REQUEST_TIMEOUT_MS
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(buildGasPayload(action, params, cfg.token, session)),
      signal: controller.signal,
    })
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new GasError(`Backend tidak merespons dalam ${Math.round(timeoutMs / 1000)} detik. Periksa koneksi internet Anda lalu coba lagi.`)
    }
    throw new GasError('Tidak bisa menghubungi backend Google Apps Script. Periksa koneksi internet Anda.')
  } finally {
    clearTimeout(timeoutId)
  }
  let json: unknown
  try {
    json = await res.json()
  } catch {
    throw new GasError('Backend mengembalikan respons yang bukan JSON.')
  }
  return unwrapGasResponse<T>(json)
}

// --- Foto: resize + kompres di browser sebelum diunggah (wajib per SETUP.md) ---

/** Hitung dimensi baru dengan sisi terpanjang = maxSide (murni). */
export const computeResizeDimensions = (
  width: number,
  height: number,
  maxSide: number = GAS_MAX_PHOTO_SIDE,
): { width: number; height: number } => {
  const longest = Math.max(width, height)
  if (longest <= maxSide || longest <= 0) return { width, height }
  const scale = maxSide / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Ambil base64 murni dari data URL (`data:image/jpeg;base64,...` → `...`) — murni. */
export const dataUrlToBase64 = (dataUrl: string): string => {
  const s = String(dataUrl || '')
  const idx = s.indexOf(',')
  if (s.indexOf('data:') === 0 && idx > 0) return s.slice(idx + 1)
  return s
}

/**
 * Resize + kompres gambar menjadi data URL JPEG (maks. 1600px sisi
 * terpanjang, kualitas 0.8). Hanya berjalan di browser (butuh canvas).
 */
export const resizeImageToJpeg = async (source: Blob | string): Promise<string> => {
  if (typeof document === 'undefined') {
    throw new GasError('Resize foto hanya bisa dilakukan di browser.')
  }
  const dataUrl =
    typeof source === 'string'
      ? source
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(new Error('Gagal membaca file foto.'))
          reader.readAsDataURL(source)
        })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('File bukan gambar yang valid.'))
    el.src = dataUrl
  })
  const { width, height } = computeResizeDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new GasError('Browser tidak mendukung canvas untuk resize foto.')
  ctx.drawImage(img, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', GAS_JPEG_QUALITY)
}

/**
 * Unggah satu foto (data URL / base64) ke Telegram via GAS.
 * `draftId` = id pendaftaran lokal (sama untuk semua foto + bukti bayar satu
 * pendaftaran) → GAS membuat/memakai SATU topik Telegram per peserta;
 * `childName` = judul topik sebelum approve. Tanpa keduanya, foto masuk
 * channel lama seperti dulu (kompatibel mundur).
 * `isPaymentProof` = true untuk BUKTI BAYAR → GAS mengirimnya ke topik
 * tetap "Bukti Transfer" (bukan topik peserta), karena isinya sensitif
 * (data bank) dan bukan foto lomba. Bukti lama tetap di topik peserta.
 * C3: server TIDAK PERNAH lagi mengembalikan URL Telegram — respons hanya
 * `{photoId, ...}`; `url` dipertahankan opsional demi kompatibilitas
 * pemanggil lama (selalu undefined di mode GAS).
 */
export const uploadPhotoToGas = async (
  dataUrlOrBase64: string,
  opts: { caption?: string; registrationId?: string; whatsappNumber?: string; childBirthDate?: string; photoIndex?: number; draftId?: string; childName?: string; isPaymentProof?: boolean } = {},
): Promise<{ photoId: string; url?: string; topicId?: number | null; messageId?: number; chatId?: number | string }> => {
  const base64 = dataUrlToBase64(dataUrlOrBase64)
  if (!base64) throw new GasError('Data foto tidak ditemukan.')
  return gas<{ photoId: string; url?: string; topicId?: number | null; messageId?: number; chatId?: number | string }>('uploadPhoto', {
    base64,
    caption: opts.caption ?? 'Foto peserta Laksha',
    registrationId: opts.registrationId ?? '',
    whatsappNumber: opts.whatsappNumber ?? '',
    childBirthDate: opts.childBirthDate ?? '',
    photoIndex: opts.photoIndex ?? 0,
    draftId: opts.draftId ?? '',
    childName: opts.childName ?? '',
    isPaymentProof: opts.isPaymentProof ?? false,
  })
}

// --- Testimoni pemenang: media foto/video + link postingan IG ---

/** Jenis video yang diterima untuk testimoni (yang umum dari HP). */
export const TESTIMONIAL_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska']

/** Validasi file media testimoni sebelum diunggah (murni — bisa diuji unit):
 *  foto (image/*, nanti di-resize ke JPEG) atau video yang didukung,
 *  ukuran maks. 10 MB. */
export const validateTestimonialMediaFile = (file: { type: string; size: number }): { ok: boolean; mediaType?: 'photo' | 'video'; message?: string } => {
  if (file.type.startsWith('image/')) {
    if (file.size > TESTIMONIAL_MEDIA_MAX_BYTES) return { ok: false, message: 'Ukuran foto maksimal 10 MB.' }
    return { ok: true, mediaType: 'photo' }
  }
  if (file.type.startsWith('video/')) {
    if (!TESTIMONIAL_VIDEO_TYPES.includes(file.type)) return { ok: false, message: 'Format video harus MP4, MOV, atau WEBM.' }
    if (file.size > TESTIMONIAL_MEDIA_MAX_BYTES) return { ok: false, message: 'Ukuran video maksimal 10 MB.' }
    return { ok: true, mediaType: 'video' }
  }
  return { ok: false, message: 'File harus berupa foto atau video.' }
}

/** Normalisasi link postingan: buang spasi, tambah https:// bila belum ada skema (murni). */
export const normalizePostUrl = (raw: string): string => {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^https?:\/\//i.test(s)) return s
  return `https://${s}`
}

/** Link postingan/reel Instagram yang sah (murni — sama dengan server):
 *  instagram.com/p/... atau /reel/...; profil saja tidak cukup. */
export const isInstagramPostUrl = (url: string): boolean =>
  /^https?:\/\/(www\.)?instagram\.com\/(p|reel)\/[A-Za-z0-9_-]+\/?(\?.*)?(#.*)?$/.test(String(url || '').trim())

/** Baca file sebagai data URL (untuk video testimoni — dikirim apa adanya, tanpa resize). */
export const readFileAsDataUrl = async (file: Blob): Promise<string> => {
  if (typeof FileReader === 'undefined') throw new GasError('Browser tidak mendukung pembacaan file.')
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Gagal membaca file.'))
    reader.readAsDataURL(file)
  })
}

/**
 * Unggah media testimoni pemenang (foto/video, maks. 10 MB) ke topik
 * Telegram "Testimoni" via GAS. Hanya untuk Winner COMPLETED — server
 * memvalidasi registrationId + eventId. Mengembalikan referensi media
 * (tanpa URL) yang dipakai submitTestimonial; baris Testimonials baru
 * dibuat saat submit, bukan di sini.
 */
export const uploadTestimonialMediaToGas = async (
  dataUrlOrBase64: string,
  opts: { registrationId: string; eventId: number; mediaType: 'photo' | 'video'; fileName?: string; testimonialToken?: string },
): Promise<{ mediaType: 'photo' | 'video'; mediaFileId: string; mediaMessageId: number; mediaChatId: number | string }> => {
  const base64 = dataUrlToBase64(dataUrlOrBase64)
  if (!base64) throw new GasError('Data media tidak ditemukan.')
  return gas<{ mediaType: 'photo' | 'video'; mediaFileId: string; mediaMessageId: number; mediaChatId: number | string }>('uploadTestimonialMedia', {
    base64,
    registrationId: opts.registrationId,
    eventId: opts.eventId,
    mediaType: opts.mediaType,
    fileName: opts.fileName ?? (opts.mediaType === 'video' ? 'testimoni.mp4' : 'testimoni.jpg'),
    // Magic token wajib sejak audit keamanan 2026-12-12 (sama seperti submit).
    testimonialToken: opts.testimonialToken ?? '',
  })
}

/**
 * Resolve magic link testimoni (publik): token → satu pendaftaran pemenang
 * COMPLETED beserta winnerInfo-nya (bentuk satu butir lookupRegistration).
 * Lempar GasError bila token tidak valid / testimoni sudah tampil.
 */
export const resolveTestimonialToken = async (
  token: string,
): Promise<{ registration: Record<string, unknown> }> => {
  return gas<{ registration: Record<string, unknown> }>('resolveTestimonialToken', { testimonialToken: token })
}

/**
 * Ambil link magic testimoni pemenang (staf ADMIN/OWNER — butuh sesi).
 * Server memastikan token ada (dibuat bila belum ada).
 */
export const getTestimonialLink = async (
  winnerId: string,
): Promise<{ link: string; winnerId: string }> => {
  return gas<{ link: string; winnerId: string }>('getTestimonialLink', { winnerId }, { withSession: true })
}

/**
 * Buat ulang token testimoni pemenang (staf ADMIN/OWNER — butuh sesi).
 * Link lama langsung tidak berlaku.
 */
export const regenerateTestimonialToken = async (
  winnerId: string,
): Promise<{ link: string; winnerId: string }> => {
  return gas<{ link: string; winnerId: string }>('regenerateTestimonialToken', { winnerId }, { withSession: true })
}

// --- Akun staf (Owner saja, butuh sesi) ---

/** Buat akun staf baru di GAS (createStaffUser — Owner saja). */
export const gasCreateStaffUser = async (
  name: string,
  email: string,
  password: string,
  role: 'OWNER' | 'ADMIN',
): Promise<{ userId: string; message: string }> =>
  gas<{ userId: string; message: string }>(
    'createStaffUser',
    { name, email, password, role },
    { withSession: true },
  )

/** Atur kata sandi akun staf di GAS (setStaffPassword — Owner saja). */
export const gasSetStaffPassword = async (
  userId: string,
  password: string,
): Promise<{ message: string }> =>
  gas<{ message: string }>(
    'setStaffPassword',
    { userId, password },
    { withSession: true },
  )

// --- Font (penyimpanan font Owner) ---

/**
 * Unggah font (uploadFont — Owner saja, butuh sesi). `base64` = isi file
 * font (tanpa prefix data URL). Mengembalikan entri font + URL Pages-nya.
 */
export const gasUploadFont = async (
  fileName: string,
  family: string,
  weight: string,
  base64: string,
): Promise<{ font: FontEntry; pagesUrl: string; status: string }> =>
  gas<{ font: FontEntry; pagesUrl: string; status: string }>(
    'uploadFont',
    { fileName, family, weight, base64 },
    { withSession: true },
  )

/** Hapus font (deleteFont — Owner saja, butuh sesi). */
export const gasDeleteFont = async (family: string): Promise<{ message: string }> =>
  gas<{ message: string }>(
    'deleteFont',
    { family },
    { withSession: true },
  )

// --- Master PSD (desain hasil upload, §B10) ---

/** Desain master hasil upload seperti yang dikembalikan backend. */
export interface UploadedMasterDesign {
  id: string
  name: string
  file: string
}

/**
 * Unggah master PSD (uploadMaster — Owner saja, butuh sesi). Backend
 * memvalidasi (PSD asli `8BPS`, maks 20 MB) lalu men-commit file ke
 * `lt2/app/public/templates/` dan mengembalikan id desain (`custom-<slug>`)
 * + URL Pages-nya. File baru tersedia di semua perangkat setelah deploy
 * Pages (~2 menit) — status 'pending' sampai saat itu; frontend mencatat
 * varian di layoutConfig.customDesigns dan menyimpan byte-nya lokal
 * supaya perangkat pengunggah bisa langsung memakai.
 */
export const gasUploadMaster = async (
  fileName: string,
  designName: string,
  templateType: string,
  base64: string,
): Promise<{ design: UploadedMasterDesign; pagesUrl: string; status: string }> =>
  gas<{ design: UploadedMasterDesign; pagesUrl: string; status: string }>(
    'uploadMaster',
    { fileName, designName, templateType, base64 },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )

/** Hapus master PSD hasil upload (deleteMaster — Owner saja, butuh sesi).
 *  Backend menolak bila file masih dipakai template mana pun; file master
 *  bawaan tidak bisa dihapus lewat jalur ini. */
export const gasDeleteMaster = async (fileName: string): Promise<{ message: string }> =>
  gas<{ message: string }>(
    'deleteMaster',
    { fileName },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )

/**
 * Unggah gambar QRIS metode bayar (uploadQrisImage — Owner saja, butuh
 * sesi). Backend memvalidasi PNG/JPG/WEBP asli maks 2 MB lalu commit ke
 * `lt2/app/public/qris/`; URL Pages yang dikembalikan disimpan sebagai
 * `qrisImageKey` supaya peserta di perangkat mana pun melihat gambarnya
 * (sesudah deploy Pages ~2 menit).
 */
export const gasUploadQrisImage = async (
  fileName: string,
  base64: string,
): Promise<{ file: string; pagesUrl: string; status: string }> =>
  gas<{ file: string; pagesUrl: string; status: string }>(
    'uploadQrisImage',
    { fileName, base64 },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )

/** Ambil foto produk (og:image) dari link pembelian lewat server GAS —
 *  browser tidak bisa membaca halaman toko lain (CORS). Sebagian
 *  marketplace memblokir bot; kegagalan dikembalikan sebagai
 *  imageUrl kosong, bukan error yang merusak form. */
export const gasFetchPurchaseImage = async (
  purchaseUrl: string,
): Promise<{ imageUrl: string; message: string }> =>
  gas<{ imageUrl: string; message: string }>(
    'fetchPurchaseImage',
    { purchaseUrl },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )
