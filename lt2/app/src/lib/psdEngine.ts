import { readPsd, writePsd, type Layer, type Psd } from 'ag-psd'

export interface PsdLayer {
  name: string
  kind: 'group' | 'text' | 'smart' | 'raster'
  text: string
  bounds: { x: number; y: number; width: number; height: number }
}

export interface PsdValues {
  [layerName: string]: string
}

export interface PsdPhoto {
  layerName: string
  dataUrl: string
}

const boundsOf = (layer: Layer) => ({
  x: layer.left ?? 0,
  y: layer.top ?? 0,
  width: Math.max(0, (layer.right ?? 0) - (layer.left ?? 0)),
  height: Math.max(0, (layer.bottom ?? 0) - (layer.top ?? 0)),
})

const walk = (layers: Layer[] | undefined, out: PsdLayer[]) => {
  for (const layer of layers ?? []) {
    const kind: PsdLayer['kind'] = layer.children
      ? 'group'
      : layer.text
        ? 'text'
        : layer.placedLayer
          ? 'smart'
          : 'raster'
    out.push({
      name: layer.name ?? '',
      kind,
      text: layer.text?.text ?? '',
      bounds: boundsOf(layer),
    })
    if (layer.children) walk(layer.children, out)
  }
}

export const readPsdLayers = (bytes: ArrayBuffer): { width: number; height: number; layers: PsdLayer[] } => {
  const psd = readPsd(bytes, {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  })
  const layers: PsdLayer[] = []
  walk(psd.children, layers)
  return { width: psd.width, height: psd.height, layers }
}

/* A1/CA-5 — crossOrigin WAJIB: foto peserta adalah URL Telegram
 * (api.telegram.org) cross-origin. Tanpa `crossOrigin='anonymous'`,
 * menggambar ke canvas menodai (taint) canvas dan `toDataURL()` /
 * `getImageData()` melempar SecurityError → semua generate gagal.
 * Pesan error hanya menyebut HOST (bukan URL lengkap — URL Telegram
 * mengandung token bot, jangan pernah dicetak/log). */
const photoHost = (dataUrl: string): string => {
  try {
    const u = new URL(dataUrl)
    return u.protocol === 'data:' ? 'data:' : u.host
  } catch {
    return 'tidak diketahui'
  }
}

const loadImage = (dataUrl: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error(`Gagal memuat foto (host: ${photoHost(dataUrl)}). Periksa tautan foto / izin CORS host tersebut.`))
  img.src = dataUrl
})

const photoCanvas = async (dataUrl: string, box: PsdLayer['bounds']) => {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width))
  canvas.height = Math.max(1, Math.round(box.height))
  const ctx = canvas.getContext('2d')!
  const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2 - Math.min(24, h * 0.05), w, h)
  return canvas
}

const findLayer = (layers: Layer[] | undefined, name: string): Layer | undefined => {
  for (const layer of layers ?? []) {
    if (layer.children) {
      const found = findLayer(layer.children, name)
      if (found) return found
    } else if (layer.name === name) return layer
  }
  return undefined
}

export const generatePsd = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
): Promise<ArrayBuffer> => {
  const psd: Psd = readPsd(bytes, { skipThumbnail: true })
  const changed: string[] = []

  const apply = (layers: Layer[] | undefined) => {
    for (const layer of layers ?? []) {
      if (layer.children) { apply(layer.children); continue }
      if (layer.text && Object.prototype.hasOwnProperty.call(values, layer.name ?? '')) {
        layer.text.text = String(values[layer.name ?? ''])
        changed.push(layer.name ?? '')
      }
    }
  }
  apply(psd.children)

  const replacements: Layer[] = []
  for (const photo of photos) {
    if (!photo?.dataUrl) continue
    const target = findLayer(psd.children, photo.layerName)
    if (!target) continue
    const box = boundsOf(target)
    target.hidden = true
    const canvas = await photoCanvas(photo.dataUrl, box)
    replacements.push({
      name: `${photo.layerName}-generate`,
      canvas,
      left: box.x,
      top: box.y,
      right: box.x + box.width,
      bottom: box.y + box.height,
    } as Layer)
  }
  if (replacements.length) psd.children = [...(psd.children ?? []), ...replacements]

  return writePsd(psd, { invalidateTextLayers: true })
}

