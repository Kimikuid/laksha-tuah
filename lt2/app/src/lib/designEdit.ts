/**
 * Live-edit hasil generate (v1).
 *
 * Editor membuka satu GeneratedDesign, merekonstruksi baris render aslinya
 * (nilai teks + foto dari pendaftaran/pemenang), lalu membiarkan staf
 * mengubah: foto yang dipakai, posisi/zoom foto, varian desain
 * (Maroon/Pink), dan override teks nama/nomor. Pratinjau di-render ulang
 * live lewat jalur render yang sama dengan generate
 * (renderPsdPngFromParsedDetailed via loadRenderSetup/renderRowPng);
 * Simpan me-render penuh lewat generateType (PNG + PSD) dan mengganti
 * desain lama (varian sama, id baru — dedupe applySaveGeneratedDesign
 * menghapus blob lama). Jejak audit EDIT_DESAIN tercatat.
 *
 * Batasan v1 (didokumentasikan):
 * - Generate ulang manual (Generate Semua / batch) atas varian yang sama
 *   menimpa hasil edit dengan render default; auto-generate TIDAK menimpa
 *   (melewati varian yang sudah ada).
 * - Editor untuk PARTICIPANT_FRAME, WINNER_SINGLE_FRAME, dan award
 *   (E_CERTIFICATE + TROPHY_STICKER_* sejak Fase 3 Tahap A).
 * - Simpan dimatikan sementara PSD desain masih 'pending' (fase PSD
 *   latar belakang bisa menimpa hasil edit varian yang sama).
 *
 * Fusi Fabric (v2, 2026-12-09): pratinjau yang sama kini dilapisi kanvas
 * Fabric transparan — satu rect seleksi = kotak foto terpasang; geser/
 * skala rect dipetakan kembali ke PhotoFit (fitToPhotoRect /
 * photoRectToFit). Fabric HANYA lapisan interaksi: output tetap lewat
 * mesin Laksha (generateType/generatePsd dari master PSD), bukan writer
 * PSD baru. Zoom boleh di bawah 100% sampai foto terlihat utuh — lantai
 * dari minZoomForFit, ditegakkan clampPhotoFit/pinchZoom lewat param
 * minZoom dan diteruskan ke buildEditRow/saveEditedDesign.
 *
 * Mesin prototipe (v3, Fase 1, 2026-12-10): Frame Peserta TIDAK lagi
 * memakai jalur master di atas — ProtoFrameEditor mengedit dokumen
 * layer (DesignEdit.protoDoc) dan saveEditedDesign merender lewat
 * generateFrameRows (PNG + PSD dari writer prototipe, tanpa master).
 * Poster Pemenang (Fase 2, 2026-12-11): ProtoPosterEditor + generatePosterRows
 * untuk desain bawaan; desain upload tetap jalur v2.
 */
import type { AppState, DesignEdit, EventTemplate, GeneratedDesign, PhotoFit, Registration } from '../types'
import type { AssetRow } from './assetGenerator'
import { buildRowsDetailed, effectiveTemplate, generateType, gridWinnerEntries, loadRenderSetup, renderRowPng, templateHasMaster } from './assetGenerator'
import { generateFrameRows } from './protoEngine/generateFrame'
import { generatePosterRows } from './protoEngine/generatePoster'
import { generateAwardRows } from './protoEngine/generateAward'
import { isAwardType } from './protoEngine/awardDesign'
import { generateGridRows } from './protoEngine/generateGrid'
import { isGridType } from './protoEngine/gridDesign'
import { generateBannerRows } from './protoEngine/generateBanner'
import { isBannerType } from './protoEngine/bannerDesign'
import { designEngine, designForTemplate } from '../assets/masterPsd'
import { clampPhotoFit, defaultPhotoFit, fittedPhotoRect, minZoomForFit } from './psdEngine'
import { resolveRegistrationPhotos } from './gasPhoto'
import { recordAssetEvent } from './assetAudit'
import { getEvent, padNumber } from './utils'

export { clampPhotoFit, defaultPhotoFit, minZoomForFit }

/** Ukuran handle sudut Fabric (dari prototipe): 40px layar, 88px area sentuh. */
export const FABRIC_HANDLE_SIZE = 40
export const FABRIC_TOUCH_SIZE = 88

