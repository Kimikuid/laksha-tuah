import type { AppState, EventTemplate, GeneratedDesign, Registration, TemplateType, TextKey, Winner } from '../types'
import { resolveArtwork, saveArtwork } from './assetStore'
import { downloadZip, withDpi } from './canvasEngine'
import { generatePsd, loadMasterPsd, renderPsdPngFromParsed } from './psdEngine'
import { bytesToDataUrl, getEvent, isApprovedStatus, padNumber, uid } from './utils'

export interface AssetRow {
  key: string
  registrationId?: string
  variant?: string
  title: string
  values: Record<TextKey, string>
  photos: string[]
}

export const TEMPLATE_LABELS: Record<TemplateType, string> = {
  PARTICIPANT_FRAME: 'Frame Peserta',
  WINNER_SINGLE_FRAME: 'Poster Pemenang',
  GRID_20_GOLDEN_TICKET: 'Grid 20 Golden Ticket',
  GRID_20_VOUCHER: 'Grid 20 Voucher',
  E_CERTIFICATE: 'E-Sertifikat',
  TROPHY_STICKER_1_LEG: 'Stiker Piala 1 Kaki',
  TROPHY_STICKER_2_LEGS: 'Stiker Piala 2 Kaki',
  TROPHY_STICKER_4_LEGS: 'Stiker Piala 4 Kaki',
  TEASER_OPENING: 'Teaser Opening',
  MAIN_BANNER: 'Banner Utama',
  TERMS_SLIDE: 'Slide Syarat',
  CRITERIA_SLIDE: 'Slide Kriteria',
  ANTI_ZONK_POSTER: 'Poster Anti Zonk',
  GIVEAWAY_POSTER: 'Poster Giveaway',
  CLOSE_BANNER: 'Banner Penutup',
}

const valuesOf = (reg: Registration, state: AppState, title: string): Record<TextKey, string> => ({
  nama_anak: reg.childFullName,
  nomor_peserta: `#${padNumber(reg.participantNumber ?? 0)}`,
  kategori: reg.category,
  predikat_juara: title,
  tema_event: getEvent(state.events, reg.eventId)?.theme ?? '',
})

const perPhoto = (reg: Registration, state: AppState, title: string, prefix: string): AssetRow[] =>
  reg.photos.map((photo, index) => ({
    key: `${prefix}-${index + 1}`,
    registrationId: reg.id,
    variant: `${prefix}-foto-${index + 1}`,
    title: `${title} · Foto ${index + 1}`,
    values: valuesOf(reg, state, title),
    photos: [photo.rawPhotoUrl],
  }))

export const buildRows = (state: AppState, eventId: number, type: TemplateType): AssetRow[] => {
  const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const regOf = (id: string) => state.registrations.find((r) => r.id === id)
  const photoOf = (winner: Winner) => {
    const reg = regOf(winner.registrationId)
    return reg?.photos.find((p) => p.id === winner.selectedPhotoId)?.rawPhotoUrl ?? reg?.photos[0]?.rawPhotoUrl
  }

  if (type === 'PARTICIPANT_FRAME') {
    return approved.flatMap((reg) => perPhoto(reg, state, reg.childFullName, reg.id))
  }
  if (type === 'E_CERTIFICATE') {
    return approved.flatMap((reg) => perPhoto(reg, state, 'Sertifikat Partisipasi', `cert-${reg.id}`))
  }
  if (type === 'WINNER_SINGLE_FRAME') {
    return winners.flatMap((winner) => {
      const reg = regOf(winner.registrationId)
      return reg ? perPhoto(reg, state, winner.awardTitle, `${winner.id}-poster`) : []
    })
  }
  if (type === 'GRID_20_GOLDEN_TICKET' || type === 'GRID_20_VOUCHER') {
    const group = type === 'GRID_20_GOLDEN_TICKET' ? 'GOLDEN_TICKET' : 'VOUCHER_EXTRA'
    const photos = winners.filter((w) => w.awardGroup === group).slice(0, 20).map(photoOf).filter((url): url is string => !!url)
    if (!photos.length) return []
    return [{
      key: `event-${eventId}`, title: type === 'GRID_20_GOLDEN_TICKET' ? '20 Golden Ticket' : '20 Juara Tambahan',
      values: {
        nama_anak: '', nomor_peserta: '', kategori: 'ALL',
        predikat_juara: type === 'GRID_20_GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN',
        tema_event: getEvent(state.events, eventId)?.theme ?? '',
      },
      photos,
    }]
  }
  if (type.startsWith('TROPHY_STICKER')) {
    const suffix = type.replace('TROPHY_STICKER_', '')
    const event = getEvent(state.events, eventId)
    const rows: AssetRow[] = winners
      .filter((w) => w.trophyType === suffix)
      .flatMap((winner) => {
        const reg = regOf(winner.registrationId)
        return reg ? perPhoto(reg, state, winner.awardTitle, `${winner.id}-stiker`) : []
      })
    for (const reg of approved) {
      const pkg = event?.packages.find((p) => p.id === reg.packageId)
      if (pkg?.trophyType !== suffix) continue
      rows.push(...perPhoto(reg, state, 'PESERTA ANTI ZONK', `anti-${reg.id}`))
    }
    return rows
  }
  return []
}

