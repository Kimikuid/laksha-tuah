import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { ArrowUpFromLine, ChevronDown, Eye, FileUp, Loader2, Save, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select, useFokusSorot } from '../../components/ui'
import { useToast } from '../../components/ui'
import { saveArtwork } from '../../lib/assetStore'
import { fetchPhotoDataUrl, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { loadMasterBytes, loadRenderSetup } from '../../lib/assetGenerator'
import { bytesToDataUrl, downloadDataUrl, eventIg, formatBiayaRibu, enabledCategoriesOf, isApprovedStatus, padNumber, rupiah, totalPrizeCash, uid } from '../../lib/utils'
import { renderGrid20, renderTemplate } from '../../lib/canvasEngine'
import { generateDesign, readPsdLayers, renderPsdPng, renderPsdPngFromParsedDetailed, type PsdLayer } from '../../lib/psdEngine'
import { MASTER_PSD_DEFAULT_LAYERS, MASTER_PSD_FILE_NAME, bundledAssetKeyForFile, bundledDesignByFile, bundledMasterFile, bundledMasterFileForTemplate, customDesignIdFromName, defaultDesignForType, designById, designEngine, designForTemplate, designLabelFor, designsForType, isBundledAssetKey, loadBundledMasterBytes, visibleDesignsForType } from '../../assets/masterPsd'
import { gasDeleteMaster, gasUploadMaster } from '../../lib/gas'
import { loadFontRegistry } from '../../lib/fonts'
import { renderFramePng, createProtoFrame, exportProtoPng, renderPosterPng, createProtoPoster, exportPosterPng, renderAwardPng, createProtoAward, exportAwardPng, renderGridPng, createProtoGrid, exportGridPng, renderBannerPng, createProtoBanner, exportBannerPng, previewExportScale } from '../../lib/protoEngine/render'
import { AWARD_DEFS, awardTextUnits, isAwardType } from '../../lib/protoEngine/awardDesign'
import { formatTanggalSertifikat } from '../../lib/protoEngine/generateAward'
import { buildProtoPsd, buildPosterPsd, buildAwardPsd, buildGridPsd, buildBannerPsd } from '../../lib/protoEngine/psdWriter'
import { bannerTextUnits, isBannerType, type BannerInput } from '../../lib/protoEngine/bannerDesign'
import { GRID_DEFS, gridTextUnits, isGridType } from '../../lib/protoEngine/gridDesign'
import { makeFrameInfo } from '../../lib/protoEngine/frameInfo'
import { defaultLayout } from '../../data/seed'
import type { CustomDesign, EventPackage, EventTemplate, Registration, RegistrationPhoto, TextKey } from '../../types'

/** Batas upload master PSD (§B10) — sama dengan batas backend (MAX_MASTER_BYTES). */
const MAX_MASTER_BYTES = 20 * 1024 * 1024

/** ArrayBuffer → base64 (chunked btoa, pola sama seperti Font.tsx). */
const bytesToBase64 = (bytes: Uint8Array): string => {
  let s = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(s)
}

const TYPES: { id: EventTemplate['templateType']; label: string }[] = [
  { id: 'PARTICIPANT_FRAME', label: 'Frame Peserta' },
  { id: 'WINNER_SINGLE_FRAME', label: 'Frame Pemenang' },
  { id: 'GRID_20_GOLDEN_TICKET', label: 'Grid 20 Golden Ticket' },
  { id: 'GRID_20_VOUCHER', label: 'Grid 20 Voucher' },
  { id: 'E_CERTIFICATE', label: 'E-Sertifikat' },
  { id: 'TROPHY_STICKER_1_LEG', label: 'Stiker Piala 1 Kaki' },
  { id: 'TROPHY_STICKER_2_LEGS', label: 'Stiker Piala 2 Kaki' },
  { id: 'TROPHY_STICKER_4_LEGS', label: 'Stiker Piala 4 Kaki' },
  { id: 'TEASER_OPENING', label: 'Teaser Opening' },
  { id: 'MAIN_BANNER', label: 'Banner Utama' },
  { id: 'TERMS_SLIDE', label: 'Slide Syarat' },
  { id: 'CRITERIA_SLIDE', label: 'Slide Kriteria' },
  { id: 'ANTI_ZONK_POSTER', label: 'Poster Anti Zonk' },
  { id: 'GIVEAWAY_POSTER', label: 'Poster Giveaway' },
  { id: 'CLOSE_BANNER', label: 'Banner Penutup' },
]

const TOKENS: { key: TextKey | 'foto'; label: string }[] = [
  { key: 'foto', label: 'Area Foto' },
  { key: 'nama_anak', label: 'Nama Anak' },
  { key: 'nomor_peserta', label: 'Nomor Peserta' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'predikat_juara', label: 'Predikat Juara' },
  { key: 'tema_event', label: 'Tema Event' },
  { key: 'usia', label: 'Usia' },
  { key: 'domisili', label: 'Domisili' },
  { key: 'biaya_daftar', label: 'Biaya Daftar' },
]

const SAMPLE_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#652d3f"/><circle cx="200" cy="200" r="80" fill="#ddb45f"/><text x="200" y="400" font-family="Arial" font-size="28" fill="white" text-anchor="middle">SAMPLE</text></svg>')}`

const dims: Partial<Record<EventTemplate['templateType'], [number, number]>> = {
  // Frame Peserta (mesin prototipe): kanvas persegi 1254×1254, sama
  // dengan template Pink (keputusan user 2026-12-10 08:59) — dulu potret
  // 800×1000 (Fase 1). Tujuh jenis SOP (teaser/banner/slide/poster)
  // memakai ukuran baku 1080×1350.
  PARTICIPANT_FRAME: [1254, 1254], WINNER_SINGLE_FRAME: [1080, 1350],
  GRID_20_GOLDEN_TICKET: [1080, 1350], GRID_20_VOUCHER: [1080, 1350],
  E_CERTIFICATE: [2480, 3508], TROPHY_STICKER_1_LEG: [1200, 1600],
  TROPHY_STICKER_2_LEGS: [2400, 1200], TROPHY_STICKER_4_LEGS: [3600, 1200],
}

const newDraft = (eventId: number, type: EventTemplate['templateType']): EventTemplate => ({
  id: uid('tpl'), eventId, templateType: type,
  // Semua 15 kategori punya master bawaan (Route A); dims memuat 8 tipe
  // utama — 7 tipe SOP memakai ukuran baku 1080×1350. Kanvas disesuaikan
  // lagi dari PSD saat master bawaan dipasang.
  // Frame Peserta (mesin prototipe): kotak foto dari defaultLayout
  // (10.4, 22.4, 41.9×52.4 % — kotak Pink 130,281,525×657 di kanvas 1254×1254).
  canvasWidth: (dims[type] ?? [1080, 1350])[0], canvasHeight: (dims[type] ?? [1080, 1350])[1],
  layoutConfig: type === 'PARTICIPANT_FRAME'
    ? defaultLayout('PARTICIPANT_FRAME')
    : {
      photoBox: { x: 14, y: 12, width: 72, height: 66, shape: 'RECT' },
      texts: [],
    },
  updatedAt: new Date().toISOString(),
})

const autoMap = (layers: PsdLayer[]): Record<string, string> => {
  const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const find = (...aliases: string[]) => {
    const wanted = aliases.map(key)
    return layers.find((layer) => wanted.includes(key(layer.name)))?.name ?? ''
  }
  const result: Record<string, string> = {}
  const pairs: [string, string[]][] = [
    ['foto', ['foto', 'photo', 'foto peserta', 'sample photo']],
    ['nama_anak', ['nama_anak', 'nama', 'name', 'child name']],
    ['nomor_peserta', ['nomor_peserta', 'nomor', 'no peserta', 'number', 'no']],
    ['kategori', ['kategori', 'category']],
    ['predikat_juara', ['predikat_juara', 'predikat', 'juara', 'award']],
    ['tema_event', ['tema_event', 'tema', 'theme']],
    ['usia', ['usia', 'age', 'umur']],
    ['domisili', ['domisili', 'domisile', 'kota', 'alamat']],
    ['biaya_daftar', ['biaya_daftar', 'biaya', 'fee', 'harga']],
  ]
  for (const [token, aliases] of pairs) {
    const layer = find(...aliases)
    if (layer) result[token] = layer
  }
  for (const layer of layers) {
    if (/^foto_\d+$/i.test(layer.name)) result[layer.name] = layer.name
  }
  return result
}

/** Pesan penahan "Uji & Unduh 1 Peserta" — null bila uji boleh jalan.
 *  BUG-6 (uji live 2026-12-05): pesan lama tidak menyebut syarat yang
 *  sebenarnya kurang (master ada, peserta approved ada, tapi tidak ada
 *  yang berfoto). */
export const testOneBlocker = (hasMaster: boolean, approvedCount: number, withPhotoCount: number): string | null => {
  if (!hasMaster) return 'Master PSD belum terpasang — pasang master di halaman ini dulu.'
  if (!withPhotoCount) {
    return approvedCount
      ? 'Peserta approved di event ini belum ada yang punya foto — tambahkan foto peserta dulu.'
      : 'Butuh 1 peserta approved di event ini.'
  }
  return null
}

/** Label generik untuk Pratinjau Langsung — jelas-jelas bukan nama orang, supaya
 *  preview template tidak disangka menampilkan data peserta sungguhan
 *  (sebelumnya memakai nama contoh "Cinta Aulia"). */
export const PREVIEW_LABELS: Record<string, string> = {
  nama_anak: 'Nama Anak',
  nomor_peserta: 'Nomor Peserta',
  kategori: 'Kategori',
  predikat_juara: 'Predikat Juara',
  usia: 'Usia',
  domisili: 'Domisili',
  biaya_daftar: 'Biaya Daftar',
}

/** Data teks + urutan pendaftar untuk Pratinjau Langsung Pembuat Template.
 *  Mode default (selectedRegistrationId kosong): teks generik dari
 *  PREVIEW_LABELS. Bila peserta dipilih: nama, nomor (format #NNN), dan
 *  kategori memakai data asli peserta itu; foto-fotonya didahulukan.
 *  Predikat sengaja selalu label generik — peserta terdaftar belum tentu
 *  pemenang, jadi tidak ada predikat asli yang bisa dipakai di preview;
 *  predikat asli baru muncul saat generate pemenang (testOne / Aset). */
export const buildPreviewData = (
  registrations: Registration[],
  eventId: number,
  theme: string,
  selectedRegistrationId: string,
  packages: EventPackage[] = [],
): { data: Record<string, string>; orderedRegistrations: Registration[] } => {
  const approved = registrations
    .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
    .sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0))
  const selected = selectedRegistrationId ? approved.find((r) => r.id === selectedRegistrationId) : undefined
  const ordered = selected ? [selected, ...approved.filter((r) => r.id !== selected.id)] : approved
  // Biaya daftar peserta terpilih = harga paketnya (format master: "20rbu").
  const selectedFee = selected
    ? (packages.find((p) => p.id === selected.packageId)?.price ?? selected.finalAmount ?? selected.originalAmount ?? 0)
    : 0
  const data: Record<string, string> = {
    nama_anak: selected?.childFullName ?? PREVIEW_LABELS.nama_anak,
    nomor_peserta: selected ? `#${padNumber(selected.participantNumber ?? 0)}` : PREVIEW_LABELS.nomor_peserta,
    kategori: selected?.category ?? PREVIEW_LABELS.kategori,
    predikat_juara: PREVIEW_LABELS.predikat_juara,
    tema_event: theme,
    // Format mengikuti teks contoh master ("Usia : 5,5 th",
    // "Domisili : Jember, Jawa Timur", "20rbu").
    usia: selected?.ageDisplay ? `Usia : ${selected.ageDisplay}` : PREVIEW_LABELS.usia,
    domisili: selected?.domicile ? `Domisili : ${selected.domicile}` : PREVIEW_LABELS.domisili,
    biaya_daftar: selected ? formatBiayaRibu(selectedFee) : PREVIEW_LABELS.biaya_daftar,
  }
  return { data, orderedRegistrations: ordered }
}

