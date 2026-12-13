/**
 * Generate banner/slide 7 tipe via mesin prototipe (Fase 3 Tahap C) —
 * kompatibel perilaku generateType untuk desain bawaan: PNG per baris
 * (satu baris per event) → saveArtwork + meta + onSave
 * (psdStatus:'pending'), PSD latar belakang → onSave ready/failed.
 * Audit GENERATE_* sama. Tanpa foto peserta.
 * Desain hasil upload tetap jalur lama (master + mapping).
 */
import type { EventTemplate, GeneratedDesign } from '../../types'
import { saveArtwork, saveGeneratedDesignMeta } from '../assetStore'
import { recordAssetEvent } from '../assetAudit'
import { designForTemplate, designLabelFor } from '../../assets/masterPsd'
import { bytesToDataUrl, enabledCategoriesOf, eventIg, rupiah, totalPrizeCash, uid } from '../utils'
import { BUILTIN_FONT_FILES, getCachedFonts, normalizeFamilyName } from '../fonts'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from '../assetGenerator'
import { createProtoBanner, exportBannerPng, type BannerArtworkLoader } from './render'
import { buildBannerPsd } from './psdWriter'
import { formatTanggalSertifikat } from './generateAward'
import { isBannerType, type BannerInput, type BannerType } from './bannerDesign'

export interface GenerateBannerOptions extends GenerateTypeOptions {
  /** Loader artwork banner (default dari situs) — bisa di-inject di test. */
  loadBannerArtwork?: BannerArtworkLoader
}

/** Baris AssetRow + konteks event → input banner mesin baru. */
export const bannerInputFromRow = (
  _type: BannerType, row: AssetRow, opts: GenerateBannerOptions = {}, template?: EventTemplate,
): BannerInput => {
  const event = opts.event ?? null
  const totalCash = opts.prizes?.length ? totalPrizeCash(opts.prizes, enabledCategoriesOf(event)) : 0
  const harga = (trophyType: string) =>
    event?.packages.find((p) => p.trophyType === trophyType && p.isActive !== false)?.price
  const harga1 = harga('1_LEG')
  const harga2 = harga('2_LEGS')
  return {
    tema: row.values['tema_event'] ?? '',
    eventLabel: `Event Ke-${event?.eventNumber ?? template?.eventId ?? ''}`.replace(/Ke-$/, 'Ke-1'),
    tanggal: formatTanggalSertifikat(event?.announcementDate),
    ...(totalCash > 0 ? { hadiahNilai: rupiah(totalCash) } : {}),
    ...(harga1 ? { harga1: rupiah(harga1) } : {}),
    ...(harga2 ? { harga2: rupiah(harga2) } : {}),
    ig: eventIg(event),
  }
}

const fontWarningsFor = (template: EventTemplate, row: AssetRow): string[] => {
  const entries = getCachedFonts() ?? BUILTIN_FONT_FILES
  const known = new Set(entries.map((e) => normalizeFamilyName(e.family)))
  const warnings: string[] = []
  for (const fam of Object.values(template.layoutConfig?.layerFonts ?? {})) {
    if (fam && !known.has(normalizeFamilyName(fam))) {
      warnings.push(`${row.title}: font '${fam}' tidak ada di registry — dipakai font pengganti.`)
    }
  }
  return warnings
}

