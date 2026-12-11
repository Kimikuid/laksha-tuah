/**
 * Generate Poster Pemenang via mesin prototipe (Fase 2) — kompatibel
 * perilaku generateType untuk WINNER_SINGLE_FRAME desain bawaan:
 * PNG per baris → saveArtwork + meta + onSave (psdStatus:'pending'),
 * PSD latar belakang → onSave ready/failed. Audit GENERATE_* sama.
 * Pemanggil auto-generate TIDAK berubah (routing di generateType).
 * Desain hasil upload tetap jalur lama (master + mapping).
 */
import type { EventTemplate, GeneratedDesign } from '../../types'
import { saveArtwork, saveGeneratedDesignMeta } from '../assetStore'
import { recordAssetEvent } from '../assetAudit'
import { designForTemplate, designLabelFor } from '../../assets/masterPsd'
import { bytesToDataUrl, uid } from '../utils'
import { BUILTIN_FONT_FILES, getCachedFonts, normalizeFamilyName } from '../fonts'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from '../assetGenerator'
import { createProtoPoster, exportPosterPng, type PosterArtworkLoader } from './render'
import { buildPosterPsd } from './psdWriter'
import type { PosterInput } from './posterDesign'

export interface GeneratePosterOptions extends GenerateTypeOptions {
  /** Loader artwork (default dari situs) — bisa di-inject di test. */
  loadArtwork?: PosterArtworkLoader
}

/** Baris AssetRow pemenang → input poster mesin baru. */
export const posterInputFromRow = (row: AssetRow, _opts: GeneratePosterOptions = {}): PosterInput => ({
  photoDataUrl: row.photos[0],
  name: row.values['nama_anak']?.trim() || row.title,
  predicate: row.values['predikat_juara']?.trim() || 'Pemenang',
  nomor: row.values['nomor_peserta'] ?? '',
  kategori: row.values['kategori'] ?? '',
  tema: row.values['tema_event'] ?? '',
  usia: row.values['usia'] ?? '',
  domisili: row.values['domisili'] ?? '',
  photoFit: row.photoFit,
})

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

export const generatePosterRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GeneratePosterOptions = {},
): Promise<GenerateTypeResult> => {
  const actor = opts.actor ?? 'staf'
  const design = designForTemplate(template)
  const activeDesignId = design?.id ?? 'pemenang'
  const activeDesignLabel = design ? designLabelFor(design, template.layoutConfig) : 'Pemenang'
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []
  const inputByRow: Array<PosterInput | undefined> = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      if (!row.photos.length) {
        throw new Error('Tidak ada foto untuk baris ini — lewati, jangan render poster kosong.')
      }
      warnings.push(...fontWarningsFor(template, row))
      const input: PosterInput = {
        ...posterInputFromRow(row, opts),
        layerFonts: template.layoutConfig?.layerFonts,
      }
      inputByRow[i] = input
      const handle = await createProtoPoster(document.createElement('canvas'), input, {
        doc: opts.edit?.protoPosterDoc,
        ...(opts.loadArtwork ? { loadArtwork: opts.loadArtwork } : {}),
      })
      let pngDataUrl: string
      try {
        pngDataUrl = exportPosterPng(handle)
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
          const handle = await createProtoPoster(document.createElement('canvas'), input, {
            doc: opts.edit?.protoPosterDoc,
            ...(opts.loadArtwork ? { loadArtwork: opts.loadArtwork } : {}),
          })
          let psdBytes: ArrayBuffer
          try {
            psdBytes = buildPosterPsd(handle)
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