/* ============================================================================
 * RENDER PNG LOKAL DARI PSD (tanpa Photopea — 2026-12-03)
 *
 * Jalur render: `readPsd` penuh (sekali per master, di-cache di `loadMasterPsd`)
 * menghasilkan `psd.canvas` — gambar gabungan (composite) desain. PNG dirender
 * dari composite itu di canvas browser:
 *   1. teks lama dihapus: kotak bounds layer teks diisi warna latar yang
 *      diambil dari cincin piksel di sekitar kotak itu (sampling mode warna),
 *      lalu teks baru digambar dengan gaya asli layer (font, ukuran, warna,
 *      perataan) dari `layer.text.style` / `paragraphStyle`;
 *   2. foto peserta digambar cover-fit ke bounds layer `foto` / `foto_N`,
 *      di-clip rounded-rectangle dan diberi bingkai resmi Laksha (rim marun
 *      + pita emas).
 * Editable PSD tetap dihasilkan `generatePsd()` (ag-psd writePsd, lokal).
 *
 * BATASAN (jujur, bukan placeholder):
 * - Layer non-teks master ini tidak membawa data piksel sendiri (hanya bounds);
 *   visual desain HANYA ada di composite. Bila sebuah master PSD tidak punya
 *   composite, render melempar error yang jelas — tidak ada hasil palsu.
 * - Penghapusan teks mengasumsikan latar di sekitar teks berupa warna solid
 *   (kartu/pita) — benar untuk master v2; pada latar gradien/tekstur bisa
 *   tersisa bayangan kotak tipis. Sejak perbaikan A10, render melaporkan
 *   layer yang latarnya tidak solid lewat `unsolidLayers` (bukan diam-diam).
 * - Font PSD (DejaVu/Liberation) tidak selalu tersedia di browser; dipetakan
 *   ke stack web (Inter/Georgia/cursive) — tampilan huruf mendekati, bukan
 *   identik piksel-per-piksel. Sejak perbaikan A10, substitusi dilaporkan
 *   lewat `fontWarnings` (`isSubstitutedPsdFont`).
 * - A9: layer teks data pribadi (nama/usia/domisili/...) yang tidak
 *   terpetakan ke nilai TIDAK dibiarkan menampilkan data contoh master —
 *   dikosongkan dan dicatat di `blankedLayers`.
 * ========================================================================== */

/** Parse master PSD lengkap (termasuk composite) — di-cache per ArrayBuffer. */
let cachedMasterBytes: ArrayBuffer | null = null
let cachedMasterPsd: Psd | null = null

export const loadMasterPsd = (bytes: ArrayBuffer): Psd => {
  if (cachedMasterPsd && cachedMasterBytes === bytes) return cachedMasterPsd
  const psd = readPsd(bytes, { skipThumbnail: true })
  cachedMasterBytes = bytes
  cachedMasterPsd = psd
  return psd
}

export const psdFontStack = (fontName?: string): string => {
  const name = (fontName ?? '').toLowerCase()
  if (/script|allura|dancing|cursive|handwriting/.test(name)) return `'Dancing Script', 'Segoe Script', cursive`
  if (/serif|georgia|times/.test(name)) return `Georgia, 'Liberation Serif', 'DejaVu Serif', serif`
  return `Inter, 'DejaVu Sans', Arial, sans-serif`
}

export const rgbCss = (c: { r: number; g: number; b: number }): string =>
  `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`

/** Warna teks PSD (union Color ag-psd: RGB/RGBA/FRGB/...) → CSS. */
export const psdColorCss = (c: unknown): string => {
  if (c && typeof c === 'object') {
    const o = c as Record<string, unknown>
    if (typeof o.r === 'number' && typeof o.g === 'number' && typeof o.b === 'number') {
      return `rgb(${Math.round(o.r)}, ${Math.round(o.g)}, ${Math.round(o.b)})`
    }
    if (typeof o.fr === 'number' && typeof o.fg === 'number' && typeof o.fb === 'number') {
      return `rgb(${Math.round(o.fr * 255)}, ${Math.round(o.fg * 255)}, ${Math.round(o.fb * 255)})`
    }
  }
  return '#2b2b2b'
}