/**
 * Percepat pratinjau (2026-12-11): berapa foto contoh yang benar-benar
 * dibutuhkan pratinjau. Jalur lama me-resolve SEMUA foto SEMUA peserta
 * approved lewat getPhoto (konkurensi 3, 2–7 dtk per panggilan) sebelum
 * render — itu penyebab "Menyiapkan preview…" ~15 dtk, termasuk banner
 * yang tidak memakai foto sama sekali.
 */
export const previewPhotoNeed = (
  templateType: EventTemplate['templateType'],
  isProto: boolean,
  slotCount: number,
): number => {
  if (isProto) {
    if (isBannerType(templateType)) return 0
    if (isGridType(templateType)) return 20
    return 1
  }
  return Math.max(1, slotCount)
}

/** Foto contoh pertama sebanyak `need` dari urutan pendaftar pratinjau
 *  (peserta terpilih didahulukan oleh buildPreviewData). */
export const pickPreviewPhotos = (
  orderedRegistrations: Registration[],
  need: number,
): RegistrationPhoto[] => (need <= 0 ? [] : orderedRegistrations.flatMap((r) => r.photos).slice(0, need))

/**
 * Cache pratinjau sesi halaman: buka ulang / ganti desain bolak-balik
 * tampil seketika dari hasil render terakhir untuk masukan yang sama,
 * render segar tetap berjalan di latar dan menggantinya. Kunci memuat
 * semua masukan yang memengaruhi gambar; batas 24 entri (tertua keluar).
 */
export const previewCacheKey = (parts: {
  type: string; designId: string; eventId: number; previewRegId: string; extra: string
}): string => [parts.type, parts.designId, parts.eventId, parts.previewRegId, parts.extra].join('|')

const previewCache = new Map<string, string>()
export const getCachedPreview = (key: string): string | undefined => previewCache.get(key)
export const setCachedPreview = (key: string, dataUrl: string): void => {
  previewCache.delete(key)
  previewCache.set(key, dataUrl)
  while (previewCache.size > 24) {
    const oldest = previewCache.keys().next().value
    if (oldest === undefined) break
    previewCache.delete(oldest)
  }
}

/** Seksi lipat Pembuat Template — konten sekunder (token, font, Kelola
 *  Desain) tersimpan di balik ringkasan satu baris supaya alur inti (pilih
 *  kategori → pilih desain → lihat preview → uji) muat di layar HP tanpa
 *  scroll panjang. Konten tetap ada di DOM saat tertutup (bukan
 *  di-unmount), jadi tes renderToString tetap menemukannya dan tidak ada
 *  fitur yang hilang — hanya dilipat. */
