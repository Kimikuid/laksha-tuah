import JSZip from 'jszip'
import type { BoxConfig, EventTemplate, TextConfig, TextKey } from '../types'
import { resolveArtwork } from './assetStore'
import { downloadDataUrl } from './utils'
import { BUNDLED_MASTER_FILES, bundledMasterFileForTemplate, defaultMappingForLayers, isBundledAssetKey, loadBundledMasterBytes } from '../assets/masterPsd'
import { readPsdLayers, renderPsdPng } from './psdEngine'

/* Route A di jalur canvas — template tanpa master kustom memakai master
 * PSD bawaan situs (sama seperti generateType), bukan latar generik.
 * Dulu jalur ini tidak mengenal master bawaan sama sekali: template hasil
 * hidrasi GAS tidak pernah punya photopea, jadi isGenericFallbackTemplate
 * selalu true dan unduhan per-peserta selalu latar generik (uji live
 * 2026-12-05: "Download frame ini" menghasilkan PNG navy + label).
 * Cache byte per nama berkas supaya unduh per foto tidak mengunduh ulang
 * master 3,5 MB setiap kali; gagal unduh tidak di-cache (percobaan
 * berikutnya boleh mengulang). */
const bundledMasterBytesCache = new Map<string, Promise<ArrayBuffer>>()
const loadBundledMasterBytesCached = (fileName: string): Promise<ArrayBuffer> => {
  const cached = bundledMasterBytesCache.get(fileName)
  if (cached) return cached
  const pending = loadBundledMasterBytes(fileName)
  pending.catch(() => { bundledMasterBytesCache.delete(fileName) })
  bundledMasterBytesCache.set(fileName, pending)
  return pending
}

/** Dipakai tes: kembalikan cache master ke dingin supaya tes yang
 *  menegaskan master diunduh lewat fetch tidak tertular unduhan tes lain. */
export const clearBundledMasterBytesCache = (): void => { bundledMasterBytesCache.clear() }

/** Render PNG dari master PSD bawaan untuk satu template (Route A).
 *  Pemetaan token→layer mengikuti generateType: pemetaan default dari
 *  layer master yang terbaca, ditimpa pemetaan tersimpan template bila
 *  ada (template.photopea.layers) — supaya edit mapping Owner di
 *  Template Designer juga berlaku di jalur canvas, bukan hanya di
 *  generateType. Token tanpa nilai diisi string kosong supaya layer-nya
 *  DIHAPUS, bukan dibiarkan menampilkan teks contoh master (A9).
 *  Melempar bila master gagal dimuat/di-parse atau foto gagal dimuat —
 *  pemanggil jatuh ke latar generik (bukan gagal diam-diam). */
const renderBundledMasterPng = async (
  template: EventTemplate,
  data: RenderOptions['data'],
  photoUrls: string[],
): Promise<string> => {
  // Berkas master = VARIAN AKTIF baris template (layoutConfig.designId),
  // bukan selalu default jenisnya — Frame Peserta dengan desain Pink
  // merender master-frame-peserta-pink.psd di jalur canvas ini juga.
  const file = bundledMasterFileForTemplate(template)
  if (!file) throw new Error('Master bawaan tidak tersedia untuk jenis template ini.')
  const bytes = await loadBundledMasterBytesCached(file)
  const layerNames = readPsdLayers(bytes).layers.map((l) => l.name)
  const mapping = { ...defaultMappingForLayers(layerNames), ...(template.photopea?.layers ?? {}) }
  const values: Record<string, string> = {}
  const dataByToken = data as Record<string, string | undefined>
  for (const [token, layer] of Object.entries(mapping)) {
    if (/^foto(_\d+)?$/i.test(token) || !layer) continue
    values[layer] = dataByToken[token] ?? ''
  }
  // Slot foto diurutkan seperti generateType (foto, foto_2..foto_N).
  const fotoKeys = Object.keys(mapping)
    .filter((k) => /^foto(_\d+)?$/i.test(k))
    .sort((a, b) => (a === 'foto' ? 0 : Number(a.split('_')[1]) || 0) - (b === 'foto' ? 0 : Number(b.split('_')[1]) || 0))
  const photos = fotoKeys
    .map((key, i) => ({ layerName: mapping[key]!, dataUrl: photoUrls[i] ?? '' }))
    .filter((p) => p.dataUrl && p.layerName)
  // Font override per layer (layoutConfig.layerFonts) — sama seperti
  // generateType; teks melengkung (arc) tidak di-override oleh mesin.
  return renderPsdPng(bytes, values, photos, { fontOverrides: template.layoutConfig?.layerFonts })
}

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gagal memuat gambar'))
    img.src = url
  })