export const mostCommonColor = (samples: Array<readonly [number, number, number]>): [number, number, number] => {
  const counts = new Map<string, { color: [number, number, number]; n: number }>()
  for (const [r, g, b] of samples) {
    const key = `${r >> 3},${g >> 3},${b >> 3}`
    const entry = counts.get(key)
    if (entry) entry.n += 1
    else counts.set(key, { color: [r, g, b], n: 1 })
  }
  let best: [number, number, number] = [255, 255, 255]
  let bestN = -1
  for (const { color, n } of counts.values()) {
    if (n > bestN) { best = color; bestN = n }
  }
  return best
}

/**
 * A10 — penghapusan teks mengasumsikan latar solid. `solid` false bila
 * sebaran warna cincin lebar (gradien/tekstur): penghapusan tetap dilakukan
 * (A9 lebih penting — teks contoh anak asli tidak boleh tertinggal), tetapi
 * pemanggil WAJIB mencatat peringatan bahwa bisa tersisa bayangan kotak tipis.
 */
export interface RingSample {
  color: [number, number, number]
  /** true bila latar di sekitar kotak teks praktis satu warna. */
  solid: boolean
}

const sampleRingColor = (
  ctx: CanvasRenderingContext2D,
  box: PsdLayer['bounds'],
  canvasW: number,
  canvasH: number,
): RingSample => {
  const pad = 6
  const x0 = Math.max(0, Math.floor(box.x) - pad)
  const y0 = Math.max(0, Math.floor(box.y) - pad)
  const x1 = Math.min(canvasW, Math.ceil(box.x + box.width) + pad)
  const y1 = Math.min(canvasH, Math.ceil(box.y + box.height) + pad)
  if (x1 <= x0 || y1 <= y0) return { color: [255, 255, 255], solid: true }
  const { data } = ctx.getImageData(x0, y0, x1 - x0, y1 - y0)
  const w = x1 - x0
  const samples: Array<readonly [number, number, number]> = []
  for (let y = 0; y < y1 - y0; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const px = x0 + x
      const py = y0 + y
      if (px >= box.x && px < box.x + box.width && py >= box.y && py < box.y + box.height) continue
      const i = (y * w + x) * 4
      if (data[i + 3] < 250) continue
      samples.push([data[i], data[i + 1], data[i + 2]])
    }
  }
  if (!samples.length) return { color: [255, 255, 255], solid: true }
  let minR = 255; let maxR = 0; let minG = 255; let maxG = 0; let minB = 255; let maxB = 0
  for (const [r, g, b] of samples) {
    if (r < minR) minR = r; if (r > maxR) maxR = r
    if (g < minG) minG = g; if (g > maxG) maxG = g
    if (b < minB) minB = b; if (b > maxB) maxB = b
  }
  const spread = Math.max(maxR - minR, maxG - minG, maxB - minB)
  return { color: mostCommonColor(samples), solid: spread <= 32 }
}

const roundedRectPath = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

const drawPsdText = (ctx: CanvasRenderingContext2D, layer: Layer, value: string) => {
  const style = layer.text?.style
  const box = boundsOf(layer)
  if (!style || box.width <= 0 || box.height <= 0) return
  const lines = value.split('\n')
  const family = psdFontStack(style.font?.name)
  const weight = style.fauxBold ? 'bold ' : ''
  let fontSize = style.fontSize ?? Math.max(12, box.height / Math.max(1, lines.length) / 1.2)
  const measure = (size: number) => {
    ctx.font = `${weight}${size}px ${family}`
    return Math.max(0, ...lines.map((line) => ctx.measureText(line).width))
  }
  while (fontSize > 8 && measure(fontSize) > box.width * 0.98) fontSize = Math.max(8, fontSize * 0.92)
  ctx.font = `${weight}${fontSize}px ${family}`
  const justification = layer.text?.paragraphStyle?.justification
  ctx.textAlign = justification === 'center' ? 'center' : justification === 'right' ? 'right' : 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = style.fillColor ? psdColorCss(style.fillColor) : '#2b2b2b'
  const x = ctx.textAlign === 'center' ? box.x + box.width / 2 : ctx.textAlign === 'right' ? box.x + box.width : box.x
  const leading = style.autoLeading || !style.leading ? fontSize * 1.25 : style.leading
  const startY = box.y + box.height / 2 - (leading * lines.length) / 2 + leading / 2
  lines.forEach((line, i) => ctx.fillText(line, x, startY + i * leading))
}