function Fold({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  return (
    <details className="card group">
      <summary className="flex cursor-pointer list-none select-none items-center gap-2 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate">{title}{summary && <span className="ml-2 text-[11px] font-normal text-slate-500">{summary}</span>}</span>
        <ChevronDown size={16} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  )
}

export function Template() {
  const location = useLocation()
  useFokusSorot(parseDeepLink(location.search).fokus)
  const { state, setActiveEvent, saveTemplate } = useStore()
  const toast = useToast()
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [type, setType] = useState<EventTemplate['templateType']>('PARTICIPANT_FRAME')
  const [draft, setDraft] = useState<EventTemplate>(() => newDraft(eventId, 'PARTICIPANT_FRAME'))
  const [layers, setLayers] = useState<PsdLayer[]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState('')
  const [previewError, setPreviewError] = useState('')
  // Penghitung percobaan preview: tombol "Coba lagi" menaikkannya,
  // efek render bergantung padanya sehingga render benar-benar diulang
  // (bukan sekadar membersihkan pesan gagal).
  const [previewAttempt, setPreviewAttempt] = useState(0)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  // Pilihan data Pratinjau Langsung: '' = label generik, atau id peserta approved
  // di event aktif (lihat buildPreviewData). Reset saat event/jenis berubah.
  const [previewRegId, setPreviewRegId] = useState('')
  const approvedRegs = useMemo(
    () => state.registrations
      .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      .sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0)),
    [state.registrations, eventId],
  )
  const masterRef = useRef<HTMLInputElement>(null)
  const previewSeq = useRef(0)
  // Objek draft persis seperti yang terakhir dimuat dari template tersimpan;
  // pemasangan otomatis PSD v2 hanya boleh menilai draft ini, bukan draft
  // awal sebelum data server selesai dimuat.
  const loadedDraftRef = useRef<EventTemplate | null>(null)
  const photoSlots = useMemo(
    () => layers.filter((l) => /^foto_\d+$/i.test(l.name)).map((l) => l.name).sort((a, b) => Number(a.split('_')[1]) - Number(b.split('_')[1])),
    [layers],
  )
  // Daftar font (bawaan + upload-an Owner) untuk pemilih font per layer.
  const [fontFamilies, setFontFamilies] = useState<string[]>([])
  useEffect(() => {
    void loadFontRegistry().then((entries) => setFontFamilies(entries.map((e) => e.family)))
  }, [])
  // Layer teks yang sudah dipetakan (satu baris per layer, bukan per token).
  const textLayers = useMemo(() => {
    const seen = new Set<string>()
    const out: { token: string; layer: string; psdFont: string }[] = []
    for (const token of TOKENS) {
      if (token.key === 'foto') continue
      const layer = mapping[token.key]
      if (!layer || seen.has(layer)) continue
      seen.add(layer)
      out.push({ token: token.key, layer, psdFont: layers.find((l) => l.name === layer)?.font ?? '' })
    }
    return out
  }, [mapping, layers])
  // Entri token untuk lipatan "Petakan Token" (dipakai juga untuk hitungan
  // "X/Y terpetakan" di ringkasan lipatan).
  const tokenEntries = useMemo(
    () => [...TOKENS, ...photoSlots.map((name) => ({ key: name, label: name }))],
    [photoSlots],
  )
  const mappedCount = tokenEntries.filter((t) => mapping[t.key]).length
  const setLayerFont = (layerName: string, family: string) => {
    setDraft((d) => {
      const layerFonts = { ...(d.layoutConfig?.layerFonts ?? {}) }
      if (family) layerFonts[layerName] = family
      else delete layerFonts[layerName]
      return { ...d, layoutConfig: { ...d.layoutConfig, layerFonts } }
    })
  }
  // Varian desain kategori yang dipilih (lihat TEMPLATE_DESIGNS): desain
  // aktif = designForTemplate(draft) — sudah memperhitungkan hiddenDesigns
  // (fallback ke default) dan override nama (designLabels). §B10: daftar
  // desain menyertakan desain hasil upload (layoutConfig.customDesigns).
  const allDesigns = designsForType(type, draft.layoutConfig)
  const visibleDesigns = visibleDesignsForType(type, draft.layoutConfig)
  const activeDesign = designForTemplate(draft)
  const activeDesignLabel = activeDesign ? designLabelFor(activeDesign, draft.layoutConfig) : ''
  // Desain aktif mesin prototipe (Frame Peserta / Poster Pemenang bawaan):
  // tanpa Baca Layer + mapping token. Frame kustom tetap seperti semula.
  const isProtoActive = !!activeDesign && designEngine(activeDesign) === 'proto'
  const hideMasterTools = isProtoActive

  useEffect(() => {
    const existing = state.events.find((e) => e.id === eventId)?.templates.find((t) => t.templateType === type)
    const next = existing ? JSON.parse(JSON.stringify(existing)) as EventTemplate : newDraft(eventId, type)
    // Frame Peserta (mesin prototipe): kanvas tetap 1254×1254 — draft lama
    // dari kanvas 800×1000 (Fase 1) dinormalisasi saat dimuat (tanpa menyimpan).
    if (type === 'PARTICIPANT_FRAME' && (next.canvasWidth !== 1254 || next.canvasHeight !== 1254)) {
      next.canvasWidth = 1254
      next.canvasHeight = 1254
      next.layoutConfig = { ...next.layoutConfig, photoBox: defaultLayout('PARTICIPANT_FRAME').photoBox }
    }
    loadedDraftRef.current = next
    setDraft(next)
    setMapping(next.photopea?.layers ?? {})
    setPreviewRegId('')
  }, [eventId, type, state.events])

  // Hidrasi daftar layer dari master yang terpasang — BUG tampilan 2026-12-06:
  // pemetaan tersimpan (`mapping`) memang dimuat dari template, tapi daftar
  // `layers` untuk opsi select selama ini hanya diisi tombol "Baca Layer"
  // manual: efek pemuat draft di atas selalu `setLayers([])` (dan jalan lagi
  // tiap `state.events` berubah identitas — mis. setelah Simpan/testOne),
  // sehingga semua select menampilkan "— tidak dipakai —" dan Master
  // "0 layer" padahal pemetaan utuh dan preview/generate benar. Efek ini
  // membaca ulang layer dari master terpasang setiap kali kunci master
  // berubah, dan DIAM saat kunci sama — Simpan/testOne/ganti event tidak
  // lagi mengosongkan select. Gagal baca (master rusak) → daftar kosong,
  // pemetaan tersimpan tidak disentuh.
  const masterKey = draft.photopea?.assetKey ?? ''
  const masterFileName = draft.photopea?.fileName ?? ''
  useEffect(() => {
    // Desain bawaan mesin baru tidak memakai master PSD sama sekali —
    // jangan unduh+parse PSD bundel (s.d. 11 MB) hanya untuk daftar layer
    // yang tidak ditampilkan; itu berebut bandwidth/CPU dengan pratinjau.
    if (!masterKey || isProtoActive) { setLayers([]); return }
    let alive = true
    void (async () => {
      try {
        const result = readPsdLayers(await loadMasterBytes(masterKey, masterFileName || bundledMasterFileForTemplate(draft)))
        if (alive) setLayers(result.layers)
      } catch {
        if (alive) setLayers([])
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey, masterFileName, isProtoActive])

  useEffect(() => {
    let alive = true
    const requestId = ++previewSeq.current
    // Data teks dari buildPreviewData: label generik secara default, atau
    // data asli peserta yang dipilih di "Data preview" (fotonya
    // didahulukan, lalu foto peserta approved lain seperti sebelumnya).
    const { data, orderedRegistrations } = buildPreviewData(
      state.registrations,
      eventId,
      state.events.find((e) => e.id === eventId)?.theme ?? 'Bebas',
      previewRegId,
      state.events.find((e) => e.id === eventId)?.packages ?? [],
    )
    const frameDesign = designForTemplate(draft)
    const isProto = !!frameDesign && designEngine(frameDesign) === 'proto'
    // Hanya foto contoh yang dibutuhkan cabang render di bawah yang
    // di-resolve (banner proto: nol) — bukan semua foto semua peserta.
    const need = previewPhotoNeed(draft.templateType, isProto, photoSlots.length)
    const picked = pickPreviewPhotos(orderedRegistrations, need)
    const cacheKey = previewCacheKey({
      type: draft.templateType,
      designId: frameDesign?.id ?? masterKey,
      eventId,
      previewRegId,
      extra: JSON.stringify({ data, layerFonts: draft.layoutConfig?.layerFonts ?? null, mapping, photoIds: picked.map((p) => p.id) }),
    })
    const cachedPreview = getCachedPreview(cacheKey)
    if (cachedPreview) setPreview(cachedPreview)
    setPreviewError('')
    // Batas waktu preview ±12 detik: resolve foto contoh (getPhoto) dan
    // render bisa menggantung tanpa pernah resolve/reject — tanpa batas
    // ini UI macet selamanya di "Menyiapkan pratinjau…". Lewat batas,
    // permintaan ini dibatalkan (seq dinaikkan supaya hasil telat
    // diabaikan) dan pesan gagal + tombol Coba lagi ditampilkan. Bila
    // preview cache sudah tampil, render segar yang lambat tidak
    // memunculkan pesan gagal di atas gambar yang sudah ada.
    let previewSettled = false
    const timeoutTimer = setTimeout(() => {
      if (alive && requestId === previewSeq.current && !previewSettled && !cachedPreview) {
        previewSeq.current += 1
        setPreviewError('Pratinjau gagal dibuat dalam 12 detik — koneksi atau foto contoh mungkin bermasalah. Ketuk Coba lagi untuk mengulang.')
      }
    }, 12000)
    const timer = setTimeout(async () => {
      try {
      // C3: foto contoh di-resolve lewat proksi getPhoto — di mode GAS
      // rawPhotoUrl kosong, jadi preview tanpa resolve akan kosong.
      // Kandidat berikutnya dicoba hanya bila foto pilihan gagal dimuat.
      const candidates = orderedRegistrations.flatMap((r) => r.photos)
      const samplePhotos: string[] = []
      let cursor = 0
      while (samplePhotos.length < need && cursor < candidates.length && cursor < need + 6) {
        const batch = candidates.slice(cursor, cursor + (need - samplePhotos.length))
        cursor += batch.length
        const urls = await Promise.all(batch.map(async (p) => p.rawPhotoUrl || await fetchPhotoDataUrl(p.id) || ''))
        samplePhotos.push(...urls.filter(Boolean))
      }
      const photoUrl = samplePhotos[0] ?? SAMPLE_PHOTO
      try {
        let url: string
        // Frame Peserta (mesin prototipe, Fase 1): preview dari mesin baru
        // — tanpa master PSD, tanpa pemetaan token. Desain hasil upload
        // (§B10) dirender dari master-nya (jalur lama) — cabang di bawah.
        if (draft.templateType === 'PARTICIPANT_FRAME' && frameDesign && designEngine(frameDesign) === 'proto') {
          const variant = frameDesign.id === 'pink' ? 'pink' : 'maroon'
          const nomor = previewRegId ? data.nomor_peserta : ''
          const kategori = data.kategori?.trim() ? ` • ${data.kategori.trim()}` : ''
          url = await renderFramePng({
            photoDataUrl: photoUrl,
            name: data.nama_anak,
            sub: nomor ? `#${nomor.replace(/^#/, '')}${kategori}` : `Event Ke-${eventId}`,
            variant,
            layerFonts: draft.layoutConfig?.layerFonts,
            // Panel info: data preview asli (tema/biaya) + hadiah event.
            info: makeFrameInfo(
              data.tema_event ?? '',
              state.prizes.filter((p) => p.eventId === eventId),
              data.biaya_daftar ?? '',
              state.events.find((e) => e.id === eventId) ?? null,
              data.usia ?? '',
              data.domisili ?? '',
            ),
          }, { exportScale: previewExportScale(1254, 1254) })
        } else if (draft.templateType === 'WINNER_SINGLE_FRAME' && frameDesign && designEngine(frameDesign) === 'proto') {
          // Poster Pemenang (Fase 2): preview mesin baru — arc predikat +
          // foto arch + artwork ekstraksi, tanpa master PSD.
          url = await renderPosterPng({
            photoDataUrl: photoUrl,
            name: data.nama_anak,
            predicate: data.predikat_juara || 'Best of the Best',
            nomor: data.nomor_peserta ?? '',
            kategori: data.kategori ?? '',
            tema: data.tema_event ?? '',
            usia: data.usia ?? '',
            domisili: data.domisili ?? '',
            layerFonts: draft.layoutConfig?.layerFonts,
          }, { exportScale: previewExportScale(1080, 1350) })
        } else if (isAwardType(draft.templateType) && frameDesign && designEngine(frameDesign) === 'proto') {
          // E-Sertifikat + Stiker Piala (Fase 3): preview mesin baru.
          const previewEvent = state.events.find((e) => e.id === eventId)
          url = await renderAwardPng(draft.templateType, {
            photoDataUrl: photoUrl,
            name: data.nama_anak,
            predicate: data.predikat_juara || (draft.templateType === 'E_CERTIFICATE' ? 'Peserta' : 'Juara Umum'),
            nomor: data.nomor_peserta ?? '',
            kategori: data.kategori ?? '',
            tema: data.tema_event ?? '',
            usia: data.usia ?? '',
            domisili: data.domisili ?? '',
            tanggal: formatTanggalSertifikat(previewEvent?.announcementDate),
            eventLabel: previewEvent ? `Event Ke-${previewEvent.eventNumber}` : undefined,
            layerFonts: draft.layoutConfig?.layerFonts,
          }, { exportScale: previewExportScale(AWARD_DEFS[draft.templateType].width, AWARD_DEFS[draft.templateType].height) })
        } else if (isGridType(draft.templateType) && frameDesign && designEngine(frameDesign) === 'proto') {
          // Grid 20 (Fase 3 Tahap B): preview mesin baru — foto contoh
          // mengisi sel (diulang bila kurang dari 20), tanpa master PSD.
          const previewEvent = state.events.find((e) => e.id === eventId)
          const gridPhotos = samplePhotos.length
            ? Array.from({ length: 20 }, (_, i) => samplePhotos[i % samplePhotos.length])
            : Array(20).fill(SAMPLE_PHOTO)
          url = (await renderGridPng(draft.templateType, {
            photoDataUrls: gridPhotos,
            title: GRID_DEFS[draft.templateType].defaultTitle,
            tema: data.tema_event ?? '',
            eventLabel: previewEvent ? `Event Ke-${previewEvent.eventNumber}` : undefined,
            layerFonts: draft.layoutConfig?.layerFonts,
          }, { exportScale: previewExportScale(GRID_DEFS[draft.templateType].width, GRID_DEFS[draft.templateType].height) })).dataUrl
        } else if (isBannerType(draft.templateType) && frameDesign && designEngine(frameDesign) === 'proto') {
          // Banner/slide (Fase 3 Tahap C): preview mesin baru — data
          // event asli (tema/hadiah/harga/tanggal/IG), tanpa foto.
          const previewEvent = state.events.find((e) => e.id === eventId)
          const previewPrizes = state.prizes.filter((p) => p.eventId === eventId)
          const previewCash = previewPrizes.length ? totalPrizeCash(previewPrizes, enabledCategoriesOf(previewEvent)) : 0
          const previewHarga = (trophyType: string) =>
            previewEvent?.packages.find((p) => p.trophyType === trophyType && p.isActive !== false)?.price
          const ph1 = previewHarga('1_LEG')
          const ph2 = previewHarga('2_LEGS')
          const bannerInput: BannerInput = {
            tema: data.tema_event ?? '',
            eventLabel: previewEvent ? `Event Ke-${previewEvent.eventNumber}` : undefined,
            tanggal: formatTanggalSertifikat(previewEvent?.announcementDate),
            ...(previewCash > 0 ? { hadiahNilai: rupiah(previewCash) } : {}),
            ...(ph1 ? { harga1: rupiah(ph1) } : {}),
            ...(ph2 ? { harga2: rupiah(ph2) } : {}),
            ig: eventIg(previewEvent),
            layerFonts: draft.layoutConfig?.layerFonts,
          }
          url = await renderBannerPng(draft.templateType, bannerInput, { exportScale: previewExportScale(1080, 1350) })
        } else if (draft.templateType === 'PARTICIPANT_FRAME' && frameDesign?.custom) {
          // Preview desain Frame Peserta hasil upload (§B10): render dari
          // master PSD-nya (jalur lama) — byte dari situs bila sudah
          // ter-deploy, atau dari IndexedDB browser ini bila baru diunggah.
          // Nilai token diambil dari data preview seperti cabang master
          // di bawah (token tanpa data dilewati, bukan gagal).
          const setup = await loadRenderSetup(draft)
          const values: Record<string, string> = {}
          for (const [token, layer] of Object.entries(setup.mapping)) {
            if (token !== 'foto' && layer && data[token]) values[layer] = data[token]
          }
          const photoList = setup.slots.length
            ? setup.slots.map((slot, i) => ({ layerName: slot.layer ?? slot.key, dataUrl: samplePhotos[i] ?? photoUrl }))
            : []
          url = (await renderPsdPngFromParsedDetailed(setup.master, values, photoList, { fontOverrides: draft.layoutConfig?.layerFonts })).dataUrl
        } else if (masterKey) {
          const values: Record<string, string> = {}
          for (const [token, layer] of Object.entries(mapping)) {
            if (token !== 'foto' && layer && data[token]) values[layer] = data[token]
          }
          const photoList = photoSlots.length
            ? photoSlots.map((slot, i) => ({ layerName: mapping[slot] ?? slot, dataUrl: samplePhotos[i] ?? photoUrl }))
            : mapping.foto ? [{ layerName: mapping.foto, dataUrl: photoUrl }] : []
          // Preview dirender lokal dari master PSD (canvas ag-psd) — instan
          // dan tetap jalan tanpa internet, tidak lagi menunggu Photopea.
          // Byte master diambil dari cache bersama loadMasterBytes, jadi
          // perubahan mapping tidak mengunduh ulang 3,5 MB setiap kali.
          // Route A: kunci bawaan `bundled:` jatuh ke berkas master di situs.
          // ADAPTASI KONFLIK renderPsdPng: live mengembalikan
          // Promise<ArrayBuffer> lalu dibungkus bytesToDataUrl; lt2
          // mengembalikan Promise<string> (data URL) — dipakai langsung.
          // (Jangan ubah signature renderPsdPng lt2; untuk PSD+PNG
          // sekaligus, testOne di bawah sudah memakai generateDesign.)
          url = await renderPsdPng(await loadMasterBytes(masterKey, draft.photopea?.fileName ?? bundledMasterFileForTemplate(draft)), values, photoList, { fontOverrides: draft.layoutConfig?.layerFonts })
        } else {
          url = draft.templateType.startsWith('GRID_20')
            ? await renderGrid20(draft, samplePhotos.length ? samplePhotos : Array(20).fill(SAMPLE_PHOTO), draft.templateType === 'GRID_20_VOUCHER' ? '20 JUARA TAMBAHAN' : '20 GOLDEN TICKET', data.tema_event ?? '', 0.22)
            : await renderTemplate({ template: draft, photoUrl, data, previewScale: 0.25 })
        }
        setCachedPreview(cacheKey, url)
        if (alive && requestId === previewSeq.current) {
          setPreview(url)
          setPreviewError('')
        }
      } catch (error) {
        if (alive && requestId === previewSeq.current) {
          setPreviewError(error instanceof Error ? error.message : 'Gagal membuat preview.')
        }
      }
      } catch (error) {
        // Kegagalan di fase resolve foto contoh (sebelum render) juga
        // harus tampil sebagai pesan gagal, bukan macet tanpa jejak.
        if (alive && requestId === previewSeq.current) {
          setPreviewError(error instanceof Error ? `Gagal memuat foto contoh preview: ${error.message}` : 'Gagal memuat foto contoh preview.')
        }
      } finally {
        previewSettled = true
        clearTimeout(timeoutTimer)
      }
    }, 120)
    return () => { alive = false; clearTimeout(timer); clearTimeout(timeoutTimer) }
  }, [draft, mapping, photoSlots, state.registrations, state.events, eventId, previewRegId, previewAttempt])

  // --- Upload master PSD sebagai opsi desain (§B10) ---
  // File divalidasi lokal (PSD asli `8BPS`, ≤20 MB, layer terbaca)
  // SEBELUM dikirim; nama desain diminta dulu, lalu file di-commit ke
  // repo lewat GAS (uploadMaster) dan dipasang aktif lewat installDesign
  // dengan byte lokal — perangkat ini langsung bisa generate, perangkat
  // lain setelah deploy Pages (~2 menit). Menggantikan alur lama
  // (setMaster/onMaster) yang hanya menyimpan PSD di browser ini.
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadName, setUploadName] = useState('')
  const [uploadingMaster, setUploadingMaster] = useState(false)
  const [deployPending, setDeployPending] = useState<{ file: string; url: string } | null>(null)
  const [checkingDeploy, setCheckingDeploy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  /** Pesan bila nama file sudah dipakai desain bawaan (server menolaknya)
   *  — dicek lokal supaya gagal cepat dengan pesan jelas, bukan dikirim
   *  lalu gagal di server tanpa jejak yang menetap. */
  const bundledFileClashMessage = (fileName: string): string | null => {
    const bundled = bundledDesignByFile(fileName)
    if (!bundled) return null
    const typeLabel = TYPES.find((t) => t.id === bundled.type)?.label ?? bundled.type
    return `File "${fileName}" sudah ada di situs sebagai desain bawaan "${bundled.design.name}" (${typeLabel}). Ganti nama file lalu coba lagi.`
  }

  const onUploadMasterFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.psd$/i.test(file.name)) { toast('Gunakan file PSD.', 'error'); return }
    if (file.size > MAX_MASTER_BYTES) { toast('Ukuran master PSD maksimal 20 MB.', 'error'); return }
    setBusy(true)
    try {
      const bytes = await file.arrayBuffer()
      const head = new Uint8Array(bytes.slice(0, 4))
      if (!(head[0] === 0x38 && head[1] === 0x42 && head[2] === 0x50 && head[3] === 0x53)) {
        toast('File bukan PSD asli (magic 8BPS tidak ditemukan).', 'error'); return
      }
      const result = readPsdLayers(bytes)
      if (!result.layers.length) { toast('PSD tidak berisi layer.', 'error'); return }
      const bundledMsg = bundledFileClashMessage(file.name)
      if (bundledMsg) { toast(bundledMsg, 'error'); setStatus(bundledMsg); return }
      setUploadFile(file)
      setUploadName(file.name.replace(/\.psd$/i, '').replace(/[-_]+/g, ' ').trim() || 'Desain Baru')
    } catch {
      toast('Gagal membaca file PSD.', 'error')
    } finally { setBusy(false) }
  }

  const confirmUploadMaster = async () => {
    if (!uploadFile) return
    const designName = uploadName.trim()
    if (!designName) { toast('Isi nama desain dulu.', 'error'); return }
    const designId = customDesignIdFromName(designName)
    const clash = (draft.layoutConfig?.customDesigns ?? []).find((c) => c.id === designId || c.file.toLowerCase() === uploadFile.name.toLowerCase())
    if (clash) { toast(`Desain "${designName}" atau file "${uploadFile.name}" sudah ada di template ini — ganti nama desain atau nama file.`, 'error'); return }
    const bundledMsg = bundledFileClashMessage(uploadFile.name)
    if (bundledMsg) { toast(bundledMsg, 'error'); setStatus(bundledMsg); return }
    setUploadingMaster(true)
    try {
      const bytes = await uploadFile.arrayBuffer()
      const res = await gasUploadMaster(uploadFile.name, designName, type, bytesToBase64(new Uint8Array(bytes)))
      const custom: CustomDesign = { id: res.design.id, name: res.design.name, file: res.design.file }
      await installDesign({ ...custom, custom: true }, draft, false, bytes)
      setDeployPending({ file: res.design.file, url: res.pagesUrl })
      // Arsip master ke Telegram (latar belakang; gagal tidak menggagalkan upload).
      void import('../../lib/telegramArchive').then(async (m) => {
        const blob = new Blob([bytes], { type: 'image/vnd.adobe.photoshop' })
        const arc = await m.archiveTelegramFile({
          kind: 'MASTER', fileName: res.design.file,
          subject: `Master PSD ${res.design.name} · ${type} · ${new Date().toISOString().slice(0, 10)}`,
          mimeType: 'image/vnd.adobe.photoshop', base64: await m.blobToBase64(blob),
        })
        if (arc.status !== 'SENT') toast(arc.message, 'error')
      }).catch(() => undefined)
      setUploadFile(null)
      setUploadName('')
      setStatus(`Desain "${res.design.name}" terpasang & tersimpan. File master sedang di-deploy ke situs (~2 menit) — di perangkat ini sudah bisa dipakai generate; perangkat lain menunggu deploy selesai.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengunggah master PSD.'
      toast(message, 'error')
      // Toast hanya tampil 3,5 detik — kegagalan upload juga dicatat di
      // status halaman supaya tidak terlihat "gagal diam-diam" (uji live
      // 2026-12-10: tombol kembali idle tanpa pesan apa pun).
      setStatus(`Gagal mengunggah master: ${message}`)
    } finally { setUploadingMaster(false) }
  }

  const checkDeploy = async () => {
    if (!deployPending) return
    setCheckingDeploy(true)
    try {
      const res = await fetch(deployPending.url, { method: 'HEAD' })
      if (res.ok) {
        setDeployPending(null)
        setStatus(`Master ${deployPending.file} sudah tersedia di situs — semua perangkat bisa generate.`)
        toast('Master sudah tersedia di situs.')
      } else toast('Deploy belum selesai — coba lagi sebentar lagi.', 'error')
    } catch {
      toast('Deploy belum selesai — coba lagi sebentar lagi.', 'error')
    } finally { setCheckingDeploy(false) }
  }

  // Pasang master PSD bawaan (Route A) untuk satu VARIAN DESAIN dari jenis
  // template yang sedang dipilih: berkas diambil dari situs itu sendiri
  // (public/templates/), layer dibaca, 6 token dinamis dipetakan otomatis,
  // lalu template disimpan ke server supaya langsung bisa dipakai generate
  // di perangkat mana pun — tanpa upload manual dan tanpa menyimpan blob
  // PSD ke IndexedDB browser ini (kunci aset `bundled:<namaFile>` stabil
  // lintas browser; byte-nya selalu diambil dari situs saat generate).
  // Desain yang dipasang dicatat di layoutConfig.designId — itulah desain
  // aktif kategori ini untuk event tersebut.
  const installDesign = async (design: { id: string; name: string; file: string; custom?: boolean }, base: EventTemplate, auto: boolean, bytesOverride?: ArrayBuffer) => {
    setBusy(true)
    const fileName = design.file
    const label = TYPES.find((t) => t.id === type)?.label ?? type
    const designName = designLabelFor(design, base.layoutConfig)
    let step = 'mengunduh file master bawaan'
    try {
      let buffer: ArrayBuffer
      let localKey: string | undefined
      if (bytesOverride) {
        // Byte dari file yang baru diunggah (belum ter-deploy): simpan
        // lokal supaya perangkat ini langsung bisa generate (§B10).
        step = 'menyimpan master ke browser ini'
        buffer = bytesOverride
        localKey = await saveArtwork(new Blob([buffer], { type: 'image/vnd.adobe.photoshop' }), bytesToDataUrl(buffer, 'image/vnd.adobe.photoshop'))
      } else if (design.custom && base.photopea?.fileName === fileName && base.photopea.assetKey && !isBundledAssetKey(base.photopea.assetKey)) {
        // Desain upload yang byte-nya masih ada di browser ini (belum
        // tentu ter-deploy): pakai byte lokal.
        step = 'memuat master dari browser ini'
        buffer = await loadMasterBytes(base.photopea.assetKey, fileName)
        localKey = base.photopea.assetKey
      } else {
        buffer = await loadBundledMasterBytes(fileName)
      }
      step = 'membaca file PSD'
      const result = readPsdLayers(buffer)
      const layerNames = new Set(result.layers.map((l) => l.name))
      const mapped = Object.fromEntries(
        Object.entries({ ...MASTER_PSD_DEFAULT_LAYERS, ...autoMap(result.layers) })
          .filter(([, layer]) => layerNames.has(layer)),
      )
      const fotoLayer = result.layers.find((l) => l.name === (mapped.foto ?? 'foto'))
      // layoutConfig menyimpan PERSEN (AGENTS.md "koordinat normalized %"):
      // bounds layer PSD (piksel) dikonversi ke persen kanvas. Dulu piksel
      // disimpan mentah sehingga pembaca kanvas membaginya lagi dengan 100
      // dan kotak foto mendarat di luar kanvas (ZIP putih, 2026-12-05).
      // Pembaca (boxToPx di canvasEngine) tetap mentolerir kotak piksel
      // lama yang sudah tersimpan di server.
      const box = fotoLayer
        ? {
          x: Math.round((fotoLayer.bounds.x / base.canvasWidth) * 10000) / 100,
          y: Math.round((fotoLayer.bounds.y / base.canvasHeight) * 10000) / 100,
          width: Math.round((fotoLayer.bounds.width / base.canvasWidth) * 10000) / 100,
          height: Math.round((fotoLayer.bounds.height / base.canvasHeight) * 10000) / 100,
          shape: 'RECT' as const,
        }
        : { ...base.layoutConfig.photoBox, shape: 'RECT' as const }
      const next: EventTemplate = {
        ...base,
        canvasWidth: result.width,
        canvasHeight: result.height,
        artworkKey: localKey ?? bundledAssetKeyForFile(fileName),
        customBackground: true,
        photopea: {
          assetKey: localKey ?? bundledAssetKeyForFile(fileName),
          layers: mapped,
          photoBounds: { x: box.x, y: box.y, width: box.width, height: box.height },
          fileName,
        },
        // §B10: desain hasil upload dicatat di layoutConfig.customDesigns
        // (beserta mapping-nya) — itulah yang membuat desain muncul di
        // pemilih desain + generate di semua perangkat.
        layoutConfig: {
          ...base.layoutConfig, photoBox: box, designId: design.id,
          ...(design.custom
            ? { customDesigns: [...(base.layoutConfig.customDesigns ?? []).filter((c) => c.id !== design.id), { id: design.id, name: design.name, file: design.file, mapping: mapped }] }
            : {}),
        },
        updatedAt: new Date().toISOString(),
      }
      setLayers(result.layers)
      setMapping(mapped)
      setDraft(next)
      const saveRes = await saveTemplate(next)
      if (!saveRes.ok) {
        setStatus(`Desain ${designName} (${label}) terpasang di browser, tetapi gagal tersimpan ke server: ${saveRes.message}`)
        toast(saveRes.message, 'error')
        return
      }
      setStatus(`Desain ${designName} (${label}) terpasang — ${result.width}×${result.height}px, ${result.layers.length} layer terbaca, ${Object.keys(mapped).length} token terpetakan & template tersimpan. ${bytesOverride ? 'Master tersimpan di browser ini; deploy ke situs menyusul (~2 menit).' : 'Master tersimpan di situs, jadi Admin di perangkat lain bisa langsung generate tanpa unggah.'}`)
      toast(auto ? `Desain ${designName} terpasang otomatis.` : `Desain ${designName} terpasang & tersimpan.`)
    } catch (error) {
      const detail = (error as { detail?: string } | null)?.detail
      setStatus(`Gagal memasang desain ${designName} (${label}) pada tahap ${step}: ${error instanceof Error ? error.message : 'kesalahan tidak dikenal'}${detail ? ` (${detail})` : ''}`)
      toast(`Gagal memasang desain ${designName}.`, 'error')
    } finally { setBusy(false) }
  }

  // Pasang master bawaan untuk desain AKTIF jenis ini (atau desain yang
  // dipilih lewat pemilih desain). Tanpa designId → desain aktif draft.
  const installBundled = async (auto: boolean, designId?: string) => {
    const design = designById(type, designId, draft.layoutConfig) ?? designForTemplate(draft) ?? defaultDesignForType(type, draft.layoutConfig)
    if (!design) { toast('Tidak ada desain untuk jenis ini.', 'error'); return }
    await installDesign(design, draft, auto)
  }

  // Pilih desain (pemilih "Pilih desain"): pasang master varian itu dan
  // SIMPAN sebagai desain aktif kategori ini untuk event ini.
  // Frame Peserta bawaan (mesin prototipe): varian hanya definisi warna
  // di kode — TANPA memasang master; cukup catat designId + simpan.
  // Frame Peserta HASIL UPLOAD (§B10): pasang master-nya seperti jenis
  // lain (jalur mesin lama) — designId dicatat installDesign.
  const selectDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design) return
    if (draft.layoutConfig?.hiddenDesigns?.includes(designId)) { toast('Desain ini sedang disembunyikan — pulihkan dulu di Kelola Desain.', 'error'); return }
    if (!design.custom && designEngine(design) === 'proto') {
      const next: EventTemplate = {
        ...draft,
        layoutConfig: { ...draft.layoutConfig, designId },
        updatedAt: new Date().toISOString(),
      }
      await persistDesignSettings(next, `Desain ${designLabelFor(design, draft.layoutConfig)} dipilih untuk event ini.`)
      return
    }
    await installDesign(design, draft, false)
  }

  // --- Kelola Desain (rename / sembunyikan / pulihkan varian) ---
  // Semua perubahan disimpan langsung ke server (layoutConfig baris
  // template event ini) — tidak menunggu tombol Simpan Template.
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const persistDesignSettings = async (next: EventTemplate, okMessage: string) => {
    setDraft(next)
    const res = await saveTemplate(next)
    if (res.ok) { setStatus(okMessage); toast(okMessage) }
    else { setStatus(`Gagal menyimpan pengaturan desain: ${res.message}`); toast(res.message, 'error') }
  }

  const renameDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design) return
    const name = renameValue.trim()
    const labels = { ...(draft.layoutConfig?.designLabels ?? {}) }
    // Nama kosong / sama dengan nama bawaan = hapus override (pakai bawaan).
    if (!name || name === design.name) delete labels[designId]
    else labels[designId] = name
    const next: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, designLabels: labels },
      updatedAt: new Date().toISOString(),
    }
    setRenameTarget(null)
    await persistDesignSettings(next, name && name !== design.name ? `Desain "${design.name}" diganti nama menjadi "${name}".` : `Nama desain "${design.name}" dikembalikan ke nama bawaan.`)
  }

  const hideDesign = async (designId: string) => {
    const visible = visibleDesignsForType(type, draft.layoutConfig)
    if (visible.length <= 1) { toast('Minimal satu desain harus tetap terlihat.', 'error'); return }
    if (!visible.some((d) => d.id === designId)) return
    const hidden = [...(draft.layoutConfig?.hiddenDesigns ?? []), designId]
    const remaining = visible.filter((d) => d.id !== designId)
    const fallback = remaining[0]!
    const wasActive = designForTemplate(draft)?.id === designId
    const base: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, hiddenDesigns: hidden, designId: wasActive ? fallback.id : draft.layoutConfig?.designId },
      updatedAt: new Date().toISOString(),
    }
    // Bila desain yang disembunyikan sedang aktif → pasang master desain
    // fallback (default) supaya generate tetap jalan dengan desain itu.
    // Frame Peserta bawaan (Maroon/Pink): tanpa master — cukup alihkan
    // designId ke fallback. Desain upload (apa pun jenisnya): pasang
    // master fallback-nya (§B10).
    if (wasActive && (fallback.custom || designEngine(fallback) !== 'proto')) {
      await installDesign(fallback, base, false)
      setStatus(`Desain "${designLabelFor(designById(type, designId, draft.layoutConfig)!, draft.layoutConfig)}" disembunyikan — desain aktif beralih ke "${designLabelFor(fallback, base.layoutConfig)}".`)
    } else if (wasActive) {
      await persistDesignSettings(base, `Desain "${designLabelFor(designById(type, designId, draft.layoutConfig)!, draft.layoutConfig)}" disembunyikan — desain aktif beralih ke "${designLabelFor(fallback, base.layoutConfig)}".`)
    } else {
      await persistDesignSettings(base, `Desain "${designLabelFor(designById(type, designId, draft.layoutConfig)!, draft.layoutConfig)}" disembunyikan dari pemilih desain.`)
    }
  }

  const restoreDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design) return
    const next: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, hiddenDesigns: (draft.layoutConfig?.hiddenDesigns ?? []).filter((id) => id !== designId) },
      updatedAt: new Date().toISOString(),
    }
    await persistDesignSettings(next, `Desain "${designLabelFor(design, draft.layoutConfig)}" dipulihkan ke pemilih desain.`)
  }

  // Hapus desain HASIL UPLOAD (§B10): hapus dari opsi template ini +
  // hapus file master dari situs (backend menolak bila masih dipakai
  // template lain — file tetap tersimpan untuk template lain, hanya opsi
  // di template ini yang hilang). Desain bawaan TIDAK punya tombol hapus
  // (hanya disembunyikan — file master bawaan tidak pernah dihapus fisik).
  const deleteDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design || !design.custom) return
    setBusy(true)
    try {
      const customDesigns = (draft.layoutConfig?.customDesigns ?? []).filter((c) => c.id !== designId)
      const wasActive = designForTemplate(draft)?.id === designId
      let hiddenDesigns = [...(draft.layoutConfig?.hiddenDesigns ?? [])]
      let designIdNext = draft.layoutConfig?.designId
      let fallback: ReturnType<typeof designById> | undefined
      if (wasActive) {
        const remaining = visibleDesignsForType(type, { ...draft.layoutConfig, customDesigns }).filter((d) => d.id !== designId)
        fallback = remaining[0]
        if (fallback) designIdNext = fallback.id
        else {
          // Tidak ada desain terlihat tersisa — pulihkan desain bawaan
          // pertama supaya pemilih desain tidak kosong.
          const firstBuiltIn = designsForType(type)[0]
          if (firstBuiltIn) {
            hiddenDesigns = hiddenDesigns.filter((id) => id !== firstBuiltIn.id)
            designIdNext = firstBuiltIn.id
          }
        }
      }
      const next: EventTemplate = {
        ...draft,
        // Bila desain aktif beralih ke desain upload lain, photopea ikut
        // direset ke master fallback — kalau tidak, photopea basi (master
        // desain yang dihapus) diam-diam merender artwork yang salah.
        ...(wasActive && fallback?.custom
          ? { photopea: { assetKey: bundledAssetKeyForFile(fallback.file), layers: fallback.mapping ?? {}, fileName: fallback.file } }
          : {}),
        layoutConfig: { ...draft.layoutConfig, customDesigns, hiddenDesigns, designId: designIdNext },
        updatedAt: new Date().toISOString(),
      }
      if (wasActive && fallback && (fallback.custom || designEngine(fallback) !== 'proto')) {
        // Desain aktif beralih dan fallback butuh master terpasang:
        // pasang master fallback (bawaan untuk jenis lain, atau reset
        // photopea untuk desain upload — sudah di `next` di atas) supaya
        // photopea tidak basi menunjuk master desain yang dihapus.
        if (fallback.custom) {
          await persistDesignSettings(next, `Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus — desain aktif beralih ke "${designLabelFor(fallback, next.layoutConfig)}".`)
        } else {
          await installDesign(fallback, next, false)
          setStatus(`Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus — desain aktif beralih ke "${designLabelFor(fallback, next.layoutConfig)}".`)
        }
      } else {
        await persistDesignSettings(next, `Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus dari template ini.`)
      }
      // Hapus file dari situs — backend menolak bila masih dipakai
      // template lain; itu BUKAN kegagalan: opsi di template ini sudah
      // hilang, file tetap ada untuk template lain.
      try {
        await gasDeleteMaster(design.file)
        setStatus(`Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus — file master ${design.file} juga dihapus dari situs.`)
        toast('Desain dihapus.')
      } catch (error) {
        const msg = error instanceof Error ? error.message : ''
        if (msg.includes('masih dipakai')) {
          setStatus(`Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus dari template ini. File master tetap tersimpan di situs karena masih dipakai template lain.`)
        } else {
          setStatus(`Desain dihapus dari template ini, tetapi file master ${design.file} gagal dihapus dari situs: ${msg || 'kesalahan tidak dikenal'}.`)
          toast('File master gagal dihapus dari situs.', 'error')
        }
      }
    } finally { setBusy(false) }
  }

  const useSample = () => { void installBundled(false) }

  // Pemasangan otomatis sekali per event: jenis template yang belum memakai
  // master kustom lain (atau masih master contoh lama) langsung dipasangi
  // master bawaannya agar bisa dicoba tanpa upload manual. Master kustom
  // milik Owner (nama file lain) tidak pernah ditimpa.
  const bundledTriedRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!eventId || busy) return
    // Frame Peserta + Poster Pemenang bawaan (mesin prototipe): tanpa
    // master — jangan pasang apa pun. Desain upload tetap dipasang.
    if (type === 'PARTICIPANT_FRAME') return
    if (designForTemplate(draft) && designEngine(designForTemplate(draft)!) === 'proto') return
    if (draft !== loadedDraftRef.current) return
    if (draft.eventId !== eventId || draft.templateType !== type) return
    const key = `${eventId}:${type}`
    if (bundledTriedRef.current.has(key)) return
    // Master yang dipasang = DESAIN AKTIF jenis ini (bukan selalu default):
    // bila draft sudah memakai master desain aktif, jangan pasang ulang.
    const activeFile = designForTemplate(draft)?.file ?? bundledMasterFile(type)
    const fileName = draft.photopea?.fileName
    if (fileName === activeFile) return
    if (draft.photopea?.assetKey && !isBundledAssetKey(draft.photopea.assetKey) && fileName !== 'master-peserta.psd') return
    bundledTriedRef.current.add(key)
    void installBundled(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, type, draft])

  const readLayers = async () => {
    const key = draft.photopea?.assetKey ?? draft.artworkKey
    if (!key) { toast('Upload master PSD dulu.', 'error'); return }
    setBusy(true)
    try {
      const result = readPsdLayers(await loadMasterBytes(key, draft.photopea?.fileName ?? bundledMasterFileForTemplate(draft)))
      const mapped = autoMap(result.layers)
      setLayers(result.layers)
      setMapping((prev) => ({ ...mapped, ...prev }))
      setDraft((d) => ({ ...d, canvasWidth: result.width, canvasHeight: result.height }))
      setStatus(result.layers.length
        ? `${Object.keys(mapped).length} token otomatis terpetakan dari ${result.layers.length} layer.`
        : 'Tidak ada layer terbaca.')
      toast(result.layers.length ? `${Object.keys(mapped).length} token terpetakan otomatis.` : 'Layer tidak ditemukan.', result.layers.length ? 'success' : 'error')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Gagal membaca PSD.')
      toast('Gagal membaca PSD.', 'error')
    } finally { setBusy(false) }
  }

  const changeMap = (token: string, layerName: string) => {
    setMapping((prev) => {
      const next = { ...prev }
      if (layerName) next[token] = layerName
      else delete next[token]
      return next
    })
  }

  // A2: simpan template menunggu konfirmasi server sebelum toast sukses —
  // klaim "dipublikasikan ke ruang Admin" hanya tampil bila server
  // mengonfirmasi (mode GAS) atau penyimpanan lokal berhasil.
  // Frame Peserta (mesin prototipe): simpan draft apa adanya — tanpa
  // photopea/mapping (tidak ada master; layoutConfig membawa designId,
  // layerFonts per unit, dan photoBox 1254×1254).
  const save = async () => {
    if (type === 'PARTICIPANT_FRAME' || (designForTemplate(draft) && designEngine(designForTemplate(draft)!) === 'proto')) {
      const next: EventTemplate = { ...draft, updatedAt: new Date().toISOString() }
      setDraft(next)
      const res = await saveTemplate(next)
      toast(res.message, res.ok ? 'success' : 'error')
      return
    }
    const photoLayer = mapping.foto
    const photoBox = layers.find((l) => l.name === photoLayer)?.bounds
    // Persen, bukan piksel mentah (lihat installBundled di atas).
    const box = photoBox
      ? {
        x: Math.round((photoBox.x / draft.canvasWidth) * 10000) / 100,
        y: Math.round((photoBox.y / draft.canvasHeight) * 10000) / 100,
        width: Math.round((photoBox.width / draft.canvasWidth) * 10000) / 100,
        height: Math.round((photoBox.height / draft.canvasHeight) * 10000) / 100,
        shape: draft.layoutConfig.photoBox.shape,
      }
      : draft.layoutConfig.photoBox
    const next: EventTemplate = {
      ...draft,
      artworkKey: draft.photopea?.assetKey ?? draft.artworkKey,
      customBackground: true,
      photopea: { ...(draft.photopea ?? { assetKey: draft.artworkKey ?? '' }), layers: mapping, photoBounds: box },
      layoutConfig: { ...draft.layoutConfig, photoBox: box },
      updatedAt: new Date().toISOString(),
    }
    setDraft(next)
    const res = await saveTemplate(next)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const testOne = async () => {
    // BUG-6 (uji live 2026-12-05): guard lama menggabungkan dua syarat
    // dalam satu pesan ("Butuh master + 1 peserta approved.") — padahal
    // master sudah ada dan peserta approved pun ada, hanya saja tidak ada
    // yang berfoto (data uji tanpa foto). Pesan kini menyebut syarat yang
    // sebenarnya kurang (lihat testOneBlocker).
    // Frame Peserta (mesin prototipe): tanpa master — cukup 1 peserta
    // approved berfoto; render PNG + PSD lewat mesin baru, lalu unduh.
    // Desain hasil upload (§B10) memakai jalur lama di bawah (master PSD).
    const frameDesign = designForTemplate(draft)
    if (type === 'PARTICIPANT_FRAME' && (!frameDesign || designEngine(frameDesign) === 'proto')) {
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, withPhoto)
      if (blocker) { toast(blocker, 'error'); return }
      const registration = approved.find((r) => r.photos.length)!
      await save()
      setBusy(true); setStatus('Menguji generate 1 peserta (mesin prototipe)...')
      try {
        const [resolvedReg] = await resolveRegistrationPhotos([registration])
        const reg = resolvedReg ?? registration
        const firstPhoto = reg.photos[0]
        if (!firstPhoto?.rawPhotoUrl) throw new Error('Foto peserta tidak bisa dimuat.')
        const variant = frameDesign?.id === 'pink' ? 'pink' : 'maroon'
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const testPkg = testEvent?.packages.find((p) => p.id === reg.packageId)
        const testFee = testPkg?.price ?? reg.finalAmount ?? reg.originalAmount ?? 0
        const handle = await createProtoFrame(document.createElement('canvas'), {
          photoDataUrl: firstPhoto.rawPhotoUrl,
          name: reg.childFullName,
          sub: `#${padNumber(reg.participantNumber ?? 0)}${reg.category ? ` • ${reg.category}` : ''}`,
          variant,
          layerFonts: draft.layoutConfig?.layerFonts,
          // Panel info dari data asli (tema/hadiah/biaya/IG event).
          info: makeFrameInfo(
            testEvent?.theme ?? '',
            state.prizes.filter((p) => p.eventId === eventId),
            formatBiayaRibu(testFee),
            testEvent,
            reg.ageDisplay ?? '',
            reg.domicile ?? '',
          ),
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportProtoPng(handle)
          psdBytes = buildProtoPsd(handle)
        } finally {
          handle.dispose()
        }
        const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `uji-${safeName}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-${safeName}.psd`)
        setStatus(`Uji selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai. Cek folder unduhan perangkat ini.`)
        toast('Uji generate selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate.')
        toast('Gagal menguji generate.', 'error')
      } finally { setBusy(false) }
      return
    }
    // Poster Pemenang bawaan (Fase 2): uji mesin baru tanpa master.
    if (type === 'WINNER_SINGLE_FRAME' && frameDesign && designEngine(frameDesign) === 'proto') {
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, withPhoto)
      if (blocker) { toast(blocker, 'error'); return }
      const registration = approved.find((r) => r.photos.length)!
      await save()
      setBusy(true); setStatus('Menguji generate poster 1 peserta (mesin prototipe)...')
      try {
        const [resolvedReg] = await resolveRegistrationPhotos([registration])
        const reg = resolvedReg ?? registration
        const firstPhoto = reg.photos[0]
        if (!firstPhoto?.rawPhotoUrl) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const handle = await createProtoPoster(document.createElement('canvas'), {
          photoDataUrl: firstPhoto.rawPhotoUrl,
          name: reg.childFullName,
          predicate: 'Best of the Best',
          nomor: `#${padNumber(reg.participantNumber ?? 0)}`,
          kategori: reg.category,
          tema: testEvent?.theme ?? '',
          usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
          domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
          layerFonts: draft.layoutConfig?.layerFonts,
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportPosterPng(handle)
          psdBytes = buildPosterPsd(handle)
        } finally {
          handle.dispose()
        }
        const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `uji-poster-${safeName}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-poster-${safeName}.psd`)
        setStatus(`Uji poster selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai.`)
        toast('Uji generate poster selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate poster.')
        toast('Gagal menguji generate poster.', 'error')
      } finally { setBusy(false) }
      return
    }
    // Grid 20 bawaan (Fase 3 Tahap B): uji mesin baru tanpa master —
    // foto peserta approved mengisi sel maks 20 (kurang dari 20 = sel
    // kosong, bukan foto contoh master).
    if (isGridType(type) && frameDesign && designEngine(frameDesign) === 'proto') {
      const gridType = type
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, withPhoto)
      if (blocker) { toast(blocker, 'error'); return }
      await save()
      setBusy(true); setStatus('Menguji generate grid (mesin prototipe)...')
      try {
        const resolved = await resolveRegistrationPhotos(approved.filter((r) => r.photos.length).slice(0, 20))
        const photoDataUrls = resolved.map((r) => r.photos[0]?.rawPhotoUrl ?? '').filter(Boolean)
        if (!photoDataUrls.length) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const { handle } = await createProtoGrid(document.createElement('canvas'), gridType, {
          photoDataUrls,
          title: GRID_DEFS[gridType].defaultTitle,
          tema: testEvent?.theme ?? '',
          eventLabel: testEvent ? `Event Ke-${testEvent.eventNumber}` : undefined,
          layerFonts: draft.layoutConfig?.layerFonts,
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportGridPng(handle)
          psdBytes = buildGridPsd(handle)
        } finally {
          handle.dispose()
        }
        const base = gridType === 'GRID_20_VOUCHER' ? 'uji-grid-voucher' : 'uji-grid-golden-ticket'
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `${base}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `${base}.psd`)
        setStatus(`Uji grid selesai (${photoDataUrls.length} foto) — unduhan PNG & PSD sudah dimulai.`)
        toast('Uji generate grid selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate grid.')
        toast('Gagal menguji generate grid.', 'error')
      } finally { setBusy(false) }
      return
    }
    // E-Sertifikat + Stiker Piala bawaan (Fase 3): uji mesin baru tanpa
    // master. Sertifikat boleh tanpa foto; stiker wajib foto.
    if (isAwardType(type) && frameDesign && designEngine(frameDesign) === 'proto') {
      const awardType = type
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, AWARD_DEFS[awardType].photoRequired ? withPhoto : approved.length)
      if (blocker) { toast(blocker, 'error'); return }
      const registration = (AWARD_DEFS[awardType].photoRequired ? approved.find((r) => r.photos.length) : approved[0])!
      await save()
      setBusy(true); setStatus('Menguji generate 1 peserta (mesin prototipe)...')
      try {
        const [resolvedReg] = await resolveRegistrationPhotos([registration])
        const reg = resolvedReg ?? registration
        const firstPhoto = reg.photos[0]
        if (AWARD_DEFS[awardType].photoRequired && !firstPhoto?.rawPhotoUrl) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const handle = await createProtoAward(document.createElement('canvas'), awardType, {
          photoDataUrl: firstPhoto?.rawPhotoUrl,
          name: reg.childFullName,
          predicate: awardType === 'E_CERTIFICATE' ? 'Peserta' : 'Juara Umum',
          nomor: `#${padNumber(reg.participantNumber ?? 0)}`,
          kategori: reg.category,
          tema: testEvent?.theme ?? '',
          usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
          domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
          tanggal: formatTanggalSertifikat(testEvent?.announcementDate),
          eventLabel: testEvent ? `Event Ke-${testEvent.eventNumber}` : undefined,
          layerFonts: draft.layoutConfig?.layerFonts,
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportAwardPng(handle)
          psdBytes = buildAwardPsd(handle)
        } finally {
          handle.dispose()
        }
        const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `uji-${awardType.toLowerCase()}-${safeName}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-${awardType.toLowerCase()}-${safeName}.psd`)
        setStatus(`Uji selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai.`)
        toast('Uji generate selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate.')
        toast('Gagal menguji generate.', 'error')
      } finally { setBusy(false) }
      return
    }
    // Banner/slide bawaan (Fase 3 Tahap C): uji mesin baru tanpa
    // master dan tanpa peserta — data event asli.
    if (isBannerType(type) && frameDesign && designEngine(frameDesign) === 'proto') {
      const bannerType = type
      await save()
      setBusy(true); setStatus('Menguji generate banner/slide (mesin prototipe)...')
      try {
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const testPrizes = state.prizes.filter((p) => p.eventId === eventId)
        const testCash = testPrizes.length ? totalPrizeCash(testPrizes, enabledCategoriesOf(testEvent)) : 0
        const testHarga = (trophyType: string) =>
          testEvent?.packages.find((p) => p.trophyType === trophyType && p.isActive !== false)?.price
        const th1 = testHarga('1_LEG')
        const th2 = testHarga('2_LEGS')
        const handle = await createProtoBanner(document.createElement('canvas'), bannerType, {
          tema: testEvent?.theme ?? '',
          eventLabel: testEvent ? `Event Ke-${testEvent.eventNumber}` : undefined,
          tanggal: formatTanggalSertifikat(testEvent?.announcementDate),
          ...(testCash > 0 ? { hadiahNilai: rupiah(testCash) } : {}),
          ...(th1 ? { harga1: rupiah(th1) } : {}),
          ...(th2 ? { harga2: rupiah(th2) } : {}),
          ig: eventIg(testEvent),
          layerFonts: draft.layoutConfig?.layerFonts,
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportBannerPng(handle)
          psdBytes = buildBannerPsd(handle)
        } finally {
          handle.dispose()
        }
        const base = `uji-${bannerType.toLowerCase().replace(/_/g, '-')}`
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `${base}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `${base}.psd`)
        setStatus('Uji banner/slide selesai — unduhan PNG & PSD sudah dimulai.')
        toast('Uji generate banner/slide selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate banner/slide.')
        toast('Gagal menguji generate banner/slide.', 'error')
      } finally { setBusy(false) }
      return
    }
    const key = draft.photopea?.assetKey ?? draft.artworkKey
    const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
    const withPhoto = approved.filter((r) => r.photos.length).length
    const blocker = testOneBlocker(!!key, approved.length, withPhoto)
    if (blocker) { toast(blocker, 'error'); return }
    // Tidak terjangkau: testOneBlocker sudah menolak master kosong — baris
    // ini hanya penyempitan tipe agar `key` terbaca `string` di bawah.
    if (!key) return
    const registration = approved.find((r) => r.photos.length)!
    await save()
    setBusy(true); setStatus('Menguji generate 1 peserta (render lokal, tanpa Photopea)...')
    try {
      const values: Record<string, string> = {}
      for (const [token, layer] of Object.entries(mapping)) {
        if (token === 'foto' || !layer) continue
        if (token === 'nama_anak') values[layer] = registration.childFullName
        else if (token === 'nomor_peserta') values[layer] = `#${String(registration.participantNumber ?? 0).padStart(3, '0')}`
        else if (token === 'kategori') values[layer] = registration.category
        else if (token === 'predikat_juara') values[layer] = 'Peserta'
        else if (token === 'tema_event') values[layer] = state.events.find((e) => e.id === eventId)?.theme ?? ''
        else if (token === 'usia') values[layer] = registration.ageDisplay ? `Usia : ${registration.ageDisplay}` : ''
        else if (token === 'domisili') values[layer] = registration.domicile ? `Domisili : ${registration.domicile}` : ''
        else if (token === 'biaya_daftar') values[layer] = formatBiayaRibu(
          state.events.find((e) => e.id === eventId)?.packages.find((p) => p.id === registration.packageId)?.price
            ?? registration.finalAmount ?? registration.originalAmount ?? 0,
        )
      }
      // C3: foto di-resolve dulu lewat proksi getPhoto (mode GAS:
      // rawPhotoUrl kosong) sebelum dipakai generate uji.
      const [resolvedReg] = await resolveRegistrationPhotos([registration])
      const reg = resolvedReg ?? registration
      const firstPhoto = reg.photos[0]
      const photoList = photoSlots.length
        ? photoSlots.map((slot, i) => ({ layerName: mapping[slot] ?? slot, dataUrl: reg.photos[i]?.rawPhotoUrl ?? firstPhoto?.rawPhotoUrl ?? '' }))
        : mapping.foto && firstPhoto
          ? [{ layerName: mapping.foto, dataUrl: firstPhoto.rawPhotoUrl }]
          : []
      // Satu parse master menghasilkan PNG (dirender lokal) + PSD editable;
      // keduanya langsung diunduh sebagai bukti uji berhasil sampai download.
      // §B10: PSD desain upload disintesis Txt2-nya (seperti mesin prototipe).
      const { psdBytes, pngBytes } = await generateDesign(await loadMasterBytes(key, draft.photopea?.fileName ?? bundledMasterFileForTemplate(draft)), values, photoList, { fontOverrides: draft.layoutConfig?.layerFonts, ...(designForTemplate(draft)?.custom ? { synthesizeTxt2: true } : {}) })
      const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
      setPreview(bytesToDataUrl(pngBytes, 'image/png'))
      downloadDataUrl(bytesToDataUrl(pngBytes, 'image/png'), `uji-${safeName}.png`)
      downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-${safeName}.psd`)
      setStatus(`Uji selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai. Cek folder unduhan perangkat ini.`)
      toast('Uji generate selesai — unduhan PNG & PSD dimulai.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Gagal menguji generate.')
      toast('Gagal menguji generate.', 'error')
    } finally { setBusy(false) }
  }

  if (typeof window === 'undefined') {
    return (
      <Card>
        <SectionTitle title="Pembuat Template Visual" subtitle="15 jenis template · desain aktif menentukan jalurnya: desain bawaan mesin prototipe tanpa master PSD, desain unggahan memakai master PSD + pemetaan layer" />
        <p className="text-sm text-slate-500">Token teks dinamis: {TOKENS.filter((t) => t.key !== 'foto').map((t) => `{{${t.key}}}`).join(', ')}. Pratinjau langsung tersedia di browser.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-2" data-fokus="template-designer">
      <Card dense>
        <SectionTitle dense title="Pembuat Template Visual" subtitle="15 jenis template · desain bawaan mesin prototipe; desain unggahan master PSD + pemetaan layer" action={
          <div className="flex w-full gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="min-w-0 flex-1">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Select value={type} onChange={(e) => setType(e.target.value as EventTemplate['templateType'])} className="min-w-0 flex-1">
              {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
          </div>
        } />
      </Card>

      <div className="grid gap-2 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-2">
          <Card dense>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700">Master Desain</p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => masterRef.current?.click()} disabled={busy || uploadingMaster}><FileUp size={14} /> Unggah Master PSD</Button>
                {!hideMasterTools && (
                  <>
                    <Button size="sm" variant="ghost" onClick={useSample} disabled={busy}><FileUp size={14} /> Master Bawaan</Button>
                    <Button size="sm" onClick={readLayers} disabled={busy || !draft.photopea?.assetKey}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUpFromLine size={14} />} Baca Layer</Button>
                  </>
                )}
              </div>
            </div>
            <input ref={masterRef} type="file" accept=".psd" hidden onChange={onUploadMasterFile} />
            {uploadFile && (
              <div className="mb-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
                <p className="text-xs font-semibold text-slate-700">Unggah master PSD baru</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{uploadFile.name} · {(uploadFile.size / 1024 / 1024).toFixed(1)} MB · layer sudah terbaca, siap diunggah ke situs.</p>
                <label className="mt-2 block">
                  <span className="text-[11px] font-semibold text-slate-600">Nama desain</span>
                  <Input className="mt-1 w-full" value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="mis. Biru Langit" />
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void confirmUploadMaster()} disabled={uploadingMaster || !uploadName.trim()}>{uploadingMaster ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} Unggah &amp; Pasang</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setUploadFile(null); setUploadName('') }} disabled={uploadingMaster}>Batal</Button>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-500">File PSD di-commit ke situs (lt2/app/public/templates/) dan tercatat sebagai opsi desain baru di template ini. Desain hasil upload di-generate lewat jalur mesin lama (master PSD + pemetaan layer).</p>
              </div>
            )}
            {deployPending && (
              <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-amber-800">Master {deployPending.file} sedang di-deploy ke situs (~2 menit). Di perangkat ini sudah bisa dipakai; perangkat lain menunggu deploy selesai.</p>
                <Button size="sm" variant="ghost" onClick={() => void checkDeploy()} disabled={checkingDeploy}>{checkingDeploy ? <Loader2 size={14} className="animate-spin" /> : null} Periksa deploy</Button>
              </div>
            )}
            {allDesigns.length > 1 && (
              <label className="mb-2 block">
                <span className="text-[11px] font-semibold text-slate-600">Pilih desain</span>
                <Select className="mt-1 w-full" value={activeDesign?.id ?? ''} onChange={(e) => void selectDesign(e.target.value)} disabled={busy}>
                  {visibleDesigns.map((d) => (
                    <option key={d.id} value={d.id}>{designLabelFor(d, draft.layoutConfig)}</option>
                  ))}
                </Select>
                <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">Dipilih sekali per event — pratinjau, uji & generate memakai desain ini.</span>
              </label>
            )}
            {isProtoActive || (type === 'PARTICIPANT_FRAME' && activeDesign?.custom) ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                {activeDesign?.custom ? (
                  <>
                    Master: <strong>{activeDesign.file}</strong> <span className="text-xs text-slate-500">(desain unggahan — jalur mesin lama)</span>
                    <p className="mt-1 text-xs text-slate-500">{draft.canvasWidth} × {draft.canvasHeight} px · {layers.length} layer</p>
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">Master hasil unggahan sudah di-commit ke situs (deploy Pages ~2 menit); di browser ini langsung bisa dipakai generate.</p>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] leading-relaxed text-slate-500">{type === 'WINNER_SINGLE_FRAME'
                      ? 'Mesin prototipe — poster dibuat dari kode (kanvas 1080×1350, foto arch, predikat melengkung, artwork dari master lama), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'
                      : isGridType(type)
                        ? 'Mesin prototipe — grid dibuat dari kode (kanvas 1080×1350, 20 sel foto, artwork dari master lama), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'
                        : isAwardType(type)
                          ? `Mesin prototipe — dibuat dari kode (kanvas ${AWARD_DEFS[type].width}×${AWARD_DEFS[type].height}, artwork dari master lama), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.`
                          : isBannerType(type)
                            ? 'Mesin prototipe — banner/slide dibuat dari kode (kanvas 1080×1350, artwork dari master lama, data event asli), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'
                        : 'Mesin prototipe — frame dibuat dari kode (kanvas 1254×1254, persegi, sama dengan template Pink), tanpa master PSD dan tanpa pemetaan token. Varian Maroon/Pink adalah definisi warna; font diatur per unit teks di bawah.'}</p>
                    <p className="mt-1 text-xs text-slate-500">{draft.canvasWidth} × {draft.canvasHeight} px · mesin baru</p>
                  </>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                {draft.photopea?.fileName ? <>Master: <strong>{draft.photopea.fileName}</strong></> : 'Belum ada master PSD. Unggah file PSD atau pasang Master Bawaan.'}
                <p className="mt-1 text-xs text-slate-500">{draft.canvasWidth} × {draft.canvasHeight} px · {layers.length} layer</p>
                {/* A2 (§B10): label jujur — master bawaan tersimpan di situs
                    dan bisa dipakai generate di perangkat mana pun; master
                    hasil upload (§B10) juga sudah di-commit ke situs
                    (deploy Pages ~2 menit), bukan hanya di browser ini. */}
                {draft.photopea?.assetKey && isBundledAssetKey(draft.photopea.assetKey) ? (
                  <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-800">Master bawaan tersimpan di situs — Admin di perangkat lain bisa langsung generate tanpa unggah.</p>
                ) : draft.photopea?.assetKey ? (
                  <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">Master hasil unggahan sudah di-commit ke situs (deploy Pages ~2 menit); di browser ini langsung bisa dipakai generate.</p>
                ) : null}
              </div>
            )}
            {status && <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-[11px] text-brand-800">{status}</p>}
            {!hideMasterTools && (
              <details className="group mt-2">
              <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-2 text-[11px] font-semibold text-brand-600 [&::-webkit-details-marker]:hidden">
                <span>Detail master & ukuran kanvas</span>
                <ChevronDown size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-2 space-y-2">
                {draft.photopea?.fileName === MASTER_PSD_FILE_NAME && (
                  <p className="rounded-lg bg-gold-50 px-3 py-2 text-[11px] leading-relaxed text-gold-800">
                    Master PSD v2 terpasang: desain ulang dari nol di grid presisi 1254×1254 (50 layer, 30 teks editable, tanpa latar poster lama, tidak ada teks bertabrakan). Token foto, nama, nomor, kategori, predikat, tema, usia, domisili &amp; biaya daftar terpetakan otomatis dan diisi data asli pendaftar; baris hadiah adalah teks statis di dalam PSD.
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-slate-500">Semua proses lokal di browser: layer dibaca dari file PSD, pratinjau & generate PNG dirender langsung dari layer PSD (tanpa Photopea, tanpa internet), dan PSD editable ditulis dari parse yang sama — jauh lebih cepat.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Lebar" type="number" value={draft.canvasWidth} onChange={(e) => setDraft({ ...draft, canvasWidth: Number(e.target.value) })} />
                  <Input label="Tinggi" type="number" value={draft.canvasHeight} onChange={(e) => setDraft({ ...draft, canvasHeight: Number(e.target.value) })} />
                </div>
                <Button variant="ghost" size="sm" className="w-full" onClick={() => { setDraft(newDraft(eventId, type)); setMapping({}); setLayers([]) }}><Trash2 size={14} /> Kosongkan</Button>
              </div>
              </details>
            )}
          </Card>

          <Card dense>
            <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-700"><Eye size={15} /> Pratinjau Langsung</p>
            <p className="mb-2 text-[10px] text-slate-500">{hideMasterTools ? 'Dari mesin prototipe (tanpa master PSD)' : draft.photopea?.assetKey ? 'Dari master PSD asli (desain unggahan)' : 'Frame generik (unggah PSD untuk pratinjau asli)'}</p>
            <label className="mb-2 block">
              <span className="text-[11px] font-semibold text-slate-600">Data pratinjau</span>
              <Select className="mt-1 w-full" value={previewRegId} onChange={(e) => setPreviewRegId(e.target.value)}>
                <option value="">Label contoh</option>
                {approvedRegs.map((r) => (
                  <option key={r.id} value={r.id}>{r.childFullName} — #{padNumber(r.participantNumber ?? 0)} ({r.category})</option>
                ))}
              </Select>
            </label>
            <p className="mb-2 text-[10px] leading-relaxed text-slate-500">Label contoh = teks generik; pilih peserta untuk melihat data aslinya. Pratinjau tampil besar di bawah — ketuk untuk membuka ukuran penuh.</p>
            {preview
              ? <><a href={preview} target="_blank" rel="noreferrer" title="Ketuk untuk memperbesar pratinjau"><img src={preview} alt="Pratinjau template — ketuk untuk memperbesar" className="mx-auto block max-h-[70vh] w-full max-w-xl cursor-zoom-in rounded-lg border border-slate-200 object-contain" /></a><p className="mt-1 text-center text-[10px] text-slate-400">Ketuk pratinjau untuk memperbesar</p></>
              : previewError
                ? (
                  <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-lg bg-rose-50 px-3 text-center">
                    <p className="text-[11px] leading-relaxed text-rose-700">{previewError}</p>
                    <Button size="sm" variant="ghost" onClick={() => { setPreviewError(''); setPreviewAttempt((a) => a + 1) }}>Coba lagi</Button>
                  </div>
                )
                : <div className="flex h-32 items-center justify-center text-xs text-slate-500">Menyiapkan pratinjau…</div>}
            {allDesigns.length > 1 && activeDesign && (
              <p className="mt-2 text-[11px] font-semibold text-slate-600">Desain: {activeDesignLabel}</p>
            )}
            {preview && previewError && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 px-2 py-1.5">
                <p className="min-w-0 flex-1 text-[11px] text-rose-700">{previewError}</p>
                <Button size="sm" variant="ghost" onClick={() => { setPreviewError(''); setPreviewAttempt((a) => a + 1) }}>Coba lagi</Button>
              </div>
            )}
            <div className="mt-2"><Badge tone="slate">{draft.canvasWidth} × {draft.canvasHeight}</Badge></div>
          </Card>
        </div>

        <div className="min-w-0 space-y-2">
          {!hideMasterTools && (
            <>
          <Fold title="Petakan Token → Layer" summary={`${mappedCount}/${tokenEntries.length} terpetakan`}>
            <div className="flex items-center justify-end">
              <button className="text-[11px] font-semibold text-brand-600 underline" onClick={() => setMapping(autoMap(layers))}>petakan otomatis</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tokenEntries.map((token) => (
                <span key={token.key} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${mapping[token.key] ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {mapping[token.key] ? `✓ ${token.label}` : `○ ${token.label}`}
                </span>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              {tokenEntries.map((token) => (
                <label key={token.key} className="block">
                  <span className="text-[11px] font-semibold text-slate-600">{token.key.startsWith('foto_') ? `Slot ${token.label}` : token.label}</span>
                  <Select className="mt-1 w-full" value={mapping[token.key] ?? ''} onChange={(e) => changeMap(token.key, e.target.value)}>
                    <option value="">— tidak dipakai —</option>
                    {layers.map((layer) => <option key={layer.name} value={layer.name}>{layer.name} · {layer.kind}{layer.text ? ` "${layer.text.slice(0, 14)}"` : ''}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          </Fold>

          <Fold title="Font per Layer Teks" summary={textLayers.length ? `${textLayers.length} layer teks` : 'Belum ada layer teks'}>
            <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap layer teks — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font asli PSD. Teks melengkung (arc) tetap memakai font master.</p>
            {textLayers.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">Belum ada layer teks yang dipetakan — petakan token ke layer dulu.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {textLayers.map(({ layer, psdFont }) => (
                  <label key={layer} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{layer}{psdFont ? ` · PSD: ${psdFont}` : ''}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[layer] ?? ''} onChange={(e) => setLayerFont(layer, e.target.value)}>
                      <option value="">{psdFont ? `Font PSD (${psdFont})` : 'Font PSD bawaan'}</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            )}
          </Fold>
            </>
          )}

          {type === 'WINNER_SINGLE_FRAME' && isProtoActive && (
            <Fold title="Font per Unit Teks" summary="4 unit teks">
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks poster — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (predikat: Cinzel; nama/judul: EB Garamond; subjudul: Montserrat).</p>
              <div className="mt-3 space-y-2">
                {([
                  ['nama_anak', 'Nama pemenang'],
                  ['predikat_juara', 'Predikat melengkung'],
                  ['judul', 'Judul Laksha Tuah'],
                  ['subjudul', 'Subjudul'],
                ] as const).map(([unit, label]) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{label}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {type === 'PARTICIPANT_FRAME' && (
            <Fold title="Font per Unit Teks" summary="5 unit teks">
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks frame — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (judul/pita: Playfair Display; nama/nomor/keterangan: Montserrat).</p>
              <div className="mt-3 space-y-2">
                {([
                  ['name', 'Nama peserta'],
                  ['sub', 'Nomor peserta'],
                  ['title', 'Judul'],
                  ['titleSub', 'Subjudul'],
                  ['bandText', 'Teks pita'],
                ] as const).map(([unit, label]) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{label}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {isAwardType(type) && isProtoActive && (
            <Fold title="Font per Unit Teks" summary={`${awardTextUnits(type).length} unit teks`}>
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (Cinzel/EB Garamond/Montserrat/Dancing Script).</p>
              <div className="mt-3 space-y-2">
                {awardTextUnits(type).map((unit) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{unit.replace(/_/g, ' ')}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {isGridType(type) && isProtoActive && (
            <Fold title="Font per Unit Teks" summary={`${gridTextUnits(type).length} unit teks`}>
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks grid — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (judul/label: Cinzel; tema: EB Garamond; subjudul: Montserrat).</p>
              <div className="mt-3 space-y-2">
                {gridTextUnits(type).map((unit) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{unit.replace(/_/g, ' ')}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {isBannerType(type) && isProtoActive && (
            <Fold title="Font per Unit Teks" summary={`${bannerTextUnits(type).length} unit teks`}>
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (Cinzel/EB Garamond/Montserrat/Dancing Script).</p>
              <div className="mt-3 space-y-2">
                {bannerTextUnits(type).map((unit) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{unit.replace(/_/g, ' ')}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          <div data-fokus="kelola-desain" /><Fold title="Kelola Desain" summary={`Aktif: ${activeDesignLabel}`}>
            <p className="text-[10px] leading-relaxed text-slate-500">Ganti nama tampilan atau sembunyikan varian desain kategori ini. Desain yang disembunyikan tidak muncul di pemilih desain, tapi file master-nya tetap tersimpan di situs dan bisa dipulihkan. Bila desain yang sedang aktif disembunyikan, desain aktif beralih otomatis ke desain default. Desain hasil upload bisa dihapus (file master-nya ikut dihapus dari situs bila tidak dipakai template lain); desain bawaan hanya bisa disembunyikan.</p>
            <div className="mt-3 space-y-2">
              {allDesigns.map((d) => {
                const hidden = draft.layoutConfig?.hiddenDesigns?.includes(d.id)
                const label = designLabelFor(d, draft.layoutConfig)
                const isActive = activeDesign?.id === d.id
                return (
                  <div key={d.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700">{label}</p>
                      {isActive && <Badge tone="green">Aktif</Badge>}
                      {d.custom && <Badge tone="amber">Upload</Badge>}
                      {hidden && <Badge tone="slate">Tersembunyi</Badge>}
                    </div>
                    {renameTarget === d.id ? (
                      <div className="mt-2 flex gap-2">
                        <Input className="min-w-0 flex-1" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} placeholder={d.name} />
                        <Button size="sm" onClick={() => void renameDesign(d.id)} disabled={busy}>Simpan</Button>
                        <Button size="sm" variant="ghost" onClick={() => setRenameTarget(null)}>Batal</Button>
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" variant="ghost" onClick={() => { setRenameTarget(d.id); setRenameValue(label) }} disabled={busy}>Ganti nama</Button>
                        {hidden
                          ? <Button size="sm" variant="ghost" onClick={() => void restoreDesign(d.id)} disabled={busy}>Pulihkan</Button>
                          : <Button size="sm" variant="ghost" onClick={() => void hideDesign(d.id)} disabled={busy || visibleDesigns.length <= 1}>Sembunyikan</Button>}
                        {d.custom && <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(d.id)} disabled={busy}><Trash2 size={14} /> Hapus</Button>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {allDesigns.length <= 1 && <p className="mt-2 text-[11px] text-slate-500">Kategori ini baru punya satu desain — varian baru nantinya muncul di sini.</p>}
            <ConfirmDialog
              open={deleteTarget !== null}
              title="Hapus desain?"
              message={deleteTarget ? `Desain "${designLabelFor(designById(type, deleteTarget, draft.layoutConfig) ?? { id: deleteTarget, name: deleteTarget, file: '' }, draft.layoutConfig)}" dihapus dari opsi template ini. File master-nya juga dihapus dari situs bila tidak dipakai template lain.` : ''}
              confirmLabel="Ya, hapus desain"
              danger
              onConfirm={() => { const id = deleteTarget; setDeleteTarget(null); if (id) void deleteDesign(id) }}
              onClose={() => setDeleteTarget(null)}
            />
          </Fold>

        </div>
      </div>

      {/* Ruang gulir di bawah konten (≥ tinggi bar aksi + safe-area):
          bar aksi menempel (sticky bottom-0) sehingga tanpa ruang ini
          bagian bawah konten terakhir — mis. bawah Pratinjau Langsung — tetap
          tertutup bar saat preview selesai dirender setelah scroll
          (placeholder h-32 tumbuh jadi gambar 224px). Dengan ruang ini,
          scroll mentok menempatkan konten terakhir jelas di atas bar. */}
      <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom,0px))]" />

      {/* Bar aksi menempel di bawah area konten: tombol utama selalu
          terjangkau tanpa scroll ke ujung halaman. Bar ini sticky di dalam
          <main> (tepat di atas nav bawah), bukan fixed di viewport, jadi
          tidak pernah menutupi nav; konten tetap bisa di-scroll sampai
          terlihat semua. */}
      <div data-testid="template-actionbar" className="sticky bottom-0 z-10 -mx-2.5 border-t border-[var(--line)] bg-white/95 px-2.5 py-2 shadow-[0_-4px_16px_rgba(94,20,46,0.08)] backdrop-blur md:-mx-6 md:px-6">
        <div className="flex gap-2">
          {/* Frame Peserta (mesin prototipe): tanpa master — tombol aktif
              selalu; 14 jenis lain tetap butuh master terpasang. */}
          <Button variant="ghost" onClick={save} disabled={!hideMasterTools && !draft.photopea?.assetKey}><Save size={16} /> Simpan Template</Button>
          <Button className="min-w-0 flex-1" onClick={testOne} disabled={busy || (!hideMasterTools && !draft.photopea?.assetKey)}><Eye size={14} /> Simpan, Uji & Unduh 1 Peserta</Button>
        </div>
      </div>
    </div>
  )
}
