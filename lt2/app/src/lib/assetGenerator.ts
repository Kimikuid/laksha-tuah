import type { AppState, ContestEvent, DesignEdit, EventTemplate, GeneratedDesign, PhotoFit, Prize, Registration, TemplateType, TextKey, Winner } from '../types'
import { resolveArtwork, saveArtwork, saveGeneratedDesignMeta } from './assetStore'
import { recordAssetEvent } from './assetAudit'
import { downloadZip, withDpi } from './canvasEngine'
import { generatePsd, loadMasterPsd, photoBoxOf, readPsdLayers, renderPsdPngFromParsedDetailed, type PsdRenderDetail } from './psdEngine'
import { generateFrameRows } from './protoEngine/generateFrame'
import { generatePosterRows } from './protoEngine/generatePoster'
import { generateAwardRows } from './protoEngine/generateAward'
import { isAwardType } from './protoEngine/awardDesign'
import { generateGridRows } from './protoEngine/generateGrid'
import { isGridType } from './protoEngine/gridDesign'
import { generateBannerRows } from './protoEngine/generateBanner'
import { isBannerType } from './protoEngine/bannerDesign'
import type { AwardArtworkLoader, BannerArtworkLoader, GridArtworkLoader, PosterArtworkLoader } from './protoEngine/render'
import { BUNDLED_MASTER_FILES, bundledAssetKeyForFile, defaultMappingForLayers, designEngine, designForTemplate, designLabelFor, isBundledAssetKey, loadBundledMasterBytes } from '../assets/masterPsd'
import { defaultLayout, dims } from '../data/seed'
import { bytesToDataUrl, formatBiayaRibu, getEvent, isApprovedStatus, padNumber, uid } from './utils'

/**
 * true bila template bisa dipakai generate: punya master kustom yang
 * di-upload, ATAU jenisnya punya master bawaan di situs (Route A).
 * Dipakai gerbang UI (AsetSemua/AsetPemenang) supaya tombol Generate tidak
 * terkunci hanya karena record template belum punya photopea.
 */
export const templateHasMaster = (template: EventTemplate | undefined): boolean =>
  !!template && (!!template.photopea?.assetKey || !!BUNDLED_MASTER_FILES[template.templateType])

/**
 * Template efektif untuk satu jenis: baris tersimpan bila ada; bila event
 * belum punya baris untuk jenis itu TAPI jenisnya punya master bawaan di
 * situs (Route A), kembalikan baris sintetis dari master bawaan — supaya
 * event lama (dibuat sebelum jenis itu didaftarkan) tetap bisa
 * generate/download tanpa Owner harus memasang + menyimpan dulu di
 * Template Designer. Baris sintetis memakai DESAIN DEFAULT kategorinya
 * (mis. Maroon untuk Frame Peserta) — desain aktif hanya ada di baris
 * tersimpan yang dipilih Owner di Designer.
 *
 * Baris sintetis hanya di memori (tidak ditulis ke server): generateType
 * dan renderTemplateDetailed hanya butuh templateType + ukuran kanvas +
 * layoutConfig-nya, dan pemetaan token diambil dari layer master yang
 * terbaca (defaultMappingForLayers). Baris tersimpan tetap menang bila ada
 * (mapping/edit Owner di Designer berlaku).
 */
export const effectiveTemplate = (event: ContestEvent | undefined, type: TemplateType): EventTemplate | undefined => {
  const stored = event?.templates.find((t) => t.templateType === type)
  if (stored) return stored
  if (!event || !BUNDLED_MASTER_FILES[type]) return undefined
  const [canvasWidth, canvasHeight] = dims[type]
  return {
    id: `bundled-${type}`,
    eventId: event.id,
    templateType: type,
    canvasWidth,
    canvasHeight,
    layoutConfig: defaultLayout(type),
    updatedAt: new Date().toISOString(),
  }
}

export interface AssetRow {
  key: string
  registrationId?: string
  variant?: string
  title: string
  /** Nilai teks per token (termasuk 'usia'/'domisili' untuk layer PSD — A9). */
  values: Record<string, string>
  photos: string[]
  /** Penyesuaian live-edit foto (geser + zoom) — dipakai semua slot foto baris ini. */
  photoFit?: PhotoFit
}

/** Baris yang dilewati saat membangun daftar (A7): judul + alasan jelas. */
export interface SkippedRow {
  title: string
  reason: string
}