const coverParams = (img: HTMLImageElement, box: BoxConfig) => {
  const scale = Math.max(box.width / img.width, box.height / img.height)
  const w = img.width * scale
  const h = img.height * scale
  return {
    dx: box.x + (box.width - w) / 2,
    dy: box.y + (box.height > h ? (box.height - h) / 2 : 0),
    w, h,
  }
}

/* A13 — bentuk ARCH sudah ditolak user (identitas = rounded-rectangle).
 * Cabang ARCH dihapus: kotak foto SELALU rounded-rectangle, apa pun nilai
 * `shape` yang tersimpan di layout lama. `BoxConfig.shape` dipertahankan
 * di tipe demi data lama, tetapi tidak lagi memengaruhi render. */
const traceBox = (ctx: CanvasRenderingContext2D, box: BoxConfig) => {
  const { x, y, width: w, height: h } = box
  ctx.beginPath()
  const radius = Math.min(w, h) * 0.03
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

const drawBackground = (ctx: CanvasRenderingContext2D, w: number, h: number, isCertificate: boolean) => {
  if (isCertificate) {
    ctx.fillStyle = '#fffaf0'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c79a3b'
    ctx.lineWidth = Math.max(2, w * 0.003)
    ctx.strokeRect(w * 0.025, h * 0.025, w * 0.95, h * 0.95)
    ctx.strokeStyle = 'rgba(199,154,59,0.5)'
    ctx.lineWidth = Math.max(1, w * 0.001)
    ctx.strokeRect(w * 0.035, h * 0.035, w * 0.93, h * 0.93)
    return
  }
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#111827')
  grad.addColorStop(0.55, '#1e293b')
  grad.addColorStop(1, '#0f172a')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(251,186,88,0.75)'
  ctx.lineWidth = Math.max(2, w * 0.004)
  ctx.strokeRect(w * 0.02, h * 0.02, w * 0.96, h * 0.96)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.lineWidth = Math.max(1, w * 0.0015)
  ctx.strokeRect(w * 0.035, h * 0.035, w * 0.93, h * 0.93)
  ctx.fillStyle = 'rgba(251,186,88,0.9)'
  const dot = w * 0.012
  ;[[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98]].forEach(([px, py]) => {
    ctx.beginPath()
    ctx.arc(w * px, h * py, dot, 0, Math.PI * 2)
    ctx.fill()
  })
}

const drawText = (
  ctx: CanvasRenderingContext2D, cfg: TextConfig, value: string, cw: number, ch: number,
) => {
  if (!value) return
  const left = (cfg.x / 100) * cw
  const maxWidth = (cfg.width / 100) * cw
  const x = cfg.align === 'center' ? left + maxWidth / 2 : cfg.align === 'right' ? left + maxWidth : left
  const y = (cfg.y / 100) * ch
  let fontSize = (cfg.fontSize / 100) * ch
  const font = () => `${cfg.bold ? 'bold ' : ''}${fontSize}px ${cfg.fontFamily}`
  ctx.font = font()
  while (ctx.measureText(value).width > maxWidth && fontSize > 6) {
    fontSize -= Math.max(1, fontSize * 0.04)
    ctx.font = font()
  }
  ctx.textAlign = cfg.align
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2
  ctx.strokeStyle = cfg.strokeColor
  ctx.lineWidth = cfg.strokeWidth
  ctx.strokeText(value, x, y)
  ctx.fillStyle = cfg.color
  ctx.fillText(value, x, y)
}

const artworkFor = async (template: EventTemplate): Promise<string | undefined> =>
  (await resolveArtwork(template.artworkKey)) ?? template.overlayImageUrl

const paintBackdrop = (ctx: CanvasRenderingContext2D, w: number, h: number, template: EventTemplate) => {
  if (template.customBackground) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    return
  }
  drawBackground(ctx, w, h, template.templateType === 'E_CERTIFICATE')
}