/** Rect dalam piksel layar (CSS) — posisi foto di pratinjau untuk Fabric. */
export type DisplayRect = { left: number; top: number; width: number; height: number }

/**
 * PhotoFit → rect foto di layar pratinjau, untuk kotak seleksi Fabric.
 * `scale` = lebar tampil : lebar kanvas desain; `offset` = posisi
 * kiri-atas gambar pratinjau di dalam wadahnya.
 */
export const fitToPhotoRect = (
  fit: PhotoFit,
  imgWidth: number,
  imgHeight: number,
  box: { x: number; y: number; width: number; height: number },
  scale: number,
  offset: { x: number; y: number },
): DisplayRect => {
  const r = fittedPhotoRect(imgWidth, imgHeight, box, fit)
  return {
    left: offset.x + (box.x + r.x) * scale,
    top: offset.y + (box.y + r.y) * scale,
    width: r.width * scale,
    height: r.height * scale,
  }
}

/**
 * Rect foto di layar pratinjau (dari gestur Fabric: geser/skala) → PhotoFit.
 * Zoom dihitung dari lebar rect terhadap lebar cover-fit; dx/dy dari
 * pergeseran titik tengah rect terhadap titik tengah kotak foto.
 */
export const photoRectToFit = (
  rect: DisplayRect,
  imgWidth: number,
  imgHeight: number,
  box: { x: number; y: number; width: number; height: number },
  scale: number,
  offset: { x: number; y: number },
  minZoom = 1,
): PhotoFit => {
  if (!scale || !imgWidth || !imgHeight || !box.width || !box.height) return defaultPhotoFit()
  const cover = Math.max(box.width / imgWidth, box.height / imgHeight)
  const zoom = rect.width / (imgWidth * cover * scale)
  const rectCx = rect.left + rect.width / 2
  const rectCy = rect.top + rect.height / 2
  const boxCx = offset.x + (box.x + box.width / 2) * scale
  const boxCy = offset.y + (box.y + box.height / 2) * scale
  return clampPhotoFit({
    dx: (rectCx - boxCx) / (box.width * scale),
    dy: (rectCy - boxCy) / (box.height * scale),
    zoom,
  }, minZoom)
}

/**
 * Geser (drag) pada pratinjau → penyesuaian foto baru. `dxPx`/`dyPx`
 * diukur dalam piksel layar pratinjau; dipetakan ke fraksi kotak foto
 * lewat rasio lebar kanvas : lebar kotak foto.
 */
export const dragFitDelta = (
  start: PhotoFit,
  dxPx: number,
  dyPx: number,
  displayedWidth: number,
  displayedHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  boxWidth: number,
  boxHeight: number,
): PhotoFit => {
  if (!displayedWidth || !displayedHeight || !boxWidth || !boxHeight) return start
  return clampPhotoFit({
    dx: start.dx + (dxPx / displayedWidth) * (canvasWidth / boxWidth),
    dy: start.dy + (dyPx / displayedHeight) * (canvasHeight / boxHeight),
    zoom: start.zoom,
  })
}

/**
 * Zoom dari gestur pinch dua jari: skala jarak antar jari terhadap jarak
 * awal. Dibatasi `minZoom`–300% (default 100–300% seperti slider).
 * Jarak tidak valid → zoom awal (tanpa perubahan).
 */
export const pinchZoom = (startZoom: number, startDistance: number, distance: number, minZoom = 1): number => {
  if (!Number.isFinite(startZoom) || !Number.isFinite(startDistance) || !Number.isFinite(distance) || startDistance <= 0 || distance <= 0) {
    return clampPhotoFit({ ...defaultPhotoFit(), zoom: startZoom }, minZoom).zoom
  }
  return clampPhotoFit({ ...defaultPhotoFit(), zoom: (startZoom * distance) / startDistance }, minZoom).zoom
}

/** Pendaftaran pemilik satu desain (null bila tidak ditemukan). */
export const registrationOfDesign = (state: AppState, design: GeneratedDesign): Registration | undefined =>
  state.registrations.find((r) => r.id === design.registrationId)