const photoSlots = (template: EventTemplate) => {
  const layers = template.photopea?.layers ?? {}
  return Object.keys(layers)
    .filter((key) => /^foto(_\d+)?$/i.test(key))
    .sort((a, b) => {
      const na = a === 'foto' ? 0 : Number(a.split('_')[1]) || 0
      const nb = b === 'foto' ? 0 : Number(b.split('_')[1]) || 0
      return na - nb
    })
    .map((key) => ({ key, layer: layers[key] }))
}

/** Muat byte master PSD (cache per kunci) — verbatim dari live.
 *  Dipakai generateType di bawah dan preview/uji Template Designer. */
const masterBytesCache = new Map<string, ArrayBuffer>()
export const loadMasterBytes = async (masterKey: string): Promise<ArrayBuffer> => {
  const cached = masterBytesCache.get(masterKey)
  if (cached) return cached
  const masterUrl = await resolveArtwork(masterKey)
  if (!masterUrl) throw new Error('Master PSD tidak ditemukan.')
  const bytes = await (await fetch(masterUrl)).arrayBuffer()
  masterBytesCache.set(masterKey, bytes)
  return bytes
}

export const generateType = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
): Promise<{ files: { name: string; dataUrl: string }[]; failed: string[]; psdPending: boolean }> => {
  const masterKey = template.photopea?.assetKey
  if (!masterKey) throw new Error('Master PSD belum tersedia.')
  const masterBytes = await loadMasterBytes(masterKey)
  // Master di-parse SEKALI (composite + layer teks); semua baris memakai hasil parse ini.
  const master = loadMasterPsd(masterBytes)
  const mapping = template.photopea?.layers ?? {}
  const slots = photoSlots(template)
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []

  // Fase 1 (ditunggu): render PNG lokal per baris → langsung jadi ZIP.
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      const values: Record<string, string> = {}
      for (const [token, layer] of Object.entries(mapping)) {
        if (/^foto(_\d+)?$/i.test(token) || !layer) continue
        const value = row.values[token as TextKey]
        if (value !== undefined) values[layer] = value
      }
      const photos = slots.flatMap((slot, index) => {
        const url = row.photos[index]
        if (!url || !slot.layer) return []
        return [{ layerName: slot.layer, dataUrl: url }]
      })
      let pngDataUrl = await renderPsdPngFromParsed(master, values, photos)
      if (template.templateType.startsWith('TROPHY_STICKER')) pngDataUrl = withDpi(pngDataUrl, 300)
      const pngBytes = Uint8Array.from(atob(pngDataUrl.split(',')[1]), (ch) => ch.charCodeAt(0))
      files.push({ name: `${String(i + 1).padStart(3, '0')}-${row.title.replace(/[^a-z0-9]+/gi, '-')}.png`, dataUrl: pngDataUrl })
      const design: GeneratedDesign = {
        id: uid('gen'), eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title,
        pngKey: await saveArtwork(new Blob([pngBytes], { type: 'image/png' }), pngDataUrl),
        createdAt: new Date().toISOString(),
      }
      designByRow[i] = design
      onSave(design)
    } catch {
      designByRow[i] = undefined
      failed.push(row.title)
    }
  }

  // Fase 2 (latar belakang, tidak menghambat ZIP): PSD editable per baris yang
  // berhasil; begitu jadi, desain yang sama disimpan ulang dengan psdKey.
  const psdPending = designByRow.some((d) => !!d)
  if (psdPending) {
    void (async () => {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const design = designByRow[i]
        if (!design) continue
        try {
          const values: Record<string, string> = {}
          for (const [token, layer] of Object.entries(mapping)) {
            if (/^foto(_\d+)?$/i.test(token) || !layer) continue
            const value = row.values[token as TextKey]
            if (value !== undefined) values[layer] = value
          }
          const photos = slots.flatMap((slot, index) => {
            const url = row.photos[index]
            if (!url || !slot.layer) return []
            return [{ layerName: slot.layer, dataUrl: url }]
          })
          const psdBytes = await generatePsd(masterBytes, values, photos)
          const psdDataUrl = bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop')
          onSave({
            ...design,
            psdKey: await saveArtwork(new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' }), psdDataUrl),
          })
        } catch {
          // PSD menyusul gagal untuk baris ini — PNG-nya sudah ada, jangan gagalkan ZIP.
        }
      }
    })()
  }
  return { files, failed, psdPending }
}

export const downloadTypeZip = async (type: TemplateType, files: { name: string; dataUrl: string }[]) => {
  if (!files.length) return
  const slug = type.toLowerCase()
  await downloadZip(files, `laksha-${slug}.zip`)
}

export const downloadAllZip = async (groups: { type: TemplateType; files: { name: string; dataUrl: string }[] }[]) => {
  const files = groups.flatMap((group) => group.files.map((file) => ({ ...file, name: `${group.type}/${file.name}` })))
  if (!files.length) return
  await downloadZip(files, 'laksha-semua-aset.zip')
}