/* A8 — foto yang gagal dimuat TIDAK boleh dibakar ke hasil (dulu: kotak
 * merah "Foto gagal dimuat" ikut tercetak/ter-ZIP). Fungsi ini melempar;
 * pemanggil (generateType) menggagalkan baris itu dengan alasan, dan
 * baris gagal dikeluarkan dari ZIP. */
const drawPsdPhoto = async (ctx: CanvasRenderingContext2D, box: PsdLayer['bounds'], dataUrl: string) => {
  const w = Math.max(1, Math.round(box.width))
  const h = Math.max(1, Math.round(box.height))
  const radius = Math.min(w, h) * 0.04
  const img = await loadImage(dataUrl)
  const iw0 = img.naturalWidth || img.width
  const ih0 = img.naturalHeight || img.height
  const scale = Math.max(w / iw0, h / ih0)
  const iw = iw0 * scale
  const ih = ih0 * scale
  ctx.save()
  roundedRectPath(ctx, box.x, box.y, w, h, radius)
  ctx.clip()
  ctx.drawImage(img, box.x + (w - iw) / 2, box.y + (h - ih) / 2, iw, ih)
  ctx.restore()
  // Bingkai resmi Laksha: rim marun + pita emas.
  const rim = Math.max(3, w * 0.008)
  ctx.save()
  roundedRectPath(ctx, box.x, box.y, w, h, radius)
  ctx.lineWidth = rim
  ctx.strokeStyle = '#7C1D3E'
  ctx.stroke()
  roundedRectPath(ctx, box.x + rim, box.y + rim, w - rim * 2, h - rim * 2, Math.max(0, radius - rim))
  ctx.lineWidth = Math.max(2, w * 0.004)
  ctx.strokeStyle = '#BD8A24'
  ctx.stroke()
  ctx.restore()
}

/**
 * A9 — token layer teks yang membawa DATA PRIBADI anak/event. Bila sebuah
 * layer bernama seperti ini TIDAK terpetakan ke nilai (tidak ada di
 * `values`), isi contoh dari master (mis. master v2: nama "Arabelle Keysha
 * Putri Syarif", "Usia : 5,5 th", "Domisili : Jember, Jawa Timur") TIDAK
 * boleh tampil di hasil: layer itu dikosongkan dan dicatat di
 * `blankedLayers`. Layer teks lain (label statis desain, mis. "HADIAH
 * PEMENANG") dibiarkan apa adanya.
 */
export const PERSONAL_PSD_LAYER_TOKENS = [
  'nama_anak', 'nomor_peserta', 'kategori', 'usia', 'domisili',
  'predikat_juara', 'tema_event', 'biaya_daftar',
] as const

export const isPersonalDataLayer = (layerName: string): boolean => {
  // Bandingkan tanpa pemisah ('biaya_daftar' == 'biaya daftar' == 'biaya-daftar').
  const flat = layerName.toLowerCase().replace(/[^a-z0-9]/g, '')
  return (PERSONAL_PSD_LAYER_TOKENS as readonly string[]).some((token) => {
    const flatToken = token.replace(/[^a-z0-9]/g, '')
    return flat === flatToken || flat.includes(flatToken)
  })
}

/**
 * A10 — font PSD (DejaVu/Liberation) tidak tersedia sebagai font web di
 * aplikasi ini (hanya Inter self-hosted) → selalu disubstitusi via
 * `psdFontStack`. Kembalikan true bila font itu akan disubstitusi, agar
 * pemanggil bisa menampilkan peringatan, bukan diam-diam mengubah huruf.
 */
export const isSubstitutedPsdFont = (fontName?: string): boolean => {
  const name = (fontName ?? '').toLowerCase()
  if (!name) return false
  if (/^(inter|georgia|dancing script|arial)$/.test(name)) return false
  try {
    const fonts = (globalThis as { document?: { fonts?: { check: (font: string, text?: string) => boolean } } }).document?.fonts
    if (fonts) return !fonts.check(`16px "${fontName}"`)
  } catch {
    // document.fonts tidak tersedia — pakai daftar substitusi yang diketahui.
  }
  return /dejavu|liberation/.test(name)
}

export interface PsdRenderDetail {
  dataUrl: string
  /** Layer data pribadi yang tidak terpetakan → dikosongkan (A9). */
  blankedLayers: string[]
  /** Layer teks yang latarnya tidak solid → bisa tersisa bayangan kotak tipis (A10). */
  unsolidLayers: string[]
  /** Font PSD yang disubstitusi saat render (A10). */
  fontWarnings: string[]
}

