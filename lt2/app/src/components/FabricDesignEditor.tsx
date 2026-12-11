import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fabric } from 'fabric'
import { Image as ImageIcon, Loader2, Minus, Move, Palette, Plus, RotateCcw, Type } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Input, Modal, useToast } from './ui'
import { PhotoImg } from './PhotoImg'
import {
  buildEditRow, clampPhotoFit, defaultPhotoFit, fitToPhotoRect, minZoomForFit,
  photoRectToFit, pinchZoom, registrationOfDesign, resolveEditDefaults,
  saveEditedDesign, FABRIC_HANDLE_SIZE, FABRIC_TOUCH_SIZE,
} from '../lib/designEdit'
import { effectiveTemplate, loadRenderSetup, renderRowPng, templateHasMaster } from '../lib/assetGenerator'
import { designById, designEngine, designLabelFor, designForTemplate, visibleDesignsForType } from '../assets/masterPsd'
import { getEvent, padNumber } from '../lib/utils'
import { fetchPhotoDataUrlTimed, PHOTO_LOAD_TIMEOUT_MS } from '../lib/gasPhoto'
import type { AppState, DesignEdit, EventTemplate, GeneratedDesign, PhotoFit, Registration } from '../types'
import { ProtoFrameEditor } from './ProtoFrameEditor'
import { ProtoPosterEditor } from './ProtoPosterEditor'
import { ProtoAwardEditor } from './ProtoAwardEditor'
import { isAwardType } from '../lib/protoEngine/awardDesign'
import { ProtoGridEditor } from './ProtoGridEditor'
import { isGridType } from '../lib/protoEngine/gridDesign'
import { ProtoBannerEditor } from './ProtoBannerEditor'
import { EditorRegMissing } from './EditorRegMissing'
import { isBannerType } from '../lib/protoEngine/bannerDesign'

interface FabricDesignEditorProps {
  /** Desain yang diedit; null = editor tertutup. */
  design: GeneratedDesign | null
  onClose: () => void
  /** Dipanggil setelah simpan berhasil (desain lama terganti). */
  onSaved?: () => void
}

/** Satu panel kontrol yang terbuka dalam satu waktu (tab bawah editor). */
type EditorTab = 'foto' | 'posisi' | 'varian' | 'teks'

/**
 * Router editor (Fase 1, 2026-12-10): Frame Peserta → mesin prototipe
 * (ProtoFrameEditor); Poster Pemenang bawaan → ProtoPosterEditor (Fase 2);
 * desain hasil upload → implementasi fusi lama di bawah.
 * §B10/D5: Frame Peserta memakai ProtoFrameEditor HANYA bila desain yang
 * diedit adalah desain bawaan (Maroon/Pink). Desain hasil upload master
 * PSD dibuka di editor lama — mesin prototipe tidak membaca master, jadi
 * membuka desain master di sana akan me-render ulang sebagai frame
 * prototipe saat disimpan. Props/perilaku luar tidak berubah.
 */
export function FabricDesignEditor(props: FabricDesignEditorProps) {
  const { state } = useStore()
  // Fase 2: Poster Pemenang desain bawaan → editor mesin prototipe;
  // desain hasil upload tetap editor lama (master + mapping).
  if (props.design?.templateType === 'WINNER_SINGLE_FRAME') {
    const event = getEvent(state.events, props.design.eventId)
    const template = effectiveTemplate(event, 'WINNER_SINGLE_FRAME')
    const editDefaults = resolveEditDefaults(state, props.design)
    const designId = editDefaults.designId ?? props.design.designId
    const design = designById('WINNER_SINGLE_FRAME', designId, template?.layoutConfig)
      ?? (template ? designForTemplate(template) : undefined)
    if (!design || designEngine(design) === 'proto') {
      return <ProtoPosterEditor {...props} />
    }
    return <FabricDesignEditorLegacy {...props} />
  }
  // Fase 3 Tahap A: E-Sertifikat + Stiker Piala desain bawaan → editor
  // mesin prototipe; desain hasil upload tetap editor lama.
  if (props.design && isAwardType(props.design.templateType)) {
    const type = props.design.templateType
    const event = getEvent(state.events, props.design.eventId)
    const template = effectiveTemplate(event, type)
    const editDefaults = resolveEditDefaults(state, props.design)
    const designId = editDefaults.designId ?? props.design.designId
    const design = designById(type, designId, template?.layoutConfig)
      ?? (template ? designForTemplate(template) : undefined)
    if (!design || designEngine(design) === 'proto') {
      return <ProtoAwardEditor {...props} />
    }
    return <FabricDesignEditorLegacy {...props} />
  }
  // Fase 3 Tahap B: Grid 20 desain bawaan → editor mesin prototipe;
  // desain hasil upload tetap editor lama (belum bisa diedit di sana —
  // editor legacy mengasumsikan satu pendaftaran).
  if (props.design && isGridType(props.design.templateType)) {
    const type = props.design.templateType
    const event = getEvent(state.events, props.design.eventId)
    const template = effectiveTemplate(event, type)
    const editDefaults = resolveEditDefaults(state, props.design)
    const designId = editDefaults.designId ?? props.design.designId
    const design = designById(type, designId, template?.layoutConfig)
      ?? (template ? designForTemplate(template) : undefined)
    if (!design || designEngine(design) === 'proto') {
      return <ProtoGridEditor {...props} />
    }
    return <FabricDesignEditorLegacy {...props} />
  }
  // Fase 3 Tahap C: banner/slide desain bawaan → editor mesin
  // prototipe; desain hasil upload tetap editor lama.
  if (props.design && isBannerType(props.design.templateType)) {
    const type = props.design.templateType
    const event = getEvent(state.events, props.design.eventId)
    const template = effectiveTemplate(event, type)
    const editDefaults = resolveEditDefaults(state, props.design)
    const designId = editDefaults.designId ?? props.design.designId
    const design = designById(type, designId, template?.layoutConfig)
      ?? (template ? designForTemplate(template) : undefined)
    if (!design || designEngine(design) === 'proto') {
      return <ProtoBannerEditor {...props} />
    }
    return <FabricDesignEditorLegacy {...props} />
  }
  if (props.design?.templateType === 'PARTICIPANT_FRAME') {
    const event = getEvent(state.events, props.design.eventId)
    const template = effectiveTemplate(event, 'PARTICIPANT_FRAME')
    const editDefaults = resolveEditDefaults(state, props.design)
    const designId = editDefaults.designId ?? props.design.designId
    const design = designById('PARTICIPANT_FRAME', designId, template?.layoutConfig)
      ?? (template ? designForTemplate(template) : undefined)
    if (!design || designEngine(design) === 'proto') {
      return <ProtoFrameEditor {...props} />
    }
    return <FabricDesignEditorLegacy {...props} />
  }
  return <FabricDesignEditorLegacy {...props} />
}