export const generateBannerRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateBannerOptions = {},
): Promise<GenerateTypeResult> => {
  if (!isBannerType(template.templateType)) {
    throw new Error(`generateBannerRows hanya untuk banner/slide, bukan ${template.templateType}.`)
  }
  const type = template.templateType
  const actor = opts.actor ?? 'staf'
  const design = designForTemplate(template)
  const activeDesignId = design?.id ?? type.toLowerCase()
  const activeDesignLabel = design ? designLabelFor(design, template.layoutConfig) : type
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []
  const inputByRow: Array<BannerInput | undefined> = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      warnings.push(...fontWarningsFor(template, row))
      const input: BannerInput = {
        ...bannerInputFromRow(type, row, opts, template),
        layerFonts: template.layoutConfig?.layerFonts,
      }
      inputByRow[i] = input
      const handle = await createProtoBanner(document.createElement('canvas'), type, input, {
        doc: opts.edit?.protoBannerDoc,
        ...(opts.loadBannerArtwork ? { loadArtwork: opts.loadBannerArtwork } : {}),
      })
      let pngDataUrl: string
      try {
        pngDataUrl = exportBannerPng(handle)
      } finally {
        handle.dispose()
      }
      files.push({ name: `${String(i + 1).padStart(3, '0')}-${row.title.replace(/[^a-z0-9]+/gi, '-')}.png`, dataUrl: pngDataUrl })
      const pngBytes = Uint8Array.from(atob(pngDataUrl.split(',')[1]), (ch) => ch.charCodeAt(0))
      const pngKey = await saveArtwork(new Blob([pngBytes], { type: 'image/png' }), pngDataUrl)
      const designRow: GeneratedDesign = {
        id: uid('gen'), eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title,
        designId: activeDesignId, designLabel: activeDesignLabel,
        pngKey, generatedBy: actor, psdStatus: 'pending',
        ...(opts.edit ? { edit: opts.edit } : {}),
        createdAt: new Date().toISOString(),
      }
      designByRow[i] = designRow
      saveGeneratedDesignMeta({
        key: pngKey, kind: 'png', eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title, createdAt: designRow.createdAt,
        designId: activeDesignId, designLabel: activeDesignLabel,
        ...(opts.edit ? { edit: opts.edit } : {}),
      })
      onSave(designRow)
      recordAssetEvent({
        actor, action: 'GENERATE_PNG', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'sukses',
      })
    } catch (err) {
      designByRow[i] = undefined
      inputByRow[i] = undefined
      const reason = err instanceof Error ? err.message : 'Gagal generate.'
      failed.push(`${row.title} — ${reason}`)
      recordAssetEvent({
        actor, action: 'GENERATE_GAGAL', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'gagal', detail: reason,
      })
    }
  }

  const psdPending = designByRow.some((d) => !!d)
  if (psdPending) {
    void (async () => {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const designRow = designByRow[i]
        const input = inputByRow[i]
        if (!designRow || !input) continue
        try {
          const handle = await createProtoBanner(document.createElement('canvas'), type, input, {
            doc: opts.edit?.protoBannerDoc,
            ...(opts.loadBannerArtwork ? { loadArtwork: opts.loadBannerArtwork } : {}),
          })
          let psdBytes: ArrayBuffer
          try {
            psdBytes = buildBannerPsd(handle)
          } finally {
            handle.dispose()
          }
          const psdDataUrl = bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop')
          const psdKey = await saveArtwork(new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' }), psdDataUrl)
          saveGeneratedDesignMeta({
            key: psdKey, kind: 'psd', eventId: template.eventId, registrationId: row.registrationId,
            templateType: template.templateType, variant: row.variant, title: row.title, createdAt: designRow.createdAt,
            designId: activeDesignId, designLabel: activeDesignLabel,
            ...(opts.edit ? { edit: opts.edit } : {}),
          })
          onSave({ ...designRow, psdKey, psdStatus: 'ready' })
          recordAssetEvent({
            actor, action: 'GENERATE_PSD', templateType: template.templateType,
            registrationId: row.registrationId, title: row.title, result: 'sukses',
          })
        } catch (err) {
          onSave({ ...designRow, psdStatus: 'failed' })
          recordAssetEvent({
            actor, action: 'PSD_GAGAL', templateType: template.templateType,
            registrationId: row.registrationId, title: row.title, result: 'gagal',
            detail: err instanceof Error ? err.message : 'Gagal generate PSD.',
          })
        }
      }
    })()
  }
  return { files, failed, psdPending, warnings }
}