export const renderPsdPngFromParsedDetailed = async (
  psd: Psd,
  values: PsdValues,
  photos: PsdPhoto[] = [],
): Promise<PsdRenderDetail> => {
  const composite = psd.canvas
  if (!composite) {
    throw new Error('Master PSD tidak memiliki gambar gabungan (composite). Render lokal butuh PSD dengan composite utuh.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = psd.width
  canvas.height = psd.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(composite, 0, 0)

  const flat: Layer[] = []
  const collect = (layers: Layer[] | undefined) => {
    for (const layer of layers ?? []) {
      flat.push(layer)
      if (layer.children) collect(layer.children)
    }
  }
  collect(psd.children)

  const blankedLayers: string[] = []
  const unsolidLayers: string[] = []
  const fontWarnings: string[] = []
  const eraseBox = (layer: Layer) => {
    const box = boundsOf(layer)
    const ring = sampleRingColor(ctx, box, psd.width, psd.height)
    if (!ring.solid) unsolidLayers.push(layer.name ?? '')
    const [r, g, b] = ring.color
    ctx.save()
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
    ctx.fillRect(box.x, box.y, box.width, box.height)
    ctx.restore()
  }

  for (const layer of flat) {
    if (!layer.text || layer.hidden) continue
    const name = layer.name ?? ''
    if (Object.prototype.hasOwnProperty.call(values, name)) {
      // A9/A10: hapus teks lama lalu gambar teks baru; catat bila latar
      // tidak solid atau font disubstitusi — JANGAN diam-diam.
      eraseBox(layer)
      if (isSubstitutedPsdFont(layer.text.style?.font?.name)) {
        fontWarnings.push(`Font PSD '${layer.text.style?.font?.name}' (layer '${name}') disubstitusi — tampilan huruf mendekati, bukan identik.`)
      }
      drawPsdText(ctx, layer, String(values[name]))
    } else if (isPersonalDataLayer(name)) {
      // A9: layer data pribadi tanpa nilai → kosongkan, jangan tampilkan
      // data contoh master (nama/usia/domisili anak contoh).
      eraseBox(layer)
      blankedLayers.push(name)
    }
  }

  for (const photo of photos) {
    if (!photo?.dataUrl) continue
    const target = findLayer(psd.children, photo.layerName)
    if (!target || target.hidden) continue
    await drawPsdPhoto(ctx, boundsOf(target), photo.dataUrl)
  }
  return { dataUrl: canvas.toDataURL('image/png'), blankedLayers, unsolidLayers, fontWarnings }
}

export const renderPsdPngFromParsed = async (
  psd: Psd,
  values: PsdValues,
  photos: PsdPhoto[] = [],
): Promise<string> => (await renderPsdPngFromParsedDetailed(psd, values, photos)).dataUrl

/** Render PNG lokal penuh dari master PSD (parse sekali via cache) + nilai teks + foto. */
export const renderPsdPng = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
): Promise<string> => renderPsdPngFromParsed(loadMasterPsd(bytes), values, photos)

/* ============================================================================
 * SHIM LIVE — generateDesign (dipakai Template.tsx live).
 *
 * Live: generateDesign(bytes, values, photos) → { psdBytes, pngBytes }
 * (keduanya ArrayBuffer). Dibangun di atas generatePsd + renderPsdPng lt2;
 * data URL PNG diubah ke ArrayBuffer lewat atob (tanpa base64-js).
 *
 * CATATAN KONFLIK TIPE (laporan F2): renderPsdPng LIVE mengembalikan
 * Promise<ArrayBuffer>, sedangkan renderPsdPng lt2 mengembalikan
 * Promise<string> (data URL) — Template.tsx lt2 mengandalkan bentuk
 * string itu. Signature lt2 TIDAK diubah; pemanggil live memakai
 * generateDesign ini sebagai gantinya.
 * ========================================================================== */
const dataUrlToBytes = (dataUrl: string): ArrayBuffer => {
  const base64 = dataUrl.split(',')[1] ?? ''
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export const generateDesign = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
): Promise<{ psdBytes: ArrayBuffer; pngBytes: ArrayBuffer }> => ({
  psdBytes: await generatePsd(bytes, values, photos),
  pngBytes: dataUrlToBytes(await renderPsdPng(bytes, values, photos)),
})