/**
 * Live-edit hasil generate — fusi Fabric + mesin PSD Laksha (v2).
 *
 * Membuka satu desain (Frame Peserta / Poster Pemenang) dengan pratinjau
 * yang diperbarui live saat diubah: pilih foto lain dari peserta yang
 * sama, geser + zoom foto, ganti varian desain (Maroon/Pink), dan override
 * teks nama/nomor. Simpan me-render penuh lewat jalur generate yang sama
 * (PNG + PSD dari master PSD) dan mengganti desain lama — tanpa
 * auto-download.
 *
 * Fabric HANYA lapisan interaksi: pratinjau mesin Laksha tetap yang
 * tampil; di atasnya ada kanvas Fabric transparan dengan satu rect
 * seleksi = kotak foto terpasang (handle sudut besar, geser + skala
 * sudut). Gestur Fabric dipetakan kembali ke PhotoFit
 * (fitToPhotoRect/photoRectToFit); teks tetap di panel Teks (teks
 * melengkung/arc dan font milik mesin). Pinch dua jari ditangani
 * sendiri (intercept touch capture) karena Fabric 5 tidak punya pinch.
 * Zoom boleh di bawah 100% sampai foto terlihat utuh (lantai
 * minZoomForFit dari ukuran asli foto + kotak foto).
 */