const paintArtwork = async (ctx: CanvasRenderingContext2D, w: number, h: number, template: EventTemplate) => {
  const url = await artworkFor(template)
  if (!url) return
  try {
    ctx.drawImage(await loadImage(url), 0, 0, w, h)
  } catch {
    // Keep the generated backdrop when the Canva artwork cannot be loaded.
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/* A4 — chunk pHYs 300 DPI ditulis dengan benar (300 DPI = 11811 px/m).
 * Dulu: `btoa(String.fromCharCode(...result))` melempar RangeError di atas
 * ~125 ribu argumen (PNG berfoto praktis selalu lebih besar) → metadata
 * DPI hilang diam-diam. Kini konversi base64 dilakukan per blok (chunked)
 * dan hasilnya bisa diverifikasi dengan `readPngDpi()`. */
const bytesToBase64Chunked = (bytes: Uint8Array): string => {
  const CHUNK = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export const withDpiBytes = (source: Uint8Array, dpi: number): Uint8Array => {
  if (source.length < 33) return source
  const ppm = Math.round(dpi / 0.0254)
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, 9)
  chunk.set([112, 72, 89, 115], 4)
  view.setUint32(8, ppm)
  view.setUint32(12, ppm)
  chunk[16] = 1
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  const result = new Uint8Array(source.length + chunk.length)
  result.set(source.subarray(0, 33))
  result.set(chunk, 33)
  result.set(source.subarray(33), 33 + chunk.length)
  return result
}

/** Baca kembali DPI dari chunk pHYs PNG (null bila tidak ada / bukan PNG).
 *  Dipakai untuk memverifikasi klaim "300 DPI" pada file hasil generate. */
export const readPngDpi = (dataUrl: string): number | null => {
  try {
    const bytes = base64ToBytes(dataUrl.split(',')[1] ?? '')
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null
    let offset = 8
    while (offset + 8 <= bytes.length) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8)
      const length = view.getUint32(0)
      const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7])
      if (type === 'pHYs' && length >= 9) {
        const dataView = new DataView(bytes.buffer, bytes.byteOffset + offset + 8, 9)
        const ppmX = dataView.getUint32(0)
        const unit = bytes[offset + 16]
        if (unit !== 1 || ppmX <= 0) return null
        return Math.round(ppmX * 0.0254)
      }
      if (type === 'IEND') return null
      offset += 12 + length
    }
    return null
  } catch {
    return null
  }
}

export const withDpi = (dataUrl: string, dpi: number): string => {
  try {
    const source = base64ToBytes(dataUrl.split(',')[1] ?? '')
    if (source.length < 33) return dataUrl
    return `data:image/png;base64,${bytesToBase64Chunked(withDpiBytes(source, dpi))}`
  } catch {
    return dataUrl
  }
}

export interface RenderOptions {
  template: EventTemplate
  photoUrl?: string
  data: Partial<Record<TextKey, string>>
  previewScale?: number
  dpi?: number
}

export interface RenderDetail {
  dataUrl: string
  /** A6 — true bila hasil memakai latar generik (master PSD/artwork tidak terpasang). */
  usedGenericFallback: boolean
  /** A8 — true bila foto gagal dimuat (digambar teks "Foto gagal dimuat"). */
  photoFailed: boolean
}

