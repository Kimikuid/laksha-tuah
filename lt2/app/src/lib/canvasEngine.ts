import JSZip from 'jszip'
import type { BoxConfig, EventTemplate, TextConfig, TextKey } from '../types'
import { resolveArtwork } from './assetStore'
import { downloadDataUrl } from './utils'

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

const traceBox = (ctx: CanvasRenderingContext2D, box: BoxConfig) => {
  const { x, y, width: w, height: h } = box
  ctx.beginPath()
  if (box.shape === 'ARCH') {
    const r = Math.min(w / 2, h / 2)
    ctx.moveTo(x, y + h)
    ctx.lineTo(x, y + r)
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(x + w / 2, y + r, w / 2, r, 0, Math.PI, 0)
    } else {
      ctx.arc(x + r, y + r, r, Math.PI, 0)
    }
    ctx.lineTo(x + w, y + h)
  } else {
    const radius = Math.min(w, h) * 0.03
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
  }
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

export const withDpi = (dataUrl: string, dpi: number): string => {
  try {
    const binary = atob(dataUrl.split(',')[1])
    const source = Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
    if (source.length < 33) return dataUrl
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
    return `data:image/png;base64,${btoa(String.fromCharCode(...result))}`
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

export const renderTemplate = async (opts: RenderOptions): Promise<string> => {
  const { template, photoUrl, data, previewScale = 1 } = opts
  const w = Math.round(template.canvasWidth * previewScale)
  const h = Math.round(template.canvasHeight * previewScale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  paintBackdrop(ctx, w, h, template)
  await paintArtwork(ctx, w, h, template)

  const box = template.layoutConfig.photoBox
  if (photoUrl && box.width > 0 && box.height > 0) {
    const px = { x: (box.x / 100) * w, y: (box.y / 100) * h, width: (box.width / 100) * w, height: (box.height / 100) * h, shape: box.shape }
    try {
      const img = await loadImage(photoUrl)
      ctx.save()
      traceBox(ctx, px)
      ctx.clip()
      const { dx, dy, w: iw, h: ih } = coverParams(img, px)
      ctx.drawImage(img, dx, dy, iw, ih)
      ctx.restore()
    } catch {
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
  const output = canvas.toDataURL('image/png')
  return opts.dpi ? withDpi(output, opts.dpi) : output
}

export const renderGrid20 = async (
  template: EventTemplate,
  photoUrls: string[],
  title: string,
  theme: string,
  previewScale = 1,
): Promise<string> => {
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
  const ax = (area.x / 100) * w
  const ay = (area.y / 100) * h
  const aw = (area.width / 100) * w
  const ah = (area.height / 100) * h
  const gap = aw * 0.008
  const cellW = (aw - gap * 3) / 4
  const cellH = (ah - gap * 4) / 5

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
      } catch { /* ignore broken image */ }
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
  return canvas.toDataURL('image/png')
}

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

  const boxToPx = (box: BoxConfig) => ({
    x: (box.x / 100) * w,
    y: (box.y / 100) * h,
    width: (box.width / 100) * w,
    height: (box.height / 100) * h,
  })
  const label = (text: string, x: number, y: number) => ctx.fillText(text, x, y)
  const box = boxToPx(template.layoutConfig.photoBox)
  const grid = template.templateType.startsWith('GRID_20')

  if (grid) {
    const area = boxToPx(template.layoutConfig.gridArea ?? template.layoutConfig.photoBox)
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
    label(template.layoutConfig.photoBox.shape === 'ARCH' ? 'FOTO - ARCH' : 'FOTO - RECT', box.x, Math.max(h * 0.02, box.y - h * 0.03))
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

export const downloadZip = async (files: { name: string; dataUrl: string }[], zipName: string) => {
  const zip = new JSZip()
  files.forEach((file) => {
    const base64 = file.dataUrl.split(',')[1]
    if (base64) zip.file(file.name, base64, { base64: true })
  })
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = zipName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const renderAndDownload = async (options: RenderOptions, filename: string) => {
  const url = await renderTemplate(options)
  downloadDataUrl(url, filename)
}