function FabricDesignEditorLegacy({ design, onClose, onSaved }: FabricDesignEditorProps) {
  const { state, saveGeneratedDesign, gasRefreshing } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<DesignEdit>(() => (design ? resolveEditDefaults(state, design) : {}))
  const [reg, setReg] = useState<Registration | null>(null)
  /** Foto yang sedang dimuat (per photoId) — pemilih foto menandainya. */
  const [loadingIds, setLoadingIds] = useState<ReadonlySet<string>>(new Set())
  /** Foto yang gagal dimuat / timeout (per photoId) — bisa dicoba lagi. */
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set())
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewNonce, setPreviewNonce] = useState(0)
  const [saving, setSaving] = useState(false)
  /** Panel kontrol yang sedang terbuka (satu dalam satu waktu). */
  const [tab, setTab] = useState<EditorTab>('posisi')
  const previewBoxRef = useRef<HTMLDivElement | null>(null)
  const fabricCanvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Kanvas + rect seleksi Fabric (null bila pratinjau belum tampil). */
  const fabricRef = useRef<fabric.Canvas | null>(null)
  const fabricRectRef = useRef<fabric.Rect | null>(null)
  /** Gestur Fabric sedang berjalan — sync rect dari fit ditahan selama itu. */
  const fabricGestureRef = useRef(false)
  /** Jari sentuh yang sedang di pratinjau (identifier → posisi layar). */
  const pinchPointersRef = useRef(new Map<number, { x: number; y: number }>())
  /** Pinch dua jari yang sedang berjalan (jarak awal + zoom awal). */
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null)
  /** Sesi sentuh ini pernah pinch — gerakan jari sisa ditelan sampai semua jari diangkat. */
  const pinchedRef = useRef(false)
  /** Ukuran asli foto yang sedang dipakai (untuk lantai zoom). */
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null)
  /** Kotak foto efektif dari master (untuk lantai zoom + pemetaan Fabric). */
  const [photoBox, setPhotoBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const designId = design?.id
  const ownerId = design ? registrationOfDesign(state, design)?.id : undefined
  const [retryNonce, setRetryNonce] = useState(0)

  const aliveRef = useRef(true)
  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  /**
   * Muat satu foto (batas waktu PHOTO_LOAD_TIMEOUT_MS) lalu gabungkan
   * hasilnya ke reg. Gagal/timeout → foto dicatat di failedIds dan bisa
   * dicoba lagi; editor TIDAK menunggu foto ini.
   */
  const loadPhoto = useCallback(async (photoId: string, alive: () => boolean): Promise<boolean> => {
    if (!photoId) return false
    setLoadingIds((prev) => new Set(prev).add(photoId))
    const url = await fetchPhotoDataUrlTimed(photoId, PHOTO_LOAD_TIMEOUT_MS)
    if (!alive()) return false
    setLoadingIds((prev) => { const next = new Set(prev); next.delete(photoId); return next })
    if (url) {
      setFailedIds((prev) => { const next = new Set(prev); next.delete(photoId); return next })
      setReg((prev) => (prev ? { ...prev, photos: prev.photos.map((p) => (p.id === photoId ? { ...p, rawPhotoUrl: url } : p)) } : prev))
      return true
    }
    setFailedIds((prev) => new Set(prev).add(photoId))
    return false
  }, [])

  // Buka desain baru: muat penyesuaian tersimpan + foto secara PROGRESIF.
  // Dulu: resolveRegistrationPhotos menunggu SEMUA foto selesai — dengan
  // koneksi lambat dan peserta 10 foto, editor "stuck" di "Memuat foto
  // peserta…" bermenit-menit padahal pratinjau hanya butuh SATU foto.
  // Kini: foto utama (foto yang dipakai desain) dimuat dulu agar pratinjau
  // cepat tampil; foto lain menyusul di latar belakang, masing-masing
  // dengan batas waktu sendiri. Pendaftaran langsung di-set (foto belum
  // ter-resolve) supaya kerangka editor tampil sejak awal.
  useEffect(() => {
    if (!design) return
    const initialEdit = resolveEditDefaults(state, design)
    setEdit(initialEdit)
    setPreviewUrl(null)
    setPreviewError(null)
    setPreviewNonce(0)
    setLoadingIds(new Set())
    setFailedIds(new Set())
    setTab('posisi')
    pinchPointersRef.current.clear()
    pinchRef.current = null
    pinchedRef.current = false
    fabricGestureRef.current = false
    setPhotoSize(null)
    setPhotoBox(null)
    const owner = registrationOfDesign(state, design)
    if (!owner) { setReg(null); return }
    setReg(owner)
    const needsLoad = (id: string | undefined) => !!id && !owner.photos.find((p) => p.id === id)?.rawPhotoUrl
    const primaryId = initialEdit.photoId ?? owner.photos[0]?.id
    let cancelled = false
    const alive = () => !cancelled && aliveRef.current
    void (async () => {
      // Fase 1: foto utama dulu (pratinjau bergantung padanya).
      if (needsLoad(primaryId)) await loadPhoto(primaryId!, alive)
      if (!alive()) return
      // Fase 2: foto lain di latar belakang (hanya untuk pemilih foto).
      await Promise.all(
        owner.photos
          .filter((p) => p.id !== primaryId && !p.rawPhotoUrl)
          .map((p) => loadPhoto(p.id, alive)),
      )
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, ownerId, retryNonce])

  const event = design ? getEvent(state.events, design.eventId) : undefined
  const template = useMemo(
    () => (design ? effectiveTemplate(event, design.templateType) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, design?.templateType],
  )
  // Template dengan varian pilihan editor (tanpa mengubah desain aktif event).
  // Bandingkan dengan desain AKTIF baris template (designForTemplate),
  // bukan dengan designId desain yang diedit: desain Pink tersimpan punya
  // designId 'pink' sementara desain aktif event tetap Maroon — memakai
  // design.designId sebagai pembanding membuat override tidak diterapkan
  // saat editor dibuka ulang, dan pratinjau merender master Maroon.
  const templateForEdit: EventTemplate | undefined = useMemo(() => {
    if (!template || !design) return template
    if (!edit.designId || edit.designId === designForTemplate(template)?.id) return template
    return { ...template, layoutConfig: { ...template.layoutConfig, designId: edit.designId } }
  }, [template, edit.designId, design?.designId])

  const resolvedState: AppState | null = useMemo(() => {
    if (!design || !reg) return null
    return { ...state, registrations: state.registrations.map((r) => (r.id === reg.id ? reg : r)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, reg])

  /**
   * Lantai zoom: zoom terendah di mana seluruh foto terlihat utuh di dalam
   * kotak foto (contain-fit relatif terhadap cover-fit). Foto persegi di
   * kotak persegi → 1; foto lanskap di kotak potret → jauh di bawah 1.
   * Tanpa ukuran foto / kotak foto, lantai kembali ke 1 (perilaku lama).
   */
  const minZoom = useMemo(
    () => (photoSize && photoBox ? minZoomForFit(photoSize.width, photoSize.height, photoBox) : 1),
    [photoSize, photoBox],
  )
  /** Nilai terbaru untuk handler Fabric/pinch (didaftarkan sekali). */
  const fitRef = useRef<PhotoFit>(defaultPhotoFit())
  const minZoomRef = useRef(1)
  const syncRef = useRef<{ photoBox: typeof photoBox; photoSize: typeof photoSize; minZoom: number }>({
    photoBox: null, photoSize: null, minZoom: 1,
  })
  useEffect(() => {
    fitRef.current = edit.photoFit ?? defaultPhotoFit()
    minZoomRef.current = minZoom
    syncRef.current = { photoBox, photoSize, minZoom }
  })

  const row = useMemo(() => {
    if (!design || !resolvedState) return null
    return buildEditRow(resolvedState, design, edit, minZoom)
  }, [design, resolvedState, edit, minZoom])

  /**
   * Status foto yang sedang dipakai (dipilih di editor): pratinjau hanya
   * butuh foto ini. Bila foto yang dipilih tidak ada lagi, pakai foto
   * pertama (sama seperti fallback buildEditRow).
   */
  const selectedPhoto = useMemo(() => {
    if (!reg) return undefined
    return reg.photos.find((p) => p.id === edit.photoId) ?? reg.photos[0]
  }, [reg, edit.photoId])
  const selectedReady = !!selectedPhoto?.rawPhotoUrl
  const selectedFailed = !!selectedPhoto && !selectedReady && failedIds.has(selectedPhoto.id)
  const selectedLoading = !!reg && reg.photos.length > 0 && !selectedReady && !selectedFailed

  // Ukuran asli foto yang sedang dipakai — sumber lantai zoom. Di test,
  // stub Image onload sinkron dengan width 600 / height 750.
  useEffect(() => {
    const url = selectedPhoto?.rawPhotoUrl
    if (!url) { setPhotoSize(null); return }
    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (!cancelled) setPhotoSize({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height })
    }
    img.onerror = () => { if (!cancelled) setPhotoSize(null) }
    img.src = url
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPhoto?.rawPhotoUrl])

  // Bila lantai zoom naik (ganti foto), zoom yang tersimpan di bawah
  // lantai ikut naik — kalau tidak, slider menampilkan nilai yang tidak
  // bisa dirender.
  useEffect(() => {
    setEdit((prev) => {
      const f = prev.photoFit ?? defaultPhotoFit()
      const next = clampPhotoFit(f, minZoom)
      return next.zoom === f.zoom && next.dx === f.dx && next.dy === f.dy ? prev : { ...prev, photoFit: next }
    })
  }, [minZoom])

  /** Coba lagi memuat foto yang sedang dipakai (tombol saat foto gagal). */
  const retryPhoto = (photoId?: string) => {
    const id = photoId ?? edit.photoId ?? reg?.photos[0]?.id
    if (id) void loadPhoto(id, () => aliveRef.current)
  }

  // Pratinjau live: render ulang (debounce) setiap penyesuaian berubah.
  useEffect(() => {
    if (!design || !row || !templateForEdit) return
    setPreviewBusy(true)
    setPreviewError(null)
    const t = setTimeout(() => {
      let cancelled = false
      void (async () => {
        try {
          const setup = await loadRenderSetup(templateForEdit)
          if (cancelled) return
          setPhotoBox(setup.photoBox ?? null)
          const detail = await renderRowPng(setup, templateForEdit, row)
          if (cancelled) return
          setPreviewUrl(detail.dataUrl)
        } catch (e) {
          if (cancelled) return
          setPreviewError(e instanceof Error ? e.message : 'Pratinjau gagal dibuat.')
        } finally {
          if (!cancelled) setPreviewBusy(false)
        }
      })()
      return () => { cancelled = true }
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, row, templateForEdit, previewNonce])

  // Nilai turunan di bawah ini harus aman saat design=null (editor
  // tertutup): parent selalu me-render komponen ini tanpa kondisional,
  // jadi semua hook di atas dan di bawah harus jalan di setiap render.
  const liveDesign = design ? ((state.generatedDesigns ?? []).find((d) => d.id === design.id) ?? design) : null
  const psdPending = liveDesign?.psdStatus === 'pending'
  // Desain bawaan award dirutekan ke ProtoAwardEditor di atas; yang
  // sampai ke editor legacy ini desain upload Owner — tetap bisa diedit
  // di sini (master + mapping), bukan pesan "belum bisa diedit".
  const editableType = design?.templateType === 'PARTICIPANT_FRAME' || design?.templateType === 'WINNER_SINGLE_FRAME'
    || (!!design && isAwardType(design.templateType))
    || (!!design && isBannerType(design.templateType))
  // Sertifikat boleh tanpa foto (Fase 3) — gerbang foto di bawah hanya
  // untuk tipe yang fotonya wajib.
  const photoRequired = design?.templateType !== 'E_CERTIFICATE' && !(design && isBannerType(design.templateType))
  const fit = edit.photoFit ?? defaultPhotoFit()
  const setFit = (patch: Partial<PhotoFit>) =>
    setEdit((prev) => ({ ...prev, photoFit: clampPhotoFit({ ...(prev.photoFit ?? defaultPhotoFit()), ...patch }, minZoomRef.current) }))
  const designs = template && design ? visibleDesignsForType(design.templateType, template.layoutConfig) : []
  // Nilai nama/nomor: dari baris render bila sudah ada; sebelum foto utama
  // siap, pakai data pendaftaran (nilainya sama — baris juga dari sana).
  const nameValue = edit.textOverrides?.nama_anak ?? row?.values['nama_anak'] ?? reg?.childFullName ?? ''
  const numberValue = edit.textOverrides?.nomor_peserta ?? row?.values['nomor_peserta'] ?? (reg?.participantNumber ? `#${padNumber(reg.participantNumber)}` : '')
  const setTextOverride = (key: 'nama_anak' | 'nomor_peserta', value: string) => {
    setEdit((prev) => {
      const next = { ...(prev.textOverrides ?? {}) }
      if (value.trim() === '') delete next[key]
      else next[key] = value
      return { ...prev, textOverrides: next }
    })
  }

  // Tab yang tersedia untuk desain ini: Foto hanya bila peserta punya
  // lebih dari satu foto; Varian hanya bila ada pilihan desain.
  const tabs: { id: EditorTab; label: string; icon: typeof ImageIcon }[] = [
    ...(reg && reg.photos.length > 1 ? [{ id: 'foto' as const, label: 'Foto', icon: ImageIcon }] : []),
    { id: 'posisi' as const, label: 'Posisi', icon: Move },
    ...(designs.length > 1 ? [{ id: 'varian' as const, label: 'Varian', icon: Palette }] : []),
    { id: 'teks' as const, label: 'Teks', icon: Type },
  ]
  // Tab aktif harus selalu salah satu tab yang tersedia (mis. desain
  // berganti saat tab lama tidak ada) — jatuh ke Posisi.
  const activeTab: EditorTab = tabs.some((t) => t.id === tab) ? tab : 'posisi'
  // Panel selain Foto nonaktif sampai pratinjau siap (foto utama termuat);
  // panel Foto tetap aktif walau pratinjau belum siap (pemilih foto).
  const panelDisabled = !row

  /**
   * Rect gambar yang benar-benar tampil di pratinjau (object-contain bisa
   * memberi ruang kosong di wadah — rect elemen img TIDAK sama dengan
   * gambar). Dihitung dari wadah + aspek kanvas template. `scale` =
   * lebar tampil : lebar kanvas desain; offset relatif terhadap wadah
   * (koordinat kanvas Fabric, yang menutupi wadah penuh).
   */
  const previewImageRect = useCallback(() => {
    const boxEl = previewBoxRef.current
    const tpl = templateForEdit
    if (!boxEl || !tpl) return null
    const rect = boxEl.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const scale = Math.min(rect.width / tpl.canvasWidth, rect.height / tpl.canvasHeight)
    const w = tpl.canvasWidth * scale
    const h = tpl.canvasHeight * scale
    return { left: rect.left, top: rect.top, width: w, height: h, scale, offsetX: (rect.width - w) / 2, offsetY: (rect.height - h) / 2 }
  }, [templateForEdit])

  /** Posisikan rect Fabric dari PhotoFit saat ini (tanpa mengubah fit). */
  const syncRectFromFit = useCallback(() => {
    const canvas = fabricRef.current
    const rect = fabricRectRef.current
    if (!canvas || !rect) return
    const { photoBox: box, photoSize: size } = syncRef.current
    const imgRect = previewImageRect()
    if (!box || !size || !imgRect) return
    const disp = fitToPhotoRect(fitRef.current, size.width, size.height, box, imgRect.scale, { x: imgRect.offsetX, y: imgRect.offsetY })
    rect.set({ left: disp.left, top: disp.top, width: disp.width, height: disp.height, scaleX: 1, scaleY: 1 })
    rect.setCoords()
    canvas.requestRenderAll()
  }, [previewImageRect])

  // Kanvas Fabric di atas pratinjau: satu rect seleksi = kotak foto
  // terpasang. Dibuat saat pratinjau pertama tampil; dihancurkan saat
  // pratinjau hilang (ganti desain / tutup editor).
  useEffect(() => {
    const canvasEl = fabricCanvasRef.current
    const boxEl = previewBoxRef.current
    if (!previewUrl || !canvasEl || !boxEl) return
    const canvas = new fabric.Canvas(canvasEl, {
      selection: false,
      hoverCursor: 'move',
      moveCursor: 'move',
      preserveObjectStacking: true,
    })
    fabricRef.current = canvas
    const rect = new fabric.Rect({
      left: 0, top: 0, width: 10, height: 10,
      fill: 'rgba(124, 29, 62, 0.08)',
      stroke: '#BD8A24',
      strokeWidth: 2,
      strokeDashArray: [6, 4],
      selectable: true,
      hasControls: true,
      hasBorders: true,
      lockRotation: true,
      lockUniScaling: true,
      lockSkewingX: true,
      lockSkewingY: true,
      cornerSize: FABRIC_HANDLE_SIZE,
      transparentCorners: false,
      cornerColor: '#BD8A24',
      cornerStrokeColor: '#7C1D3E',
      borderColor: '#BD8A24',
      borderOpacityWhenMoving: 0.9,
      cornerStyle: 'circle',
      padding: 0,
      minScaleLimit: 0.1,
    })
    fabricRectRef.current = rect
    // Area sentuh handle: didukung runtime Fabric 5, tapi tidak ada di
    // @types/fabric 5.3.11 (IRectOptions) — di-set langsung, bukan di opsi.
    ;(rect as unknown as { touchCornerSize: number }).touchCornerSize = FABRIC_TOUCH_SIZE
    canvas.add(rect)
    canvas.setActiveObject(rect)
    const applyRectToFit = (target: fabric.Object) => {
      const { photoBox: box, photoSize: size, minZoom: floor } = syncRef.current
      const imgRect = previewImageRect()
      if (!box || !size || !imgRect) return
      const r = {
        left: target.left ?? 0,
        top: target.top ?? 0,
        width: (target.width ?? 0) * (target.scaleX ?? 1),
        height: (target.height ?? 0) * (target.scaleY ?? 1),
      }
      const next = photoRectToFit(r, size.width, size.height, box, imgRect.scale, { x: imgRect.offsetX, y: imgRect.offsetY }, floor)
      setEdit((prev) => ({ ...prev, photoFit: next }))
    }
    const onMoving = (e: fabric.IEvent) => {
      fabricGestureRef.current = true
      if (e.target) applyRectToFit(e.target)
    }
    const onModified = () => {
      fabricGestureRef.current = false
      syncRectFromFit()
    }
    canvas.on('object:moving', onMoving)
    canvas.on('object:scaling', onMoving)
    canvas.on('object:modified', onModified)
    canvas.on('selection:cleared', () => { fabricGestureRef.current = false })
    const resize = () => {
      const el = previewBoxRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const w = Math.max(1, Math.round(r.width))
      const h = Math.max(1, Math.round(r.height))
      if (canvas.getWidth() !== w || canvas.getHeight() !== h) canvas.setDimensions({ width: w, height: h })
    }
    resize()
    syncRectFromFit()
    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => { resize(); syncRectFromFit() })
      observer.observe(boxEl)
    }
    return () => {
      observer?.disconnect()
      canvas.dispose()
      fabricRef.current = null
      fabricRectRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewUrl])

  // Sync rect dari fit saat fit/lantai/foto berubah di luar gestur Fabric
  // (slider, tombol -/+, ganti foto/varian, reset).
  useEffect(() => {
    if (fabricGestureRef.current) return
    syncRectFromFit()
  }, [previewUrl, fit, minZoom, photoSize, photoBox, syncRectFromFit])

  /**
   * Pinch dua jari (custom — Fabric 5 tidak punya pinch). Intercept
   * touchstart/touchmove fase capture di wadah pratinjau: Fabric 5
   * mendengar touchstart di kanvas atas dan touchmove di document, jadi
   * stopPropagation di capture wadah memblokir keduanya. Selama pinch
   * (dan sampai semua jari diangkat sesudahnya) gerakan ditelan supaya
   * Fabric tidak melanjutkan drag lama dengan posisi basi (rect lompat).
   * Satu jari = Fabric penuh (geser + skala sudut).
   */
  useEffect(() => {
    const el = previewBoxRef.current
    if (!previewUrl || !el || typeof el.addEventListener !== 'function') return
    const track = (t: Touch) => ({ x: t.clientX, y: t.clientY })
    const onTouchStart = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) pinchPointersRef.current.set(t.identifier, track(t))
      if (pinchPointersRef.current.size === 2) {
        e.stopPropagation()
        const [a, b] = [...pinchPointersRef.current.values()]
        pinchRef.current = { startDist: Math.hypot(a.x - b.x, a.y - b.y), startZoom: fitRef.current.zoom }
        pinchedRef.current = true
        fabricRef.current?.discardActiveObject()
        fabricRef.current?.requestRenderAll()
      }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (pinchPointersRef.current.size === 0) return
      for (const t of Array.from(e.changedTouches)) {
        if (pinchPointersRef.current.has(t.identifier)) pinchPointersRef.current.set(t.identifier, track(t))
      }
      if (pinchPointersRef.current.size === 2 || pinchedRef.current) {
        e.stopPropagation()
        if (typeof e.preventDefault === 'function') e.preventDefault()
      }
      const pinch = pinchRef.current
      if (pinch && pinchPointersRef.current.size === 2) {
        const [a, b] = [...pinchPointersRef.current.values()]
        setFit({ zoom: pinchZoom(pinch.startZoom, pinch.startDist, Math.hypot(a.x - b.x, a.y - b.y), minZoomRef.current) })
      }
    }
    const onTouchEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) pinchPointersRef.current.delete(t.identifier)
      if (pinchPointersRef.current.size < 2) pinchRef.current = null
      if (pinchPointersRef.current.size === 0) pinchedRef.current = false
    }
    el.addEventListener('touchstart', onTouchStart, true)
    el.addEventListener('touchmove', onTouchMove, true)
    el.addEventListener('touchend', onTouchEnd, true)
    el.addEventListener('touchcancel', onTouchEnd, true)
    return () => {
      el.removeEventListener('touchstart', onTouchStart, true)
      el.removeEventListener('touchmove', onTouchMove, true)
      el.removeEventListener('touchend', onTouchEnd, true)
      el.removeEventListener('touchcancel', onTouchEnd, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewUrl])

  const save = async () => {
    if (!design || saving || psdPending) return
    setSaving(true)
    try {
      const res = await saveEditedDesign(state, design, edit, {
        saveDesign: saveGeneratedDesign,
        actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
      }, minZoom)
      if (res.ok) {
        toast('Hasil edit tersimpan.')
        onSaved?.()
        onClose()
      } else {
        toast(res.message, 'error')
      }
    } catch {
      toast('Gagal menyimpan hasil edit.', 'error')
    } finally {
      setSaving(false)
    }
  }

  // Early return HARUS di sini, setelah SEMUA hook — bukan di atas.
  // Regresi 2026-12-09: return sebelum 5 hook di bawah (2 useCallback +
  // 3 useEffect) membuat jumlah hook berubah saat design null → terisi,
  // React #310 melempar dan seluruh app crash saat user klik Edit.
  if (!design) return null

  return (
    <Modal open onClose={onClose} title={`Edit — ${design.title}`} fullScreen>
      {!editableType && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Jenis aset ini belum bisa diedit — live-edit hanya untuk Frame Peserta, Poster Pemenang, E-Sertifikat, Stiker Piala, dan Grid 20 desain bawaan (Grid 20 desain upload belum bisa diedit).</p>
      )}
      {editableType && !template && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Template tidak tersedia — pasang master di halaman Template dulu.</p>
      )}
      {editableType && template && !templateHasMaster(template) && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Master template belum terpasang — pasang master di halaman Template dulu.</p>
      )}
      {editableType && template && !reg && (
        <EditorRegMissing refreshing={gasRefreshing} onRetry={() => setRetryNonce((n) => n + 1)} />
      )}
      {editableType && template && reg && photoRequired && reg.photos.length === 0 && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — peserta ini tidak punya foto.</p>
      )}
      {editableType && template && reg && (selectedReady || !photoRequired) && !row && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — pendaftaran atau foto aslinya tidak ditemukan (mungkin sudah dihapus).</p>
      )}
      {editableType && template && reg && (!photoRequired || reg.photos.length > 0) && (row || (photoRequired && !selectedReady)) && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Foto utama gagal: pesan jelas + tombol coba-lagi (bukan loading tanpa akhir). */}
          {selectedFailed && (
            <p className="shrink-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
              Foto utama gagal dimuat — mungkin koneksi lambat atau foto tidak tersedia.{' '}
              <button type="button" className="font-semibold underline" onClick={() => retryPhoto()}>Coba lagi</button>
            </p>
          )}
          {/* Pratinjau live — rect Fabric di atasnya: seret kotak untuk
              menggeser foto, tarik sudutnya untuk mengubah ukuran, cubit
              dua jari untuk zoom. */}
          <div
            ref={previewBoxRef}
            className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            style={{ touchAction: 'none' }}
          >
            {previewUrl ? (
              <>
                <img src={previewUrl} alt={`Pratinjau ${design.title}`} className="h-full w-full object-contain" draggable={false} />
                {/* Lapisan interaksi Fabric (transparan, di atas pratinjau).
                    Wadah absolut sendiri supaya React tidak pernah
                    menyentuh DOM yang diolah Fabric di dalamnya. */}
                <div className="absolute inset-0">
                  <canvas ref={fabricCanvasRef} aria-label="Lapisan edit foto" />
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-400">
                {selectedLoading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Memuat foto… (koneksi lambat, mohon tunggu)</span>
                  </>
                ) : selectedFailed ? (
                  <>
                    <span>Foto utama gagal dimuat.</span>
                    <button type="button" className="font-semibold text-brand-600 underline" onClick={() => retryPhoto()}>Coba lagi</button>
                  </>
                ) : previewBusy ? (
                  'Membuat pratinjau…'
                ) : (
                  previewError ?? 'Pratinjau belum tersedia.'
                )}
              </div>
            )}
            {previewBusy && previewUrl && (
              <div className="absolute right-2 top-2 rounded-full bg-white/85 px-2 py-1 text-[11px] font-semibold text-slate-600">Memperbarui…</div>
            )}
          </div>
          {previewError && (
            <p className="shrink-0 text-xs text-rose-600">
              {previewError}{' '}
              <button type="button" className="font-semibold underline" onClick={() => setPreviewNonce((n) => n + 1)}>Coba lagi</button>
            </p>
          )}

          {/* Bar tab: satu panel terbuka dalam satu waktu. */}
          <div role="tablist" aria-label="Panel edit" className="grid shrink-0 gap-1 rounded-xl bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold transition ${activeTab === t.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                <t.icon size={17} /> {t.label}
              </button>
            ))}
          </div>

          {/* Panel aktif saja yang dirender — kontrol lain tidak tampil. */}
          <div className="max-h-[30dvh] shrink-0 overflow-y-auto overscroll-contain">

            {activeTab === 'foto' && (
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">Foto peserta</p>
                <div className="flex flex-wrap gap-2">
                  {reg.photos.map((p) => {
                    const resolved = !!p.rawPhotoUrl
                    const failed = failedIds.has(p.id)
                    const loading = loadingIds.has(p.id)
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          if (resolved) setEdit((prev) => ({ ...prev, photoId: p.id }))
                          else retryPhoto(p.id)
                        }}
                        className={`overflow-hidden rounded-lg border-2 ${edit.photoId === p.id ? 'border-brand-500' : 'border-transparent'} ${resolved ? '' : 'opacity-80'}`}
                        title={resolved ? `Foto ${p.photoIndex}` : failed ? `Foto ${p.photoIndex} gagal dimuat — ketuk untuk coba lagi` : `Foto ${p.photoIndex} masih dimuat…`}
                      >
                        {resolved ? (
                          <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-16 w-14 object-cover" eager />
                        ) : (
                          <span className="flex h-16 w-14 flex-col items-center justify-center bg-slate-100 text-[10px] font-medium text-slate-500">
                            {loading ? 'Memuat…' : failed ? 'Gagal' : 'Memuat…'}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {activeTab === 'posisi' && (
              <div className={panelDisabled ? 'pointer-events-none opacity-50' : undefined} aria-disabled={panelDisabled}>
                <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-600">Posisi foto</p>
                  <p className="text-[11px] text-slate-400">Seret kotak foto di pratinjau untuk menggeser, tarik sudutnya untuk mengubah ukuran, atau cubit dua jari untuk zoom. Pratinjau diperbarui otomatis setiap perubahan.</p>
                  <label className="block text-xs text-slate-600">
                    Geser kiri–kanan: {Math.round(fit.dx * 100)}%
                    <input type="range" min={-50} max={50} value={Math.round(fit.dx * 100)} onChange={(e) => setFit({ dx: Number(e.target.value) / 100 })} className="mt-1 h-8 w-full" />
                  </label>
                  <label className="block text-xs text-slate-600">
                    Geser atas–bawah: {Math.round(fit.dy * 100)}%
                    <input type="range" min={-50} max={50} value={Math.round(fit.dy * 100)} onChange={(e) => setFit({ dy: Number(e.target.value) / 100 })} className="mt-1 h-8 w-full" />
                  </label>
                  <div className="text-xs text-slate-600">
                    <div className="flex items-center justify-between gap-2">
                      <span>Zoom: {Math.round(fit.zoom * 100)}%</span>
                      <span className="flex gap-1">
                        <Button
                          size="sm" variant="ghost" type="button" aria-label="Perkecil foto"
                          disabled={fit.zoom <= minZoom + 0.001}
                          onClick={() => setFit({ zoom: fit.zoom - 0.1 })}
                          className="min-h-11 min-w-11 px-2"
                        >
                          <Minus size={16} />
                        </Button>
                        <Button
                          size="sm" variant="ghost" type="button" aria-label="Perbesar foto"
                          disabled={fit.zoom >= 3}
                          onClick={() => setFit({ zoom: fit.zoom + 0.1 })}
                          className="min-h-11 min-w-11 px-2"
                        >
                          <Plus size={16} />
                        </Button>
                      </span>
                    </div>
                    <input type="range" min={Math.round(minZoom * 100)} max={300} value={Math.round(fit.zoom * 100)} onChange={(e) => setFit({ zoom: Number(e.target.value) / 100 })} className="mt-1 h-8 w-full" aria-label="Zoom foto" />
                    {minZoom < 1 && fit.zoom <= minZoom + 0.001 && (
                      <span className="text-[11px] text-slate-400">Sudah paling kecil — seluruh foto terlihat utuh.</span>
                    )}
                  </div>
                </div>
              </div>
            )}
            {activeTab === 'varian' && (
              <div className={panelDisabled ? 'pointer-events-none opacity-50' : undefined} aria-disabled={panelDisabled}>
                <p className="mb-2 text-xs font-semibold text-slate-600">Varian desain</p>
                <div className="flex flex-wrap gap-2">
                  {designs.map((d) => (
                    <Button
                      key={d.id}
                      size="sm"
                      variant={(edit.designId ?? design.designId) === d.id ? 'primary' : 'ghost'}
                      onClick={() => setEdit((prev) => ({ ...prev, designId: d.id }))}
                      className="min-h-11 px-4"
                    >
                      {designLabelFor(d, template.layoutConfig)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {activeTab === 'teks' && (
              <div className={panelDisabled ? 'pointer-events-none opacity-50' : undefined} aria-disabled={panelDisabled}>
                <div className="flex flex-col gap-3">
                  <Input label="Nama anak" value={nameValue} onChange={(e) => setTextOverride('nama_anak', e.target.value)} className="min-h-11" />
                  <Input label="Nomor peserta" value={numberValue} onChange={(e) => setTextOverride('nomor_peserta', e.target.value)} className="min-h-11" />
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <Button size="sm" variant="ghost" disabled={!row} onClick={() => setEdit(resolveEditDefaults(state, design))}>
              <RotateCcw size={14} /> Reset perubahan
            </Button>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>Batal</Button>
              <Button
                size="sm"
                onClick={() => void save()}
                disabled={saving || psdPending || !previewUrl}
                title={psdPending ? 'Menunggu PSD selesai dibuat…' : undefined}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : null} {saving ? 'Menyimpan…' : 'Simpan'}
              </Button>
            </div>
          </div>
          {psdPending && (
            <p className="shrink-0 text-[11px] text-amber-700">Menunggu PSD hasil generate selesai dibuat sebelum menyimpan edit…</p>
          )}
        </div>
      )}
    </Modal>
  )
}