/** A6 — template tanpa artwork/master PSD: render jatuh ke latar generik
 *  (bukan desain PSD resmi). Sertifikat punya desain kertas sendiri, jadi
 *  tidak dihitung fallback generik. Ini soal jalur render canvas — jalur
 *  generate PSD punya master bawaan sendiri (Route A, assetGenerator),
 *  jadi label peringatan di halaman Aset juga memeriksa templateHasMaster.
 *  CATATAN (2026-12-05): predikat ini statis — "tidak ada master
 *  terpasang". renderTemplateDetailed/renderGrid20Detailed di bawah
 *  mencoba master bawaan situs DULU bila predikat ini true; latar generik
 *  + label jujur hanya dipakai bila master bawaan juga gagal dimuat.
 *  Jadi nilai `usedGenericFallback` hasil render-lah yang menentukan
 *  apakah hasil benar-benar memakai latar generik, bukan predikat ini. */
export const isGenericFallbackTemplate = (template: EventTemplate): boolean =>
  template.templateType !== 'E_CERTIFICATE'
  && !template.customBackground
  && !template.artworkKey
  && !template.overlayImageUrl
  && !template.photopea?.assetKey

/** Label jujur yang dicetak di hasil fallback generik (A6). */
export const GENERIC_FALLBACK_LABEL = 'Desain sederhana (master PSD tidak termuat)'

/* Kapan jalur canvas boleh memakai master PSD bawaan (Route A)?
 * Dulu hanya bila template tanpa master kustom (isGenericFallbackTemplate).
 * Setelah Template Designer auto-install, template punya photopea dengan
 * assetKey 'bundled:...' — master bawaan yang sama, hanya sudah terpasang.
 * Melewati Route A untuk kasus itu membuat jalur generik merender latar
 * putih polos (photoBox piksel dibaca sebagai persen) sehingga ZIP
 * per-peserta berisi PNG putih kosong (uji live 2026-12-05). E_CERTIFICATE
 * dikecualikan seperti sebelumnya: sertifikat tetap memakai desain kertas. */
const canUseBundledMasterPng = (template: EventTemplate): boolean =>
  template.templateType !== 'E_CERTIFICATE'
  && !!BUNDLED_MASTER_FILES[template.templateType]
  && (isGenericFallbackTemplate(template) || isBundledAssetKey(template.photopea?.assetKey))

/* Normalisasi kotak layoutConfig ke piksel kanvas saat ini.
 * layoutConfig didokumentasikan sebagai PERSEN (seed/default, AGENTS.md
 * "koordinat normalized %"), tetapi installBundled/Template.save menulis
 * PIKSEL dari bounds layer PSD (mis. {x:48,y:196,width:554,height:620}
 * untuk kanvas 1254). Pembaca lama membagi semua nilai dengan 100,
 * sehingga kotak foto terpasang mendarat di luar kanvas
 * (x=602,y=2458,w=6947,h=7775) dan hasil generik jadi putih polos.
 * Nilai >100 pasti piksel — bukan persen. */
export const boxToPx = (box: BoxConfig, w: number, h: number, canvasW: number, canvasH: number) => {
  const isPx = box.x > 100 || box.y > 100 || box.width > 100 || box.height > 100
  if (isPx) {
    const sx = w / canvasW
    const sy = h / canvasH
    return { x: box.x * sx, y: box.y * sy, width: box.width * sx, height: box.height * sy, shape: box.shape }
  }
  return { x: (box.x / 100) * w, y: (box.y / 100) * h, width: (box.width / 100) * w, height: (box.height / 100) * h, shape: box.shape }
}