/** Foto default satu desain: foto varian (frame) / foto terpilih pemenang (poster). */
const defaultPhotoIdOf = (state: AppState, design: GeneratedDesign, reg: Registration): string | undefined => {
  if (design.templateType === 'WINNER_SINGLE_FRAME') {
    const winner = state.winners.find((w) => `${w.id}-poster` === design.variant)
    return winner?.selectedPhotoId ?? reg.photos[0]?.id
  }
  // Stiker pemenang: varian `${winner.id}-stiker` → foto terpilih pemenang;
  // stiker Anti Zonk + sertifikat → foto pertama pendaftaran.
  if (design.templateType.startsWith('TROPHY_STICKER')) {
    const winner = state.winners.find((w) => `${w.id}-stiker` === design.variant)
    return winner?.selectedPhotoId ?? reg.photos[0]?.id
  }
  // Frame peserta: varian `${reg.id}-foto-${i}` → foto ke-i.
  const match = /-foto-(\d+)$/.exec(design.variant ?? '')
  const index = match ? Number(match[1]) - 1 : 0
  return reg.photos[index]?.id ?? reg.photos[0]?.id
}

/** Penyesuaian awal editor untuk satu desain (dari edit tersimpan / default). */
export const resolveEditDefaults = (state: AppState, design: GeneratedDesign): DesignEdit => {
  const reg = registrationOfDesign(state, design)
  return {
    photoId: design.edit?.photoId ?? (reg ? defaultPhotoIdOf(state, design, reg) : undefined),
    photoFit: design.edit?.photoFit ? { ...design.edit.photoFit } : defaultPhotoFit(),
    designId: design.edit?.designId ?? design.designId,
    textOverrides: design.edit?.textOverrides ? { ...design.edit.textOverrides } : {},
    // Dokumen layer mesin prototipe (frame saja): salin dalam (JSON) supaya
    // edit editor tidak memutasi desain tersimpan sebelum Simpan.
    protoDoc: design.edit?.protoDoc ? JSON.parse(JSON.stringify(design.edit.protoDoc)) as DesignEdit['protoDoc'] : undefined,
    protoPosterDoc: design.edit?.protoPosterDoc ? JSON.parse(JSON.stringify(design.edit.protoPosterDoc)) as DesignEdit['protoPosterDoc'] : undefined,
    protoAwardDoc: design.edit?.protoAwardDoc ? JSON.parse(JSON.stringify(design.edit.protoAwardDoc)) as DesignEdit['protoAwardDoc'] : undefined,
    protoGridDoc: design.edit?.protoGridDoc ? JSON.parse(JSON.stringify(design.edit.protoGridDoc)) as DesignEdit['protoGridDoc'] : undefined,
    protoBannerDoc: design.edit?.protoBannerDoc ? JSON.parse(JSON.stringify(design.edit.protoBannerDoc)) as DesignEdit['protoBannerDoc'] : undefined,
  }
}

/**
 * Rekonstruksi baris render untuk satu desain + penyesuaiannya.
 * Mengembalikan null bila baris asli tidak bisa dibangun lagi
 * (pendaftaran/pemenang/foto sudah dihapus, atau foto belum ter-resolve).
 * Pemanggil wajib me-resolve foto dulu (resolveRegistrationPhotos) bila
 * mode GAS — rawPhotoUrl kosong tidak bisa di-render.
 */
