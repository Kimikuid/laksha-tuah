/**
 * Registry font webapp Laksha — font bawaan (public/fonts/) + font upload
 * Owner (disimpan permanen di repo GitHub public/fonts/ via GAS).
 *
 * Alur: Owner upload font di halaman Kelola Font → GAS action `uploadFont`
 * menulis file ke repo lewat GitHub Contents API (PAT di Script Property
 * GITHUB_PAT) → commit memicu deploy Pages (~2 menit) → font tersedia di
 * https://Kimikuid.github.io/laksha-tuah/fonts/<file> untuk SEMUA perangkat.
 * Di perangkat pengunggah, font langsung dipakai dari byte yang di-upload
 * (FontFace dari blob) sambil menunggu deploy — status "Menunggu deploy".
 *
 * Font variabel DITERIMA (bukan ditolak): banyak font Google Fonts kini
 * variable; file-nya dimuat dengan rentang bobot '100 900' dan ditandai
 * `variable: true` di registry. Deteksi fvar hanya bisa untuk ttf/otf/woff
 * (direktori tabel tidak terkompresi); woff2 tidak bisa diperiksa tanpa
 * dekompresi brotli — dicatat, bukan ditolak.
 *
 * Font bawaan di bawah ini adalah SATU-SATUNYA daftar font master PSD
 * (dulu PSD_FONT_FILES di lib/psdEngine.ts — dipindah ke sini supaya
 * registry + mesin render memakai satu sumber; psdEngine me-re-export
 * namanya demi kompatibilitas). Branch pasang-template-frame-pink yang
 * menambah Great Vibes + Baloo 2 sebagai bawaan harus menambahkan kedua
 * entri itu ke BUILTIN_FONT_FILES di sini saat merge.
 */

import { gas, isGasEnabled } from './gas'

export type FontSource = 'builtin' | 'uploaded'
export type FontStatus = 'active' | 'pending'
export type FontFormat = 'ttf' | 'otf' | 'woff' | 'woff2'

export interface FontEntry {
  family: string
  file: string
  format: FontFormat
  /** Bobot file ini ('400', '700', '800', atau rentang '100 900' untuk variable). */
  weight: string
  sizeBytes?: number
  source: FontSource
  status: FontStatus
  variable?: boolean
  uploadedBy?: string
  uploadedAt?: string
}

export const MAX_FONT_BYTES = 2 * 1024 * 1024
export const FONT_FORMATS: FontFormat[] = ['ttf', 'otf', 'woff', 'woff2']
export const FONT_PAGES_BASE = 'https://Kimikuid.github.io/laksha-tuah/fonts/'

/** Font master PSD yang di-bundle di `public/fonts/` (family, weight, file). */
export const BUILTIN_FONT_FILES: FontEntry[] = [
  { family: 'Cinzel', file: 'Cinzel-Regular.ttf', format: 'ttf', weight: '400', source: 'builtin', status: 'active' },
  { family: 'EB Garamond', file: 'EBGaramond-Regular.ttf', format: 'ttf', weight: '400', source: 'builtin', status: 'active' },
  { family: 'EB Garamond', file: 'EBGaramond-Medium.ttf', format: 'ttf', weight: '500', source: 'builtin', status: 'active' },
  { family: 'Playfair Display', file: 'PlayfairDisplay-Regular.ttf', format: 'ttf', weight: '400', source: 'builtin', status: 'active' },
  { family: 'Playfair Display', file: 'PlayfairDisplay-Bold.ttf', format: 'ttf', weight: '700', source: 'builtin', status: 'active' },
  { family: 'Dancing Script', file: 'DancingScript-Bold.ttf', format: 'ttf', weight: '700', source: 'builtin', status: 'active' },
  // Varian Pink Frame Peserta (master-frame-peserta-pink.psd): Great
  // Vibes untuk tema_event (script) + Baloo 2 ExtraBold untuk
  // biaya_daftar. File font-nya ada di public/fonts/ (pekerja pink);
  // entri di sini supaya registry + mesin render mengenalinya sebagai
  // bawaan.
  { family: 'Great Vibes', file: 'GreatVibes-Regular.ttf', format: 'ttf', weight: '400', source: 'builtin', status: 'active' },
  { family: 'Baloo 2', file: 'Baloo2-ExtraBold.ttf', format: 'ttf', weight: '800', source: 'builtin', status: 'active' },
  { family: 'Montserrat', file: 'Montserrat-Regular.ttf', format: 'ttf', weight: '400', source: 'builtin', status: 'active' },
  { family: 'Montserrat', file: 'Montserrat-SemiBold.ttf', format: 'ttf', weight: '600', source: 'builtin', status: 'active' },
  { family: 'Montserrat', file: 'Montserrat-Bold.ttf', format: 'ttf', weight: '700', source: 'builtin', status: 'active' },
  { family: 'Poppins', file: 'Poppins-Bold.ttf', format: 'ttf', weight: '700', source: 'builtin', status: 'active' },
]

