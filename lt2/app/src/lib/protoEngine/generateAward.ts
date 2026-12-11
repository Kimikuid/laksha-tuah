/**
 * Generate E-Sertifikat + Stiker Piala via mesin prototipe (Fase 3
 * Tahap A) — kompatibel perilaku generateType untuk desain bawaan:
 * PNG per baris → saveArtwork + meta + onSave (psdStatus:'pending'),
 * PSD latar belakang → onSave ready/failed. Audit GENERATE_* sama.
 * Stiker PNG ber-metadata 300 DPI (perilaku lama withDpi dipertahankan).
 * Sertifikat boleh tanpa foto; stiker wajib foto — baris tanpa foto
 * gagal dengan alasan terlihat, bukan render kosong.
 * Desain hasil upload tetap jalur lama (master + mapping).
 */
import type { EventTemplate, GeneratedDesign } from '../../types'
import { saveArtwork, saveGeneratedDesignMeta } from '../assetStore'
import { recordAssetEvent } from '../assetAudit'
import { designForTemplate, designLabelFor } from '../../assets/masterPsd'
import { bytesToDataUrl, uid } from '../utils'
import { withDpi } from '../canvasEngine'
import { BUILTIN_FONT_FILES, getCachedFonts, normalizeFamilyName } from '../fonts'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from '../assetGenerator'
import { createProtoAward, exportAwardPng, type AwardArtworkLoader } from './render'
import { buildAwardPsd } from './psdWriter'
import { AWARD_DEFS, isAwardType, type AwardInput, type AwardType } from './awardDesign'

export interface GenerateAwardOptions extends GenerateTypeOptions {
  /** Loader artwork award (default dari situs) — bisa di-inject di test. */
  loadAwardArtwork?: AwardArtworkLoader
}

/** Tanggal pengumuman format panjang sertifikat, mis. "9 Januari 2027". */
export const formatTanggalSertifikat = (value?: string | null): string => {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric',
  })
}

/** Baris AssetRow → input award mesin baru. */
export const awardInputFromRow = (
  type: AwardType, row: AssetRow, opts: GenerateAwardOptions = {}, template?: EventTemplate,
): AwardInput => ({
  photoDataUrl: row.photos[0] || undefined,
  name: row.values['nama_anak']?.trim() || row.title,
  predicate: row.values['predikat_juara']?.trim() || (type === 'E_CERTIFICATE' ? 'Sertifikat Partisipasi' : 'Pemenang'),
  nomor: row.values['nomor_peserta'] ?? '',
  kategori: row.values['kategori'] ?? '',
  tema: row.values['tema_event'] ?? '',
  usia: row.values['usia'] ?? '',
  domisili: row.values['domisili'] ?? '',
  tanggal: formatTanggalSertifikat(opts.event?.announcementDate),
  eventLabel: `Event Ke-${opts.event?.eventNumber ?? template?.eventId ?? ''}`.replace(/Ke-$/, 'Ke-1'),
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

export const generateAwardRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateAwardOptions = {},
): Promise<GenerateTypeResult> => {
  if (!isAwardType(template.templateType)) {
    throw new Error(`generateAwardRows hanya untuk sertifikat/stiker, bukan ${template.templateType}.`)
  }
  const type = template.templateType
  const def = AWARD_DEFS[type]
  const actor = opts.actor ?? 'staf'
  const design = designForTemplate(template)
  const activeDesignId = design?.id ?? type.toLowerCase()
  const activeDesignLabel = design ? designLabelFor(design, template.layoutConfig) : type
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []
  const inputByRow: Array<AwardInput | undefined> = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      // Keberadaan foto ditentukan record/baris foto yang sudah
      // di-resolve pemanggil; di sini URL kosong = foto memang tidak
      // ada/tidak ter-resolve → stiker gagal beralasan, sertifikat lanjut.
      if (def.photoRequired && !row.photos.some(Boolean)) {
        throw new Error('Tidak ada foto untuk baris ini — lewati, jangan render stiker kosong.')
      }
      warnings.push(...fontWarningsFor(template, row))
      const input: AwardInput = {
        ...awardInputFromRow(type, row, opts, template),
        layerFonts: template.layoutConfig?.layerFonts,
      }
      inputByRow[i] = input
      const handle = await createProtoAward(document.createElement('canvas'), type, input, {
        doc: opts.edit?.protoAwardDoc,
        ...(opts.loadAwardArtwork ? { loadArtwork: opts.loadAwardArtwork } : {}),
      })
      let pngDataUrl: string
      try {
        pngDataUrl = exportAwardPng(handle)
      } finally {
        handle.dispose()
      }
      if (type.startsWith('TROPHY_STICKER')) pngDataUrl = withDpi(pngDataUrl, 300)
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
          const handle = await createProtoAward(document.createElement('canvas'), type, input, {
            doc: opts.edit?.protoAwardDoc,
            ...(opts.loadAwardArtwork ? { loadArtwork: opts.loadAwardArtwork } : {}),
          })
          let psdBytes: ArrayBuffer
          try {
            psdBytes = buildAwardPsd(handle)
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
