/**
 * Generate Frame Peserta via mesin prototipe — kompatibel perilaku
 * generateType untuk frame (lihat ENGINE-REPLACE.md A3-13): per baris
 * bangun kanvas dari FrameInput (values dari AssetRow, foto photos[0],
 * photoFit), PNG → saveArtwork + saveGeneratedDesignMeta + onSave
 * (psdStatus:'pending'), lalu PSD latar belakang → onSave
 * ({...design, psdKey, psdStatus:'ready'}) / 'failed'. Audit via
 * recordAssetEvent (GENERATE_PNG / GENERATE_PSD / GENERATE_GAGAL /
 * PSD_GAGAL). Dedupe ditangani store.saveGeneratedDesign (kunci
 * templateType + registrationId + variant) seperti jalur lama.
 */
import type { ContestEvent, EventTemplate, GeneratedDesign, Prize } from '../../types'
import { saveArtwork, saveGeneratedDesignMeta } from '../assetStore'
import { recordAssetEvent } from '../assetAudit'
import { designForTemplate, designLabelFor } from '../../assets/masterPsd'
import { bytesToDataUrl, uid } from '../utils'
import { BUILTIN_FONT_FILES, getCachedFonts, normalizeFamilyName } from '../fonts'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from '../assetGenerator'
import { createProtoFrame, exportProtoPng } from './render'
import { buildProtoPsd } from './psdWriter'
import { makeFrameInfo } from './frameInfo'
import { FRAME_VARIANTS, type FrameInput, type FrameVariantKey } from './frameDesign'

export interface GenerateFrameOptions extends GenerateTypeOptions {
  /** Label event untuk baris keterangan, mis. 'Event Ke-1'. */
  eventLabel?: string
  /** Hadiah asli event (untuk panel info) — kosong bila tidak ada. */
  prizes?: Prize[]
  /** Event (untuk igHandle panel info). */
  event?: ContestEvent | null
}

/** Varian frame aktif dari template (id desain maroon/pink). */
const frameVariantOf = (template: EventTemplate): FrameVariantKey => {
  const id = designForTemplate(template)?.id
  return id === 'pink' ? 'pink' : 'maroon'
}

/** Baris AssetRow → input frame mesin baru. */
export const frameInputFromRow = (
  template: EventTemplate, row: AssetRow, opts: GenerateFrameOptions = {},
): FrameInput => {
  const name = row.values['nama_anak']?.trim() || row.title
  const nomor = row.values['nomor_peserta']?.trim() || ''
  const kategori = row.values['kategori']?.trim() || ''
  // Nomor ala kartu nomor Pink (§B7): "#001 • BABY" (tanpa awalan dan
  // tanpa event — event sudah jelas dari konteks halaman).
  const sub = nomor
    ? `#${nomor.replace(/^#/, '')}${kategori ? ` • ${kategori}` : ''}`
    : (opts.eventLabel ?? '')
  return {
    photoDataUrl: row.photos[0],
    photoId: opts.edit?.protoDoc?.photo?.id,
    name,
    sub,
    variant: frameVariantOf(template),
    layerFonts: template.layoutConfig?.layerFonts,
    photoFit: row.photoFit,
    // Panel info dari data asli (tema + hadiah event, biaya pendaftaran,
    // usia + domisili untuk kartu data Pink).
    info: makeFrameInfo(
      row.values['tema_event'] ?? '',
      opts.prizes ?? [],
      row.values['biaya_daftar'] ?? '',
      opts.event ?? null,
      row.values['usia'] ?? '',
      row.values['domisili'] ?? '',
    ),
  }
}

/** Peringatan font: family layerFonts yang tidak ada di registry. */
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

export const generateFrameRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateFrameOptions = {},
): Promise<GenerateTypeResult> => {
  const actor = opts.actor ?? 'staf'
  const activeDesignId = frameVariantOf(template)
  const design = designForTemplate(template)
  const activeDesignLabel = design ? designLabelFor(design, template.layoutConfig) : FRAME_VARIANTS[activeDesignId] ? activeDesignId : undefined
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []
  const inputByRow: Array<FrameInput | undefined> = []

  // Fase 1 (ditunggu): PNG per baris → langsung jadi ZIP.
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      if (!row.photos.length) {
        throw new Error('Tidak ada foto untuk baris ini — lewati, jangan render frame kosong.')
      }
      warnings.push(...fontWarningsFor(template, row))
      const input = frameInputFromRow(template, row, opts)
      inputByRow[i] = input
      const handle = await createProtoFrame(document.createElement('canvas'), input, { doc: opts.edit?.protoDoc })
      let pngDataUrl: string
      try {
        pngDataUrl = exportProtoPng(handle)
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

  // Fase 2 (latar belakang, tidak menghambat ZIP): PSD per baris berhasil.
  const psdPending = designByRow.some((d) => !!d)
  if (psdPending) {
    void (async () => {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const designRow = designByRow[i]
        const input = inputByRow[i]
        if (!designRow || !input) continue
        try {
          const handle = await createProtoFrame(document.createElement('canvas'), input, { doc: opts.edit?.protoDoc })
          let psdBytes: ArrayBuffer
          try {
            psdBytes = buildProtoPsd(handle)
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