export const buildEditRow = (state: AppState, design: GeneratedDesign, edit: DesignEdit, minZoom = 1): AssetRow | null => {
  // Grid 20 tidak punya pendaftaran pemilik tunggal: baris dibangun dari
  // pemenang grup event (urutan sel = gridWinnerEntries). Hasil lama
  // tanpa variant dicari by key event-{id}. Foto per sel mengikuti
  // protoGridDoc.photoIds bila ada (ganti foto editor), selain itu foto
  // terpilih pemenang. Pemanggil me-resolve foto semua pendaftaran dulu.
  // Banner/slide tidak punya pendaftaran pemilik: satu baris per event
  // (variant banner-{eventId}), tanpa foto. Override tema saja.
  if (isBannerType(design.templateType)) {
    const { rows } = buildRowsDetailed(state, design.eventId, design.templateType)
    const base = rows.find((r) => r.variant === design.variant)
      ?? rows.find((r) => r.key === `event-${design.eventId}`)
      ?? rows[0]
    if (!base) return null
    const values = { ...base.values }
    if (edit.textOverrides?.tema_event?.trim()) values['tema_event'] = edit.textOverrides.tema_event.trim()
    return { ...base, variant: base.variant ?? `banner-${design.eventId}`, photos: [], values }
  }
  if (isGridType(design.templateType)) {
    const { rows } = buildRowsDetailed(state, design.eventId, design.templateType)
    const base = rows.find((r) => r.variant === design.variant)
      ?? rows.find((r) => r.key === `event-${design.eventId}`)
      ?? rows[0]
    if (!base) return null
    const { entries } = gridWinnerEntries(state, design.eventId, design.templateType)
    const photos = entries.map((entry, i) => {
      const wantedId = edit.protoGridDoc?.photoIds?.[i] ?? entry.photoId
      const photo = entry.reg.photos.find((ph) => ph.id === wantedId)
        ?? entry.reg.photos.find((ph) => ph.id === entry.photoId)
      return photo?.rawPhotoUrl ?? ''
    })
    if (!photos.some(Boolean)) return null
    const values = { ...base.values }
    const overrides = edit.textOverrides ?? {}
    if (overrides.predikat_juara?.trim()) values['predikat_juara'] = overrides.predikat_juara.trim()
    if (overrides.tema_event?.trim()) values['tema_event'] = overrides.tema_event.trim()
    return {
      ...base,
      variant: base.variant ?? `grid-${design.eventId}`,
      photos,
      ...(edit.photoFit ? { photoFit: clampPhotoFit(edit.photoFit, minZoom) } : {}),
      values,
    }
  }
  const reg = registrationOfDesign(state, design)
  if (!reg) return null
  const { rows } = buildRowsDetailed(state, design.eventId, design.templateType)
  const base = rows.find((r) => r.variant === design.variant)
  if (!base) return null
  const chosenId = edit.photoId ?? defaultPhotoIdOf(state, design, reg)
  const chosen = reg.photos.find((p) => p.id === chosenId) ?? reg.photos[0]
  // Sertifikat boleh tanpa foto (Fase 3): baris tetap dibangun dengan
  // photos kosong. Tipe lain wajib foto ter-resolve.
  if (!chosen?.rawPhotoUrl && design.templateType !== 'E_CERTIFICATE') return null
  const values = { ...base.values }
  const overrides = edit.textOverrides ?? {}
  if (overrides.nama_anak?.trim()) values['nama_anak'] = overrides.nama_anak.trim()
  if (overrides.predikat_juara?.trim()) values['predikat_juara'] = overrides.predikat_juara.trim()
  if (overrides.nomor_peserta?.trim()) {
    const v = overrides.nomor_peserta.trim()
    values['nomor_peserta'] = /^\d+$/.test(v) ? `#${padNumber(Number(v))}` : v
  }
  return {
    ...base,
    photos: chosen?.rawPhotoUrl ? [chosen.rawPhotoUrl] : [],
    ...(edit.photoFit ? { photoFit: clampPhotoFit(edit.photoFit, minZoom) } : {}),
    values,
  }
}

/** Render pratinjau PNG untuk satu baris edit (jalur render yang sama dengan generate). */
export const renderDesignPreview = async (template: EventTemplate, row: AssetRow): Promise<string> => {
  const setup = await loadRenderSetup(template)
  const detail = await renderRowPng(setup, template, row)
  return detail.dataUrl
}

export interface SaveEditedDesignDeps {
  /** store.saveGeneratedDesign — mengganti desain lama (varian sama). */
  saveDesign: (design: GeneratedDesign) => void
  /** Nama/email pelaku untuk jejak audit. */
  actor: string
}

/**
 * Simpan hasil edit: render penuh lewat generateType (PNG + PSD) lalu
 * ganti desain lama. Mengembalikan { ok:false } bila baris tidak bisa
 * dibangun / template belum tersedia / render gagal (desain lama utuh).
 */