/** Normalisasi nama family untuk pencocokan (huruf kecil, tanpa non-alfanumerik). */
export const normalizeFamilyName = (name?: string): string =>
  (name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const WEIGHT_WORDS: [RegExp, string][] = [
  [/thin/i, '100'],
  [/extralight|ultralight/i, '200'],
  [/light/i, '300'],
  [/medium/i, '500'],
  [/semibold|demibold/i, '600'],
  [/extrabold|ultrabold/i, '800'],
  [/black|heavy/i, '900'],
  [/bold/i, '700'],
  [/regular|normal/i, '400'],
]

/** Tebak bobot dari nama file (mis. 'Baloo2-ExtraBold.ttf' → '800'). */
export const detectWeightFromFileName = (fileName: string): string => {
  const base = fileName.replace(/\.[^.]+$/, '')
  const num = base.match(/(\d{3})/)
  if (num && ['100', '200', '300', '400', '500', '600', '700', '800', '900'].includes(num[1])) return num[1]
  for (const [re, weight] of WEIGHT_WORDS) if (re.test(base)) return weight
  return '400'
}

/** Gaya dari nama file: 'italic' bila mengandung Italic/Oblique. */
export const detectStyleFromFileName = (fileName: string): 'normal' | 'italic' =>
  /italic|oblique/i.test(fileName) ? 'italic' : 'normal'

const FAMILY_STRIP_TOKENS = /^(thin|extralight|ultralight|light|regular|normal|medium|semibold|demibold|bold|extrabold|ultrabold|black|heavy|italic|oblique|\d{3})$/i

/**
 * Saran nama family dari nama file: buang ekstensi + token bobot/gaya,
 * lalu beri spasi sebelum huruf kapital ('GreatVibes-Regular' → 'Great
 * Vibes'; 'Baloo2-ExtraBold' → 'Baloo 2'; 'DancingScript-Bold' →
 * 'Dancing Script').
 */
export const suggestFamilyName = (fileName: string): string => {
  const base = fileName.replace(/\.[^.]+$/, '')
  const parts = base.split(/[-_ ]+/).filter((p) => p && !FAMILY_STRIP_TOKENS.test(p))
  const joined = parts
    .map((p) => p.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return joined
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
}

/** Nama family aman: diawali huruf/angka, lalu huruf/angka/spasi/dash/apostrof. */
export const fontFamilyError = (family: string): string | null => {
  const name = (family ?? '').trim()
  if (!name) return 'Nama font wajib diisi.'
  if (name.length > 60) return 'Nama font maksimal 60 karakter.'
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-']*$/.test(name)) return 'Nama font hanya boleh berisi huruf, angka, spasi, dash, dan apostrof.'
  return null
}

/** Validasi file font (nama + ukuran) — kembalikan pesan error atau null. */
export const validateFontFile = (fileName: string, sizeBytes: number): string | null => {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  if (!(FONT_FORMATS as string[]).includes(ext)) return 'Format font harus ttf, otf, woff, atau woff2.'
  if (!sizeBytes || sizeBytes <= 0) return 'File font kosong.'
  if (sizeBytes > MAX_FONT_BYTES) return 'Ukuran font maksimal 2 MB.'
  if (/[/\\]/.test(fileName) || fileName.startsWith('.')) return 'Nama file font tidak valid.'
  return null
}

/** Nama file penyimpanan dari family + format ('Great Vibes' + ttf → 'Great-Vibes.ttf'). */
export const fontFileNameFor = (family: string, format: FontFormat): string => {
  const slug = family.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'font'
  return `${slug}.${format}`
}

/**
 * Deteksi font variabel dari byte file: cari tabel 'fvar' di direktori
 * tabel sfnt (ttf/otf) atau woff. WOFF2 tidak bisa diperiksa (direktori
 * terkompresi brotli) → kembalikan false dan catat keterbatasannya.
 */
export const detectVariableFont = (bytes: Uint8Array, format: FontFormat): boolean => {
  if (format === 'woff2' || bytes.length < 12) return false
  const tagAt = (off: number): string =>
    String.fromCharCode(bytes[off] ?? 0, bytes[off + 1] ?? 0, bytes[off + 2] ?? 0, bytes[off + 3] ?? 0)
  const u16 = (off: number): number => ((bytes[off] ?? 0) << 8) | (bytes[off + 1] ?? 0)
  if (format === 'woff') {
    if (tagAt(0) !== 'wOFF') return false
    const numTables = u16(12)
    for (let i = 0; i < numTables; i++) {
      if (tagAt(44 + i * 20) === 'fvar') return true
    }
    return false
  }
  // ttf/otf: header sfnt (12 byte) + record 16 byte per tabel.
  const numTables = u16(4)
  for (let i = 0; i < numTables; i++) {
    if (tagAt(12 + i * 16) === 'fvar') return true
  }
  return false
}

/** Cocokkan nama font PSD dengan entri registry (normalisasi + awalan, seperti isBundledPsdFont). */
export const resolveRegistryFamily = (psdFontName: string | undefined, entries: FontEntry[]): string | undefined => {
  const name = normalizeFamilyName(psdFontName)
  if (!name) return undefined
  const exact = entries.find((e) => normalizeFamilyName(e.family) === name)
  if (exact) return exact.family
  const prefix = entries.find((e) => {
    const fam = normalizeFamilyName(e.family)
    return fam && (name.startsWith(fam) || fam.startsWith(name))
  })
  return prefix?.family
}

/** Fallback generik untuk satu family (dipakai bila family registry tidak termuat). */
export const genericFallbackForFamily = (family: string): string => {
  const name = family.toLowerCase()
  if (/script|vibes|allura|dancing|handwriting|cursive|brush|cookie/.test(name)) return `'Segoe Script', cursive`
  if (/cinzel|garamond|playfair|serif|georgia|times|trajan/.test(name)) return `Georgia, 'Liberation Serif', serif`
  return `'DejaVu Sans', Arial, sans-serif`
}

/**
 * Stack font canvas untuk nama font PSD: family registry bila cocok,
 * undefined bila tidak ada di registry (pemanggil memakai pemetaan regex
 * lama di psdFontStack).
 */
export const fontStackFor = (psdFontName: string | undefined, entries: FontEntry[]): string | undefined => {
  const resolved = resolveRegistryFamily(psdFontName, entries)
  if (!resolved) return undefined
  return `'${resolved}', ${genericFallbackForFamily(resolved)}`
}

/** URL halaman font di situs (dipakai FontFace + cek status deploy). */
export const fontPagesUrl = (file: string): string => {
  let base = '/'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch {
    // Bukan lingkungan Vite — pakai root.
  }
  return `${base}fonts/${file}`
}

/** Format ukuran byte untuk tampilan ('123 KB', '1,2 MB'). */
export const formatFontBytes = (n?: number): string => {
  if (!n) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

// ---------------------------------------------------------------------------
// Registry runtime (cache per sesi) + pemuatan FontFace
// ---------------------------------------------------------------------------

let registryCache: FontEntry[] | null = null
let registryPromise: Promise<FontEntry[]> | null = null
/** Byte font yang baru di-upload (family ternormalisasi → bytes) — dipakai
 *  FontFace langsung sebelum deploy Pages selesai. */
const localFontBlobs = new Map<string, ArrayBuffer>()

export const getCachedFonts = (): FontEntry[] | null => registryCache

/** Daftarkan byte font upload-an untuk pemakaian langsung (sebelum deploy). */
export const registerLocalFont = async (entry: FontEntry, bytes: ArrayBuffer): Promise<boolean> => {
  localFontBlobs.set(normalizeFamilyName(entry.family), bytes)
  const ok = await loadFontFace(entry, bytes)
  if (ok && registryCache) {
    const idx = registryCache.findIndex((e) => normalizeFamilyName(e.family) === normalizeFamilyName(entry.family))
    if (idx >= 0) registryCache[idx] = { ...entry, status: 'pending' }
    else registryCache.push({ ...entry, status: 'pending' })
  }
  return ok
}

/**
 * Cek status deploy satu font upload-an: HEAD ke URL Pages (HEAD tidak
 * lewat service worker — SW hanya menangani GET — jadi hasilnya segar).
 * Di Node/test (tanpa window) lewati pengecekan.
 */
export const checkFontDeployed = async (entry: FontEntry): Promise<boolean> => {
  if (entry.source === 'builtin') return true
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false
  try {
    const res = await fetch(fontPagesUrl(entry.file), { method: 'HEAD', cache: 'no-store' })
    return res.ok
  } catch {
    return false
  }
}

/** Perbarui status semua entri upload-an (HEAD per file, gagal = pending). */
export const refreshFontStatuses = async (entries?: FontEntry[]): Promise<FontEntry[]> => {
  const list = entries ?? registryCache ?? BUILTIN_FONT_FILES
  const checks = await Promise.all(
    list.map(async (e) => (e.source === 'uploaded' ? { ...e, status: (await checkFontDeployed(e)) ? 'active' as const : 'pending' as const } : e)),
  )
  registryCache = checks
  return checks
}

/**
 * Muat registry font: bawaan + daftar upload-an dari GAS (listFonts).
 * Tanpa GAS (mode lokal / test) hanya bawaan. Gagal jaringan → bawaan saja,
 * supaya render tidak pernah gagal hanya karena registry.
 */
export const loadFontRegistry = (force = false): Promise<FontEntry[]> => {
  if (registryCache && !force) return Promise.resolve(registryCache)
  if (registryPromise && !force) return registryPromise
  registryPromise = (async (): Promise<FontEntry[]> => {
    let entries: FontEntry[] = [...BUILTIN_FONT_FILES]
    if (isGasEnabled()) {
      try {
        const res = await gas<{ fonts: FontEntry[] }>('listFonts', {})
        const uploaded = (res.fonts ?? []).map((f) => ({ ...f, source: 'uploaded' as const, status: 'pending' as const }))
        entries = [...BUILTIN_FONT_FILES, ...uploaded]
      } catch {
        // Registry upload-an tidak termuat — bawaan tetap jalan.
      }
    }
    return refreshFontStatuses(entries)
  })()
  registryPromise.catch(() => { registryPromise = null })
  return registryPromise
}

/** Muat satu FontFace (dari URL Pages atau dari byte) dan daftarkan ke document.fonts. */
export const loadFontFace = async (entry: FontEntry, source?: string | ArrayBuffer): Promise<boolean> => {
  if (typeof document === 'undefined' || !('FontFace' in globalThis)) return false
  try {
    const doc = document as unknown as { fonts: { add: (face: FontFace) => void; check: (font: string) => boolean } }
    const url = typeof source === 'string' ? source : source ? URL.createObjectURL(new Blob([source])) : fontPagesUrl(entry.file)
    const weight = entry.variable ? '100 900' : entry.weight
    const face = new FontFace(entry.family, `url(${url})`, { weight, style: detectStyleFromFileName(entry.file) })
    const loaded = await face.load()
    doc.fonts.add(loaded)
    return true
  } catch {
    return false
  }
}

/**
 * Pastikan satu family termuat sebelum render: cek document.fonts dulu;
 * bila belum ada, muat dari registry (blob lokal bila baru di-upload,
 * URL Pages bila sudah deploy). Kembalikan true bila font siap dipakai.
 */
export const ensureFontLoaded = async (family: string): Promise<boolean> => {
  if (typeof document === 'undefined' || !('FontFace' in globalThis)) return false
  try {
    const doc = document as unknown as { fonts: { check: (font: string) => boolean } }
    if (doc.fonts.check(`16px "${family}"`)) return true
  } catch {
    // check tidak tersedia — lanjut memuat.
  }
  const entries = (await loadFontRegistry()).filter((e) => normalizeFamilyName(e.family) === normalizeFamilyName(family))
  if (!entries.length) return false
  const entry = entries[0]
  const blob = localFontBlobs.get(normalizeFamilyName(family))
  return loadFontFace(entry, blob ?? undefined)
}

/**
 * Muat semua font registry (bawaan + upload-an) — dipakai mesin PSD
 * sebelum render apa pun. Sekali per sesi (cache promise); satu font
 * gagal tidak menggagalkan yang lain.
 */
let registryFontsPromise: Promise<void> | null = null
export const ensureRegistryFonts = (): Promise<void> => {
  if (typeof document === 'undefined' || !('FontFace' in globalThis)) return Promise.resolve()
  if (!registryFontsPromise) {
    registryFontsPromise = (async () => {
      const entries = await loadFontRegistry()
      await Promise.allSettled(entries.map((e) => loadFontFace(e)))
    })()
    registryFontsPromise.catch(() => { registryFontsPromise = null })
  }
  return registryFontsPromise
}

/** Daftar family unik untuk pemilih font (bawaan dulu, lalu upload-an). */
export const registryFamilies = (entries: FontEntry[]): string[] => {
  const seen = new Set<string>()
  const out: string[] = []
  for (const e of entries) {
    if (!seen.has(e.family)) { seen.add(e.family); out.push(e.family) }
  }
  return out
}

/**
 * Pemakaian font oleh template: peta family ternormalisasi → label template
 * yang layerFonts-nya memakai family itu. Dipakai Font Manager untuk
 * peringatan sebelum hapus (server juga menolak hapus bila dipakai).
 */
export const fontUsageByFamily = (
  templates: { templateType: string; layoutConfig?: { layerFonts?: Record<string, string> } | null }[],
  typeLabels: Record<string, string>,
): Record<string, string[]> => {
  const usage: Record<string, string[]> = {}
  for (const t of templates) {
    const families = Object.values(t.layoutConfig?.layerFonts ?? {})
    for (const fam of families) {
      const key = normalizeFamilyName(fam)
      const label = typeLabels[t.templateType] ?? t.templateType
      if (!usage[key]) usage[key] = []
      if (!usage[key].includes(label)) usage[key].push(label)
    }
  }
  return usage
}

/** Jumlah family unik (satu family bisa punya beberapa file bobot —
 *  BUILTIN_FONT_FILES 12 file = 8 family, bukan 12 family). */
export const countFontFamilies = (entries: FontEntry[]): number =>
  new Set(entries.map((e) => normalizeFamilyName(e.family))).size

/** Kelompokkan entri per family untuk daftar font (satu baris/family). */
export const groupFontsByFamily = (entries: FontEntry[]): { family: string; entries: FontEntry[] }[] => {
  const byKey = new Map<string, { family: string; entries: FontEntry[] }>()
  for (const e of entries) {
    const key = normalizeFamilyName(e.family)
    const group = byKey.get(key) ?? { family: e.family, entries: [] }
    group.entries.push(e)
    byKey.set(key, group)
  }
  return [...byKey.values()]
}

/** Font sisa pengujian (nama/file mengandung uji/test/dummy/contoh):
 *  ditandai "font uji" di daftar, TIDAK dihapus otomatis. */
export const isTestFont = (entry: Pick<FontEntry, 'family' | 'file'>): boolean =>
  /(^|[^a-z])(uji|test|testing|dummy|contoh)([^a-z]|$)/i.test(`${entry.family} ${entry.file}`)