export interface BuildRowsResult {
  rows: AssetRow[]
  skipped: SkippedRow[]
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

export const valuesOf = (reg: Registration, state: AppState, title: string): Record<string, string> => {
  // Biaya daftar = harga paket yang dibeli (format master: "20rbu");
  // bila paket tidak ditemukan, pakai jumlah yang dibayar peserta.
  const pkg = getEvent(state.events, reg.eventId)?.packages.find((p) => p.id === reg.packageId)
  const fee = pkg?.price ?? reg.finalAmount ?? reg.originalAmount ?? 0
  return {
    nama_anak: reg.childFullName,
    nomor_peserta: `#${padNumber(reg.participantNumber ?? 0)}`,
    kategori: reg.category,
    predikat_juara: title,
    tema_event: getEvent(state.events, reg.eventId)?.theme ?? '',
    // A9: layer PSD 'usia'/'domisili' membawa data contoh anak asli bila
    // tidak terpetakan — isi dari data pendaftar agar tidak bocor.
    // Format mengikuti teks contoh master ("Usia : 5,5 th",
    // "Domisili : Jember, Jawa Timur", "20rbu").
    usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
    domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
    biaya_daftar: formatBiayaRibu(fee),
  }
}

const perPhoto = (reg: Registration, state: AppState, title: string, prefix: string): AssetRow[] =>
  reg.photos.map((photo, index) => ({
    key: `${prefix}-${index + 1}`,
    registrationId: reg.id,
    variant: `${prefix}-foto-${index + 1}`,
    title: `${title} · Foto ${index + 1}`,
    values: valuesOf(reg, state, title),
    photos: [photo.rawPhotoUrl],
  }))

/**
 * A5 — SATU sumber kebenaran untuk aset pemenang: SATU poster/sertifikat/
 * stiker per pemenang (bukan per foto), memakai foto terpilih. Frame
 * peserta (PARTICIPANT_FRAME) tetap per foto — itu produknya.
 * Satu sertifikat per peserta (bukan per foto) — peserta 10 foto tidak
 * lagi mendapat 10 sertifikat nyaris identik.
 */
const perWinner = (
  winner: Winner, reg: Registration, state: AppState, prefix: string,
): AssetRow => ({
  key: `${prefix}`,
  registrationId: reg.id,
  variant: `${prefix}`,
  title: `${winner.awardTitle} — ${reg.childFullName}`,
  values: valuesOf(reg, state, winner.awardTitle),
  photos: [],
})

export interface GridWinnerEntry {
  winner: Winner
  reg: Registration
  photoId: string
}

/**
 * Entri pemenang Grid 20 dalam urutan sel (maks 20, grup sesuai tipe):
 * foto terpilih pemenang (A7: foto terpilih hilang = entri dilewati,
 * bukan jatuh ke foto lain), pendaftaran/foto hilang dilewati.
 * Dipakai buildRowsDetailed + editor grid + designEdit supaya urutan
 * sel selalu sama persis dengan baris generate.
 */
export const gridWinnerEntries = (
  state: AppState, eventId: number, type: TemplateType,
): { entries: GridWinnerEntry[]; skipped: SkippedRow[] } => {
  const group = type === 'GRID_20_GOLDEN_TICKET' ? 'GOLDEN_TICKET' : 'VOUCHER_EXTRA'
  const entries: GridWinnerEntry[] = []
  const skipped: SkippedRow[] = []
  for (const winner of state.winners.filter((w) => w.eventId === eventId && w.awardGroup === group).slice(0, 20)) {
    const reg = state.registrations.find((r) => r.id === winner.registrationId)
    if (!reg) { skipped.push({ title: winner.awardTitle, reason: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }); continue }
    if (winner.selectedPhotoId) {
      const chosen = reg.photos.find((p) => p.id === winner.selectedPhotoId)
      if (!chosen) { skipped.push({ title: winner.awardTitle, reason: `'${winner.awardTitle} — ${reg.childFullName}': foto terpilih tidak ditemukan (sudah dihapus?).` }); continue }
      entries.push({ winner, reg, photoId: chosen.id })
    } else if (reg.photos[0]) {
      entries.push({ winner, reg, photoId: reg.photos[0].id })
    } else {
      skipped.push({ title: winner.awardTitle, reason: `'${winner.awardTitle} — ${reg.childFullName}': pemenang tidak punya foto.` })
    }
  }
  return { entries, skipped }
}

export const buildRowsDetailed = (state: AppState, eventId: number, type: TemplateType): BuildRowsResult => {
  const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const regOf = (id: string) => state.registrations.find((r) => r.id === id)
  const skipped: SkippedRow[] = []
  /**
   * A7 — foto pemenang: `selectedPhotoId` yang menunjuk foto yang sudah
   * tidak ada TIDAK boleh jatuh diam-diam ke foto lain; baris dilewati
   * dengan alasan. Bila belum ada foto terpilih, foto pertama dipakai
   * (perilaku lama yang sah) — dicatat sebagai pilihan default, bukan
   * sebagai foto kemenangan yang salah.
   *
   * Keberadaan foto ditentukan oleh RECORD fotonya, bukan isi
   * `rawPhotoUrl`: hidrasi GAS memetakan foto dengan rawPhotoUrl ''
   * (konten diambil lewat getPhoto saat generate, lihat gasMap
   * mapGasPhotoToLocal). Menganggap URL kosong = tidak ada foto membuat
   * kartu Aset Semua menghitung poster pemenang sah sebagai 0 aset +
   * tombol Generate nonaktif, dan Generate Semua melewatinya
   * (regresi live 2026-12-11, Event Ke-3 Uji Polos). Pemanggil generate
   * tetap wajib me-resolve foto dulu; baris yang URL-nya masih kosong
   * saat render digagalkan eksplisit di generateType/generate*Rows,
   * bukan dirender tanpa foto.
   */
  const winnerPhoto = (winner: Winner): { url: string } | { skip: string } => {
    const reg = regOf(winner.registrationId)
    if (!reg) return { skip: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }
    if (winner.selectedPhotoId) {
      const chosen = reg.photos.find((p) => p.id === winner.selectedPhotoId)
      if (!chosen) return { skip: `'${winner.awardTitle} — ${reg.childFullName}': foto terpilih tidak ditemukan (sudah dihapus?).` }
      return { url: chosen.rawPhotoUrl }
    }
    const first = reg.photos[0]
    if (!first) return { skip: `'${winner.awardTitle} — ${reg.childFullName}': pemenang tidak punya foto.` }
    return { url: first.rawPhotoUrl }
  }

  if (type === 'PARTICIPANT_FRAME') {
    return { rows: approved.flatMap((reg) => perPhoto(reg, state, reg.childFullName, reg.id)), skipped }
  }
  if (type === 'E_CERTIFICATE') {
    // Satu sertifikat per peserta (A5) — foto pertama bila ada (opsional).
    return {
      rows: approved.map((reg) => ({
        key: `cert-${reg.id}`,
        registrationId: reg.id,
        variant: `cert-${reg.id}`,
        title: `Sertifikat Partisipasi — ${reg.childFullName}`,
        values: valuesOf(reg, state, 'Sertifikat Partisipasi'),
        photos: reg.photos[0] ? [reg.photos[0].rawPhotoUrl] : [],
      })),
      skipped,
    }
  }
  if (type === 'WINNER_SINGLE_FRAME') {
    const rows: AssetRow[] = []
    for (const winner of winners) {
      const reg = regOf(winner.registrationId)
      if (!reg) { skipped.push({ title: winner.awardTitle, reason: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }); continue }
      const photo = winnerPhoto(winner)
      if ('skip' in photo) { skipped.push({ title: `${winner.awardTitle} — ${reg.childFullName}`, reason: photo.skip }); continue }
      const row = perWinner(winner, reg, state, `${winner.id}-poster`)
      rows.push({ ...row, photos: [photo.url] })
    }
    return { rows, skipped }
  }
  if (type === 'GRID_20_GOLDEN_TICKET' || type === 'GRID_20_VOUCHER') {
    const { entries, skipped: gridSkipped } = gridWinnerEntries(state, eventId, type)
    skipped.push(...gridSkipped)
    // Keberadaan foto dari record (rawPhotoUrl bisa '' hasil hidrasi GAS).
    const photos = entries.map((e) => e.reg.photos.find((p) => p.id === e.photoId)?.rawPhotoUrl ?? '')
    if (!photos.length) return { rows: [], skipped }
    return {
      rows: [{
        // variant per event: dedupe store kuncinya templateType+
        // registrationId+variant TANPA eventId — tanpa variant, grid
        // dua event saling menimpa.
        key: `event-${eventId}`, variant: `grid-${eventId}`, title: type === 'GRID_20_GOLDEN_TICKET' ? '20 Golden Ticket' : '20 Juara Tambahan',
        values: {
          nama_anak: '', nomor_peserta: '', kategori: 'ALL',
          predikat_juara: type === 'GRID_20_GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN',
          tema_event: getEvent(state.events, eventId)?.theme ?? '',
          usia: '', domisili: '', biaya_daftar: '',
        },
        photos,
      }],
      skipped,
    }
  }
  if (type.startsWith('TROPHY_STICKER')) {
    const suffix = type.replace('TROPHY_STICKER_', '')
    const event = getEvent(state.events, eventId)
    const rows: AssetRow[] = []
    for (const winner of winners.filter((w) => w.trophyType === suffix)) {
      const reg = regOf(winner.registrationId)
      if (!reg) { skipped.push({ title: winner.awardTitle, reason: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }); continue }
      const photo = winnerPhoto(winner)
      if ('skip' in photo) { skipped.push({ title: `${winner.awardTitle} — ${reg.childFullName}`, reason: photo.skip }); continue }
      const row = perWinner(winner, reg, state, `${winner.id}-stiker`)
      rows.push({ ...row, photos: [photo.url] })
    }
    for (const reg of approved) {
      const pkg = event?.packages.find((p) => p.id === reg.packageId)
      if (pkg?.trophyType !== suffix) continue
      // Satu stiker per peserta Anti Zonk (A5), foto pertama bila ada.
      rows.push({
        key: `anti-${reg.id}`,
        registrationId: reg.id,
        variant: `anti-${reg.id}`,
        title: `PESERTA ANTI ZONK — ${reg.childFullName}`,
        values: valuesOf(reg, state, 'PESERTA ANTI ZONK'),
        photos: reg.photos[0] ? [reg.photos[0].rawPhotoUrl] : [],
      })
    }
    return { rows, skipped }
  }
  if (isBannerType(type)) {
    // Banner/slide (Fase 3 Tahap C): satu desain per event, tanpa foto
    // peserta. Sebelumnya tipe ini tidak punya baris sama sekali
    // (kartu Aset Semua selalu 0 aset) — kini bisa digenerate manual
    // seperti grid. variant per event: dedupe store kuncinya
    // templateType+registrationId+variant TANPA eventId.
    const event = getEvent(state.events, eventId)
    return {
      rows: [{
        key: `event-${eventId}`, variant: `banner-${eventId}`, title: TEMPLATE_LABELS[type],
        values: {
          nama_anak: '', nomor_peserta: '', kategori: 'ALL',
          predikat_juara: TEMPLATE_LABELS[type],
          tema_event: event?.theme ?? '',
          usia: '', domisili: '', biaya_daftar: '',
        },
        photos: [],
      }],
      skipped,
    }
  }
  return { rows: [], skipped }
}

/** Kompatibilitas: pemanggil lama hanya memakai `rows`. */
export const buildRows = (state: AppState, eventId: number, type: TemplateType): AssetRow[] =>
  buildRowsDetailed(state, eventId, type).rows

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
 *  Dipakai generateType di bawah dan preview/uji Template Designer.
 *  Route A: bila kunci tidak ada di IndexedDB browser ini (mis. master
 *  kustom milik Owner di perangkat lain, atau kunci bawaan `bundled:`) dan
 *  `fallbackFileName` diisi, byte diambil dari berkas master di situs
 *  (`public/templates/`), bukan gagal. */
const masterBytesCache = new Map<string, ArrayBuffer>()
export const loadMasterBytes = async (masterKey: string, fallbackFileName?: string): Promise<ArrayBuffer> => {
  const cached = masterBytesCache.get(masterKey)
  if (cached) return cached
  const masterUrl = await resolveArtwork(masterKey)
  if (masterUrl) {
    const bytes = await (await fetch(masterUrl)).arrayBuffer()
    masterBytesCache.set(masterKey, bytes)
    return bytes
  }
  if (fallbackFileName) {
    const bytes = await loadBundledMasterBytes(fallbackFileName)
    masterBytesCache.set(masterKey, bytes)
    return bytes
  }
  throw new Error('Master PSD tidak ditemukan.')
}

export interface GenerateTypeResult {
  files: { name: string; dataUrl: string }[]
  /** "Judul baris — alasan" (string, agar pemanggil lama yang memakai
   *  `failed.join(', ')` tetap jalan) — A7: tiap baris gagal membawa alasan. */
  failed: string[]
  psdPending: boolean
  /** Peringatan non-gagal per baris (layer dikosongkan, font disubstitusi, latar tidak solid). */
  warnings: string[]
}

export interface GenerateTypeOptions {
  /** Nama/email pelaku untuk jejak audit (A11); default 'staf'. */
  actor?: string
  /** Penyesuaian live-edit (v1) — dicatat di desain + meta hasil generate. */
  edit?: DesignEdit
  /** Hadiah asli event — dipakai panel info Frame Peserta (mesin prototipe). */
  prizes?: Prize[]
  /** Event — dipakai panel info Frame Peserta (igHandle) + label event. */
  event?: ContestEvent | null
  /** Loader artwork poster (default dari situs) — seam test Fase 2. */
  loadArtwork?: PosterArtworkLoader
  /** Loader artwork sertifikat/stiker (default dari situs) — seam test Fase 3. */
  loadAwardArtwork?: AwardArtworkLoader
  /** Loader artwork Grid 20 (default dari situs) — seam test Fase 3. */
  loadGridArtwork?: GridArtworkLoader
  /** Loader artwork banner/slide (default dari situs) — seam test Fase 3. */
  loadBannerArtwork?: BannerArtworkLoader
}

const buildPsdValues = (row: AssetRow, mapping: Record<string, string>): { values: Record<string, string>; missingTokens: string[] } => {
  const values: Record<string, string> = {}
  const missingTokens: string[] = []
  for (const [token, layer] of Object.entries(mapping)) {
    if (/^foto(_\d+)?$/i.test(token) || !layer) continue
    const value = row.values[token as TextKey] ?? row.values[token]
    if (value === undefined) missingTokens.push(token)
    else values[layer] = value
  }
  return { values, missingTokens }
}

const buildPsdPhotos = (row: AssetRow, slots: { key: string; layer: string | undefined }[]) =>
  slots.flatMap((slot, index) => {
    const url = row.photos[index]
    if (!url || !slot.layer) return []
    return [{ layerName: slot.layer, dataUrl: url, ...(row.photoFit ? { fit: row.photoFit } : {}) }]
  })

/**
 * Konteks render satu template (master + pemetaan + slot foto) — dipakai
 * generateType (fase PNG + PSD) DAN pratinjau live-edit, supaya keduanya
 * memakai jalur render yang sama persis.
 */
export interface RenderSetup {
  masterBytes: ArrayBuffer
  master: ReturnType<typeof loadMasterPsd>
  mapping: Record<string, string>
  slots: { key: string; layer: string | undefined }[]
  /** Id + label varian aktif (sudah termasuk override rename). */
  designId?: string
  designLabel?: string
  /** Kotak foto efektif slot pertama (untuk pemetaan drag di editor). */
  photoBox?: { x: number; y: number; width: number; height: number }
}

export const loadRenderSetup = async (template: EventTemplate): Promise<RenderSetup> => {
  // Route A — master bawaan: template tanpa photopea (mis. record hasil
  // hidrasi GAS, yang tidak menyimpan photopea) tetap bisa generate dari
  // PSD bawaan situs; template dengan master kustom tetap memakainya dulu,
  // dan bila byte kustom tidak ada di browser ini, jatuh ke berkas bawaan
  // dengan nama file yang sama bila ada (loadMasterBytes di atas).
  // Master yang dipakai = VARIAN AKTIF baris template (layoutConfig.designId,
  // mis. 'pink' → master-frame-peserta-pink.psd), bukan selalu default.
  // Master kustom (assetKey bukan 'bundled:') tetap menang atas varian.
  const design = designForTemplate(template)
  const bundledFile = design?.file ?? BUNDLED_MASTER_FILES[template.templateType]
  // §B10: photopea lokal hanya boleh menang bila memang master desain
  // AKTIF (nama file-nya sama) — ATAU bila desain aktif bukan desain
  // kustom (perilaku lama: master lokal hasil upload manual menang atas
  // varian bawaan). Tanpa guard ini, photopea basi (master desain kustom
  // yang sudah dihapus/disembunyikan) diam-diam merender artwork yang
  // salah untuk desain aktif lain.
  const photopeaMatchesDesign = !template.photopea?.fileName || template.photopea.fileName === design?.file
  const photopeaUsable = photopeaMatchesDesign || !design?.custom
  const customKey = photopeaUsable && template.photopea?.assetKey && !isBundledAssetKey(template.photopea.assetKey)
    ? template.photopea.assetKey
    : undefined
  const masterKey = customKey ?? (bundledFile ? bundledAssetKeyForFile(bundledFile) : undefined)
  // Nama tampilan varian aktif (dengan override rename) — dicatat di tiap
  // GeneratedDesign supaya hasil generate menampilkan desainnya.
  const activeDesignId = design?.id
  const activeDesignLabel = design ? designLabelFor(design, template.layoutConfig) : undefined
  if (!masterKey) throw new Error('Master PSD belum tersedia.')
  // Fallback berkas: BILA master kustom (customKey), pakai nama berkas
  // kustomnya (bila ada berkas bawaan bernama sama). BILA master bawaan
  // yang diminta, fallback HARUS berkas varian itu sendiri (bundledFile) —
  // memakai photopea.fileName (berkas master TERPASANG, mis. Maroon) akan
  // memuat byte Maroon lalu menyimpannya di cache dengan kunci Pink,
  // sehingga pratinjau/generate varian Pink merender Maroon di sesi ini.
  const masterBytes = await loadMasterBytes(masterKey, customKey ? (template.photopea?.fileName ?? bundledFile) : bundledFile)
  // Master di-parse SEKALI (composite + layer teks); semua baris memakai hasil parse ini.
  const master = loadMasterPsd(masterBytes)
  // Pemetaan: pakai yang tersimpan bila ada; bila tidak ada (template tanpa
  // photopea), petakan default dari layer master yang terbaca. Pemetaan
  // default selalu digabung di bawah yang tersimpan, supaya pemetaan lama
  // (dibuat sebelum token usia/domisili/biaya_daftar ada) tidak membuat
  // layer data pribadi itu dikosongkan — yang tersimpan tetap menang bila
  // memetakan token yang sama ke layer lain (master kustom).
  // §B10: mapping desain kustom aktif (layoutConfig.customDesigns) duduk
  // di antara default dan photopea — photopea tetap paling menang karena
  // itu mapping hasil instalasi manual Owner di Designer. Pemetaan
  // photopea BASI (master desain lain) diabaikan bila desain aktif
  // adalah desain kustom yang file-nya berbeda.
  const defaultMapping = defaultMappingForLayers(readPsdLayers(masterBytes).layers.map((l) => l.name))
  const mapping = { ...defaultMapping, ...(design?.mapping ?? {}), ...(photopeaUsable ? (template.photopea?.layers ?? {}) : {}) }
  const slots = photoSlots({ ...template, photopea: { assetKey: masterKey, layers: mapping } })
  const firstLayer = slots.find((s) => s.layer)?.layer
  return {
    masterBytes, master, mapping, slots,
    designId: activeDesignId, designLabel: activeDesignLabel,
    photoBox: firstLayer ? photoBoxOf(master, firstLayer) : undefined,
  }
}

/** Render PNG satu baris dari konteks render (dipakai generateType + pratinjau live-edit). */
export const renderRowPng = async (
  setup: RenderSetup,
  template: EventTemplate,
  row: AssetRow,
): Promise<PsdRenderDetail> => {
  const { values, missingTokens } = buildPsdValues(row, setup.mapping)
  if (missingTokens.length) {
    // A9: token yang dipetakan tapi tak punya nilai → gagalkan baris
    // dengan pesan, JANGAN render dengan teks contoh master.
    throw new Error(`Token belum terpetakan nilainya: ${missingTokens.join(', ')} — perbaiki mapping template sebelum generate.`)
  }
  const photos = buildPsdPhotos(row, setup.slots)
  return renderPsdPngFromParsedDetailed(setup.master, values, photos, { fontOverrides: template.layoutConfig?.layerFonts })
}

export const generateType = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateTypeOptions = {},
): Promise<GenerateTypeResult> => {
  // Fase 1 (2026-12-10): Frame Peserta memakai mesin prototipe
  // (generateFrameRows) — tanpa master PSD, tanpa loadRenderSetup.
  // 14 jenis lain tetap jalur lama di bawah.
  // §B10 (sinkron, 2026-12-10): mesin prototipe HANYA untuk desain bawaan
  // Maroon/Pink. Desain hasil upload master PSD dirutekan ke jalur mesin
  // lama di bawah — mesin baru dibangun dari kode dan tidak membaca master
  // PSD, jadi generate dari master upload hanya bisa lewat generatePsd +
  // master itu + mapping-nya. loadRenderSetup menurunkan master dari
  // desain aktif (designForTemplate), bukan dari photopea saja.
  if (template.templateType === 'PARTICIPANT_FRAME') {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateFrameRows(template, rows, onSave, onProgress, {
        ...opts,
        eventLabel: `Event Ke-${template.eventId}`,
      })
    }
  }
  // Fase 2 (2026-12-11): Poster Pemenang desain bawaan memakai mesin
  // prototipe (generatePosterRows, artwork ekstraksi + arc di kode).
  // Desain hasil upload tetap jalur lama di bawah (master + mapping).
  if (template.templateType === 'WINNER_SINGLE_FRAME') {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generatePosterRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Fase 3 Tahap A (2026-12-11): E-Sertifikat + Stiker Piala desain
  // bawaan memakai mesin prototipe (generateAwardRows). Desain hasil
  // upload tetap jalur lama di bawah (master + mapping).
  if (isAwardType(template.templateType)) {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateAwardRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Fase 3 Tahap B (2026-12-11): Grid 20 desain bawaan memakai mesin
  // prototipe (generateGridRows). Desain hasil upload tetap jalur lama
  // di bawah (master + mapping foto_2..foto_20).
  if (isGridType(template.templateType)) {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateGridRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Fase 3 Tahap C (2026-12-11): banner/slide desain bawaan memakai
  // mesin prototipe (generateBannerRows) — 15/15 tipe bawaan kini di
  // mesin baru. Desain hasil upload tetap jalur lama di bawah.
  if (isBannerType(template.templateType)) {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateBannerRows(template, rows, onSave, onProgress, opts)
    }
  }
  const actor = opts.actor ?? 'staf'
  const setup = await loadRenderSetup(template)
  const { masterBytes, mapping, slots } = setup
  const activeDesignId = setup.designId
  const activeDesignLabel = setup.designLabel
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []

  // Fase 1 (ditunggu): render PNG lokal per baris → langsung jadi ZIP.
  // A7: per baris try/catch — satu baris gagal TIDAK menggagalkan batch;
  // tiap kegagalan dicatat dengan alasan (bukan hanya judul).
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      // Foto wajib untuk frame/poster/stiker; sertifikat boleh tanpa foto
      // (foto hanya hiasan bila template punya slot foto).
      const photoRequired = template.templateType !== 'E_CERTIFICATE'
      if (photoRequired && !row.photos.some(Boolean) && slots.length > 0) {
        throw new Error('Tidak ada foto untuk baris ini — lewati, jangan render poster kosong.')
      }
      const detail = await renderRowPng(setup, template, row)
      let pngDataUrl = detail.dataUrl
      if (template.templateType.startsWith('TROPHY_STICKER')) pngDataUrl = withDpi(pngDataUrl, 300)
      for (const layer of detail.blankedLayers) {
        warnings.push(`${row.title}: layer '${layer}' tidak terpetakan — dikosongkan (bukan data contoh).`)
      }
      for (const layer of detail.unsolidLayers) {
        warnings.push(`${row.title}: latar layer '${layer}' tidak solid — mungkin tersisa bayangan kotak tipis.`)
      }
      for (const warning of detail.fontWarnings) warnings.push(`${row.title}: ${warning}`)
      const pngBytes = Uint8Array.from(atob(pngDataUrl.split(',')[1]), (ch) => ch.charCodeAt(0))
      files.push({ name: `${String(i + 1).padStart(3, '0')}-${row.title.replace(/[^a-z0-9]+/gi, '-')}.png`, dataUrl: pngDataUrl })
      const pngKey = await saveArtwork(new Blob([pngBytes], { type: 'image/png' }), pngDataUrl)
      const design: GeneratedDesign = {
        id: uid('gen'), eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title,
        designId: activeDesignId, designLabel: activeDesignLabel,
        pngKey,
        // A11: pelaku + status PSD (menyusul) tercatat di desain.
        generatedBy: actor,
        psdStatus: 'pending',
        ...(opts.edit ? { edit: opts.edit } : {}),
        createdAt: new Date().toISOString(),
      }
      designByRow[i] = design
      // A2/A3: metadata hasil generate disimpan tahan hidrasi (bukan blob).
      saveGeneratedDesignMeta({
        key: pngKey, kind: 'png', eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title, createdAt: design.createdAt,
        designId: activeDesignId, designLabel: activeDesignLabel,
        ...(opts.edit ? { edit: opts.edit } : {}),
      })
      onSave(design)
      recordAssetEvent({
        actor, action: 'GENERATE_PNG', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'sukses',
      })
    } catch (err) {
      // A8: baris gagal TIDAK masuk ZIP dan TIDAK masuk `files`.
      designByRow[i] = undefined
      const reason = err instanceof Error ? err.message : 'Gagal generate.'
      failed.push(`${row.title} — ${reason}`)
      recordAssetEvent({
        actor, action: 'GENERATE_GAGAL', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'gagal', detail: reason,
      })
    }
  }

  // Fase 2 (latar belakang, tidak menghambat ZIP): PSD editable per baris yang
  // berhasil; begitu jadi, desain yang sama disimpan ulang dengan psdKey.
  // A11: tidak lagi fire-and-forget tanpa jejak — tiap hasil PSD dicatat,
  // dan statusnya ditulis kembali ke desain (pending → ready/failed).
  // §B10: PSD jalur frame kustom disintesis Txt2-nya supaya teksnya bisa
  // diedit di Procraft/Photopea seperti PSD mesin prototipe; jalur lama
  // lain tidak berubah (tetap invalidateTextLayers:true).
  const synthesizeTxt2 = template.templateType === 'PARTICIPANT_FRAME' && !!designForTemplate(template)?.custom
  const psdPending = designByRow.some((d) => !!d)
  if (psdPending) {
    void (async () => {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const design = designByRow[i]
        if (!design) continue
        try {
          const { values } = buildPsdValues(row, mapping)
          const photos = buildPsdPhotos(row, slots)
          const psdBytes = await generatePsd(masterBytes, values, photos, { fontOverrides: template.layoutConfig?.layerFonts, synthesizeTxt2 })
          const psdDataUrl = bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop')
          const psdKey = await saveArtwork(new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' }), psdDataUrl)
          saveGeneratedDesignMeta({
            key: psdKey, kind: 'psd', eventId: template.eventId, registrationId: row.registrationId,
            templateType: template.templateType, variant: row.variant, title: row.title, createdAt: design.createdAt,
            designId: activeDesignId, designLabel: activeDesignLabel,
            ...(opts.edit ? { edit: opts.edit } : {}),
          })
          onSave({ ...design, psdKey, psdStatus: 'ready' })
          recordAssetEvent({
            actor, action: 'GENERATE_PSD', templateType: template.templateType,
            registrationId: row.registrationId, title: row.title, result: 'sukses',
          })
        } catch (err) {
          // PSD menyusul gagal untuk baris ini — PNG-nya sudah ada, jangan
          // gagalkan ZIP; tetapi statusnya dicatat, bukan ditelan diam-diam.
          onSave({ ...design, psdStatus: 'failed' })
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

export const downloadTypeZip = async (type: TemplateType, files: { name: string; dataUrl: string }[]) => {
  if (!files.length) return { parts: 0, files: 0, totalBytes: 0 }
  const slug = type.toLowerCase()
  const result = await downloadZip(files, `laksha-${slug}.zip`)
  recordAssetEvent({ actor: 'staf', action: 'UNDUH_ZIP', templateType: type, result: 'sukses', detail: `${files.length} file, ${result.parts} ZIP.` })
  return result
}

export const downloadAllZip = async (groups: { type: TemplateType; files: { name: string; dataUrl: string }[] }[]) => {
  const files = groups.flatMap((group) => group.files.map((file) => ({ ...file, name: `${group.type}/${file.name}` })))
  if (!files.length) return { parts: 0, files: 0, totalBytes: 0 }
  const result = await downloadZip(files, 'laksha-semua-aset.zip')
  recordAssetEvent({ actor: 'staf', action: 'UNDUH_ZIP', result: 'sukses', detail: `${files.length} file, ${result.parts} ZIP.` })
  return result
}