export const renderTemplateDetailed = async (opts: RenderOptions): Promise<RenderDetail> => {
  const { template, photoUrl, data, previewScale = 1 } = opts
  // Route A di jalur canvas: template tanpa master kustom memakai master
  // PSD bawaan situs (seperti generateType) — bukan latar generik. Sama
  // untuk template yang master bawaannya sudah terpasang
  // (photopea.assetKey 'bundled:...', lihat canUseBundledMasterPng).
  // Hanya bila master bawaan gagal dimuat/di-parse (atau foto gagal
  // dimuat) render jatuh ke latar generik + label jujur di bawah.
  if (canUseBundledMasterPng(template)) {
    try {
      const dataUrl = await renderBundledMasterPng(template, data, photoUrl ? [photoUrl] : [])
      return { dataUrl: opts.dpi ? withDpi(dataUrl, opts.dpi) : dataUrl, usedGenericFallback: false, photoFailed: false }
    } catch {
      // Lanjut ke latar generik di bawah (bukan gagal diam-diam — label
      // dicetak di gambar dan usedGenericFallback dilaporkan ke pemanggil).
    }
  }
  const w = Math.round(template.canvasWidth * previewScale)
  const h = Math.round(template.canvasHeight * previewScale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const usedGenericFallback = isGenericFallbackTemplate(template)
  paintBackdrop(ctx, w, h, template)
  await paintArtwork(ctx, w, h, template)

  const box = template.layoutConfig.photoBox
  let photoFailed = false
  if (photoUrl && box.width > 0 && box.height > 0) {
    // boxToPx: photoBox bisa berisi piksel (ditulis installBundled) atau
    // persen (seed) — jangan bagi piksel dengan 100 (dulu: foto mendarat
    // di luar kanvas dan hasil jadi putih polos).
    const px = boxToPx(box, w, h, template.canvasWidth, template.canvasHeight)
    try {
      const img = await loadImage(photoUrl)
      ctx.save()
      traceBox(ctx, px)
      ctx.clip()
      const { dx, dy, w: iw, h: ih } = coverParams(img, px)
      ctx.drawImage(img, dx, dy, iw, ih)
      ctx.restore()
    } catch {
      // A8: kegagalan foto dilaporkan lewat `photoFailed` — pemanggil
      // (batch/ZIP) wajib menggagalkan baris ini, bukan membakar teks
      // error ke dalam arsip tanpa peringatan.
      photoFailed = true
      ctx.save()
      ctx.fillStyle = '#fee2e2'
      ctx.font = `bold ${Math.max(12, w * 0.018)}px Arial`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('Foto gagal dimuat', px.x + px.width / 2, px.y + px.height / 2)
      ctx.restore()
    }
    ctx.save()
    traceBox(ctx, px)
    ctx.lineWidth = Math.max(3, w * 0.005)
    ctx.strokeStyle = '#7C1D3E'
    ctx.stroke()
    ctx.restore()
    ctx.save()
    traceBox(ctx, px)
    ctx.lineWidth = Math.max(2, w * 0.002)
    ctx.strokeStyle = '#BD8A24'
    ctx.stroke()
    ctx.restore()
  }

  template.layoutConfig.texts.forEach((cfg) => drawText(ctx, cfg, data[cfg.key] ?? '', w, h))
  if (usedGenericFallback) {
    ctx.save()
    ctx.fillStyle = 'rgba(15,23,42,0.75)'
    ctx.font = `${Math.max(12, Math.round(w * 0.016))}px Inter, Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(GENERIC_FALLBACK_LABEL, w / 2, h - Math.max(16, h * 0.025))
    ctx.restore()
  }
  const output = canvas.toDataURL('image/png')
  return { dataUrl: opts.dpi ? withDpi(output, opts.dpi) : output, usedGenericFallback, photoFailed }
}

export const renderTemplate = async (opts: RenderOptions): Promise<string> =>
  (await renderTemplateDetailed(opts)).dataUrl

export interface GridRenderDetail {
  dataUrl: string
  /** A8 — indeks sel (0–19) yang fotonya gagal dimuat (sel dibiarkan kosong). */
  failedIndexes: number[]
}

export const renderGrid20Detailed = async (
  template: EventTemplate,
  photoUrls: string[],
  title: string,
  theme: string,
  previewScale = 1,
): Promise<GridRenderDetail> => {
  // Route A di jalur canvas (seperti renderTemplateDetailed di atas):
  // grid tanpa master kustom — atau dengan master bawaan terpasang —
  // memakai master PSD bawaan situs; bila gagal, jatuh ke grid generik
  // di bawah dengan pelaporan sel gagal per indeks.
  if (canUseBundledMasterPng(template)) {
    try {
      const dataUrl = await renderBundledMasterPng(template, { predikat_juara: title, tema_event: theme }, photoUrls)
      return { dataUrl, failedIndexes: [] }
    } catch {
      // Lanjut ke grid generik di bawah.
    }
  }
  const w = Math.round(template.canvasWidth * previewScale)
  const h = Math.round(template.canvasHeight * previewScale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  paintBackdrop(ctx, w, h, template)
  await paintArtwork(ctx, w, h, template)

  template.layoutConfig.texts.forEach((cfg) => {
    const value = cfg.key === 'predikat_juara' ? title : cfg.key === 'tema_event' ? theme : ''
    drawText(ctx, cfg, value, w, h)
  })

  const area = template.layoutConfig.gridArea ?? template.layoutConfig.photoBox
  const { x: ax, y: ay, width: aw, height: ah } = boxToPx(area, w, h, template.canvasWidth, template.canvasHeight)
  const gap = aw * 0.008
  const cellW = (aw - gap * 3) / 4
  const cellH = (ah - gap * 4) / 5
  const failedIndexes: number[] = []

  for (let i = 0; i < 20; i++) {
    const col = i % 4
    const row = Math.floor(i / 4)
    const cell = {
      x: ax + col * (cellW + gap),
      y: ay + row * (cellH + gap),
      width: cellW,
      height: cellH,
      shape: 'RECT' as const,
    }
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.fillRect(cell.x, cell.y, cell.width, cell.height)
    const url = photoUrls[i]
    if (url) {
      try {
        const img = await loadImage(url)
        ctx.save()
        traceBox(ctx, cell)
        ctx.clip()
        const { dx, dy, w: iw, h: ih } = coverParams(img, cell)
        ctx.drawImage(img, dx, dy, iw, ih)
        ctx.restore()
      } catch {
        // A8: sel gagal dicatat (dulu: diabaikan diam-diam) — pemanggil
        // wajib memperingatkan Admin sebelum grid diunduh/dipublikasikan.
        failedIndexes.push(i)
      }
    }
    ctx.strokeStyle = 'rgba(251,186,88,0.55)'
    ctx.lineWidth = Math.max(1, w * 0.001)
    ctx.strokeRect(cell.x, cell.y, cell.width, cell.height)
    ctx.fillStyle = 'rgba(15,23,42,0.75)'
    ctx.fillRect(cell.x, cell.y + cell.height - cellH * 0.16, cell.width, cellH * 0.16)
    ctx.fillStyle = '#fff'
    ctx.font = `bold ${Math.max(10, cellH * 0.1)}px Arial`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(i + 1).padStart(2, '0'), cell.x + cell.width / 2, cell.y + cell.height - cellH * 0.08)
  }
  return { dataUrl: canvas.toDataURL('image/png'), failedIndexes }
}

export const renderGrid20 = async (
  template: EventTemplate,
  photoUrls: string[],
  title: string,
  theme: string,
  previewScale = 1,
): Promise<string> => (await renderGrid20Detailed(template, photoUrls, title, theme, previewScale)).dataUrl

export const generateTemplateGuide = (template: EventTemplate): string => {
  const w = template.canvasWidth
  const h = template.canvasHeight
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([w * 0.008, w * 0.005])
  ctx.lineWidth = Math.max(2, w * 0.002)
  ctx.strokeStyle = '#22d3ee'
  ctx.fillStyle = '#22d3ee'
  ctx.textBaseline = 'middle'
  ctx.font = `bold ${Math.max(12, w * 0.016)}px Arial`

  const label = (text: string, x: number, y: number) => ctx.fillText(text, x, y)
  const box = boxToPx(template.layoutConfig.photoBox, w, h, w, h)
  const grid = template.templateType.startsWith('GRID_20')

  if (grid) {
    const area = boxToPx(template.layoutConfig.gridArea ?? template.layoutConfig.photoBox, w, h, w, h)
    const gap = area.width * 0.008
    const cellW = (area.width - gap * 3) / 4
    const cellH = (area.height - gap * 4) / 5
    for (let i = 0; i < 20; i++) {
      const x = area.x + (i % 4) * (cellW + gap)
      const y = area.y + Math.floor(i / 4) * (cellH + gap)
      ctx.strokeRect(x, y, cellW, cellH)
      label(String(i + 1).padStart(2, '0'), x + cellW / 2 - w * 0.008, y + cellH / 2)
    }
    label('AREA FOTO 4 x 5', area.x, Math.max(h * 0.02, area.y - h * 0.03))
  } else {
    ctx.strokeRect(box.x, box.y, box.width, box.height)
    label('FOTO - RECT', box.x, Math.max(h * 0.02, box.y - h * 0.03))
  }

  template.layoutConfig.texts.forEach((cfg) => {
    const th = Math.max(h * 0.02, (cfg.fontSize / 100) * h * 1.3)
    const x = (cfg.x / 100) * w
    const y = (cfg.y / 100) * h - th / 2
    const tw = (cfg.width / 100) * w
    ctx.strokeRect(x, y, tw, th)
    label(`{{${cfg.key}}}`, x + tw * 0.02, (cfg.y / 100) * h)
  })
  return canvas.toDataURL('image/png')
}

/* A12 — batas ZIP: satu arsip dibatasi jumlah file + perkiraan ukuran agar
 * tab tidak kehabisan memori pada batch besar (100 peserta × 10 foto).
 * Bila melebihi batas, file dipecah menjadi beberapa ZIP bernomor
 * (`nama.zip`, `nama-bag2.zip`, ...) yang diunduh berurutan.
 * Perkiraan ukuran dari panjang base64 (tanpa decode): len × 3/4. */
export const MAX_ZIP_FILES_PER_PART = 100
export const MAX_ZIP_BYTES_PER_PART = 200 * 1024 * 1024

export const estimateDataUrlBytes = (dataUrl: string): number => {
  const base64 = dataUrl.split(',')[1] ?? ''
  return Math.floor(base64.length * 3 / 4)
}

export const splitZipParts = (files: { name: string; dataUrl: string }[]): { name: string; dataUrl: string }[][] => {
  const parts: { name: string; dataUrl: string }[][] = []
  let current: { name: string; dataUrl: string }[] = []
  let currentBytes = 0
  for (const file of files) {
    const size = estimateDataUrlBytes(file.dataUrl)
    if (current.length > 0 && (current.length >= MAX_ZIP_FILES_PER_PART || currentBytes + size > MAX_ZIP_BYTES_PER_PART)) {
      parts.push(current)
      current = []
      currentBytes = 0
    }
    current.push(file)
    currentBytes += size
  }
  if (current.length) parts.push(current)
  return parts
}

export const downloadZip = async (files: { name: string; dataUrl: string }[], zipName: string) => {
  const parts = splitZipParts(files)
  const base = zipName.replace(/\.zip$/i, '')
  let totalBytes = 0
  for (let i = 0; i < parts.length; i++) {
    const partFiles = parts[i]
    const zip = new JSZip()
    partFiles.forEach((file) => {
      const base64 = file.dataUrl.split(',')[1]
      if (base64) zip.file(file.name, base64, { base64: true })
      totalBytes += estimateDataUrlBytes(file.dataUrl)
    })
    const blob = await zip.generateAsync({ type: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = parts.length === 1 ? zipName : `${base}-bag${i + 1}.zip`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return { parts: parts.length, files: files.length, totalBytes }
}

export const renderAndDownload = async (options: RenderOptions, filename: string) => {
  const url = await renderTemplate(options)
  downloadDataUrl(url, filename)
}