export const saveEditedDesign = async (
  state: AppState,
  design: GeneratedDesign,
  edit: DesignEdit,
  deps: SaveEditedDesignDeps,
  minZoom = 1,
): Promise<{ ok: boolean; message: string }> => {
  const isGrid = isGridType(design.templateType)
  const isBanner = isBannerType(design.templateType)
  const reg = registrationOfDesign(state, design)
  if (!reg && !isGrid && !isBanner) return { ok: false, message: 'Pendaftaran pemilik desain tidak ditemukan.' }
  const event = getEvent(state.events, design.eventId)
  const template = effectiveTemplate(event, design.templateType)
  // Frame Peserta (mesin prototipe, Fase 1) tidak butuh master PSD —
  // gerbang master hanya untuk 14 jenis lain.
  const isFrame = design.templateType === 'PARTICIPANT_FRAME'
  const isPoster = design.templateType === 'WINNER_SINGLE_FRAME'
  const isAward = isAwardType(design.templateType)
  const activeDesign0 = template ? designForTemplate(template) : undefined
  const isProto = (isFrame || isPoster || isAward || isGrid || isBanner) && (!activeDesign0 || designEngine(activeDesign0) === 'proto')
  if (!template || (!isProto && !templateHasMaster(template))) return { ok: false, message: 'Master template belum tersedia.' }
  // A1: foto di-resolve dulu (mode GAS: rawPhotoUrl kosong). Grid:
  // semua pendaftaran pemenang grup; tipe lain: pendaftaran pemilik.
  const regsToResolve = isGrid
    ? gridWinnerEntries(state, design.eventId, design.templateType).entries.map((e) => e.reg)
    : isBanner ? [] : [reg!]
  const resolvedRegs = await resolveRegistrationPhotos(regsToResolve)
  const resolvedById = new Map(resolvedRegs.map((r) => [r.id, r]))
  const resolvedState: AppState = {
    ...state,
    registrations: state.registrations.map((r) => resolvedById.get(r.id) ?? r),
  }
  const row = buildEditRow(resolvedState, design, edit, minZoom)
  if (!row) return { ok: false, message: 'Baris asli desain tidak ditemukan — foto mungkin sudah dihapus.' }
  // Bandingkan dengan desain AKTIF baris template (designForTemplate),
  // bukan dengan designId desain yang diedit — lihat FabricDesignEditor:
  // simpan ulang desain Pink tersimpan tanpa override ini merender
  // master Maroon dan diam-diam mengembalikan hasil edit ke Maroon.
  const activeDesignId = designForTemplate(template)?.id
  const templateForEdit: EventTemplate = edit.designId && edit.designId !== activeDesignId
    ? { ...template, layoutConfig: { ...template.layoutConfig, designId: edit.designId } }
    : template
  const normalizedEdit: DesignEdit = {
    ...(edit.photoId ? { photoId: edit.photoId } : {}),
    ...(edit.photoFit ? { photoFit: clampPhotoFit(edit.photoFit, minZoom) } : {}),
    ...(edit.designId ? { designId: edit.designId } : {}),
    ...(edit.textOverrides ? { textOverrides: edit.textOverrides } : {}),
    ...(edit.protoDoc ? { protoDoc: edit.protoDoc } : {}),
    ...(edit.protoPosterDoc ? { protoPosterDoc: edit.protoPosterDoc } : {}),
    ...(edit.protoAwardDoc ? { protoAwardDoc: edit.protoAwardDoc } : {}),
    ...(edit.protoGridDoc ? { protoGridDoc: edit.protoGridDoc } : {}),
    ...(edit.protoBannerDoc ? { protoBannerDoc: edit.protoBannerDoc } : {}),
  }
  // Frame Peserta: simpan lewat mesin prototipe BILA desain efektifnya
  // bawaan (Maroon/Pink). Desain hasil upload master PSD disimpan lewat
  // generateType (jalur mesin lama) — mesin prototipe tidak membaca master,
  // jadi menyimpan desain master lewat generateFrameRows akan diam-diam
  // me-render ulang sebagai frame prototipe (§B10/D5).
  const editDesign = designForTemplate(templateForEdit)
  if (isBanner && (!editDesign || designEngine(editDesign) === 'proto')) {
    const { files, failed } = await generateBannerRows(
      templateForEdit, [row], deps.saveDesign, () => {},
      {
        actor: deps.actor, edit: normalizedEdit, event: event ?? null,
        prizes: state.prizes.filter((p) => p.eventId === design.eventId),
      },
    )
    if (!files.length) return { ok: false, message: failed[0] ?? 'Render gagal — desain tidak berubah.' }
    recordAssetEvent({
      actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
      registrationId: design.registrationId, title: design.title, result: 'sukses',
      detail: `Edit disimpan (varian ${design.variant ?? '-'})${edit.designId && edit.designId !== design.designId ? `, desain ${edit.designId}` : ''}.`,
    })
    return { ok: true, message: 'Hasil edit tersimpan.' }
  }
  if (isGrid && (!editDesign || designEngine(editDesign) === 'proto')) {
    const { files, failed } = await generateGridRows(
      templateForEdit, [row], deps.saveDesign, () => {},
      { actor: deps.actor, edit: normalizedEdit, event: event ?? null },
    )
    if (!files.length) return { ok: false, message: failed[0] ?? 'Render gagal — desain tidak berubah.' }
    recordAssetEvent({
      actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
      registrationId: design.registrationId, title: design.title, result: 'sukses',
      detail: `Edit disimpan (varian ${design.variant ?? '-'})${edit.designId && edit.designId !== design.designId ? `, desain ${edit.designId}` : ''}.`,
    })
    return { ok: true, message: 'Hasil edit tersimpan.' }
  }
  if (isAward && (!editDesign || designEngine(editDesign) === 'proto')) {
    const { files, failed } = await generateAwardRows(
      templateForEdit, [row], deps.saveDesign, () => {},
      { actor: deps.actor, edit: normalizedEdit, event: event ?? null },
    )
    if (!files.length) return { ok: false, message: failed[0] ?? 'Render gagal — desain tidak berubah.' }
    recordAssetEvent({
      actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
      registrationId: design.registrationId, title: design.title, result: 'sukses',
      detail: `Edit disimpan (varian ${design.variant ?? '-'})${edit.designId && edit.designId !== design.designId ? `, desain ${edit.designId}` : ''}.`,
    })
    return { ok: true, message: 'Hasil edit tersimpan.' }
  }
  if (isPoster && (!editDesign || designEngine(editDesign) === 'proto')) {
    const { files, failed } = await generatePosterRows(
      templateForEdit, [row], deps.saveDesign, () => {},
      { actor: deps.actor, edit: normalizedEdit },
    )
    if (!files.length) return { ok: false, message: failed[0] ?? 'Render gagal — desain tidak berubah.' }
    recordAssetEvent({
      actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
      registrationId: design.registrationId, title: design.title, result: 'sukses',
      detail: `Edit disimpan (varian ${design.variant ?? '-'})${edit.designId && edit.designId !== design.designId ? `, desain ${edit.designId}` : ''}.`,
    })
    return { ok: true, message: 'Hasil edit tersimpan.' }
  }
  if (isFrame && (!editDesign || designEngine(editDesign) === 'proto')) {
    const { files, failed } = await generateFrameRows(
      templateForEdit, [row], deps.saveDesign, () => {},
      {
        actor: deps.actor, edit: normalizedEdit, eventLabel: event ? `Event Ke-${event.id}` : undefined,
        // Panel info: hadiah + IG event asli (tema/biaya dari baris).
        prizes: state.prizes.filter((p) => p.eventId === design.eventId),
        event: event ?? null,
      },
    )
    if (!files.length) return { ok: false, message: failed[0] ?? 'Render gagal — desain tidak berubah.' }
    recordAssetEvent({
      actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
      registrationId: design.registrationId, title: design.title, result: 'sukses',
      detail: `Edit disimpan (varian ${design.variant ?? '-'})${edit.designId && edit.designId !== design.designId ? `, desain ${edit.designId}` : ''}.`,
    })
    return { ok: true, message: 'Hasil edit tersimpan.' }
  }
  const { files, failed } = await generateType(
    templateForEdit, [row], deps.saveDesign, () => {}, { actor: deps.actor, edit: normalizedEdit },
  )
  if (!files.length) return { ok: false, message: failed[0] ?? 'Render gagal — desain tidak berubah.' }
  recordAssetEvent({
    actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
    registrationId: design.registrationId, title: design.title, result: 'sukses',
    detail: `Edit disimpan (varian ${design.variant ?? '-'})${edit.designId && edit.designId !== design.designId ? `, desain ${edit.designId}` : ''}.`,
  })
  return { ok: true, message: 'Hasil edit tersimpan.' }
}
