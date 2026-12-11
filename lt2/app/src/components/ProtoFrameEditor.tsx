/**
 * Editor Frame Peserta — mesin prototipe (Fase 1, 2026-12-10).
 *
 * Kanvas Fabric ADALAH pratinjau (bukan lapisan di atas PNG render):
 * frame 1254×1254 dibangun dari buildProtoFrame, foto + teks + dekor +
 * stiker diedit langsung di kanvas. Simpan menangkap dokumen layer
 * (DesignEdit.protoDoc) dan me-render penuh lewat generateFrameRows
 * (PNG + PSD dari writer prototipe, tanpa master PSD) — mengganti
 * desain lama seperti editor lama.
 *
 * Tab bawah (5): Foto, Frame, Teks, Stiker, Layer (ala Procraft).
 * Semua hook sebelum early return (pelajaran React #310, 2026-12-09).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fabric } from 'fabric'
import {
  ChevronDown, ChevronUp, Download, Eye, EyeOff, FileDown, FlipHorizontal2, GripVertical, Image as ImageIcon,
  Layers, Loader2, Minus, MoreVertical, Move, Palette, Plus, Redo2, RotateCcw, RotateCw, Shapes,
  Star, Type, Undo2, Upload, Wand2,
} from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Input, Modal, useToast } from './ui'
import { PhotoImg } from './PhotoImg'
import { EditorRegMissing } from './EditorRegMissing'
import {
  registrationOfDesign, resolveEditDefaults, saveEditedDesign,
} from '../lib/designEdit'
import { effectiveTemplate } from '../lib/assetGenerator'
import { designLabelFor, visibleDesignsForType } from '../assets/masterPsd'
import { bytesToDataUrl, formatBiayaRibu, getEvent, padNumber } from '../lib/utils'
import { fetchPhotoDataUrlTimed, PHOTO_LOAD_TIMEOUT_MS } from '../lib/gasPhoto'
import { BUILTIN_FONT_FILES, getCachedFonts, loadFontRegistry, registryFamilies, type FontEntry } from '../lib/fonts'
import type { DesignEdit, EventTemplate, GeneratedDesign, PhotoFit, Registration } from '../types'
import {
  FRAME_BG_COLORS, FRAME_COLORS, FRAME_H, FRAME_W, FILTER_PRESETS, applyDecor, applyFrameVariant,
  applyPhotoFilters, fitFramePhoto, photoZoomPct, setFramePhoto, setPhotoZoomPct, syncCanvasBg,
  type FrameVariantKey, type ProtoFrameHandle,
} from '../lib/protoEngine/frameDesign'
import {
  addExtraToHandle, applyTextProps, canClip, canMask, canMergeDown, canMoveUnit, captureFrameDoc,
  createExtra, duplicateObject, isExtraObj, isTextObj, layerLabel, moveUnit, reorderStack,
  restoreFrameDoc, rowKeyFor, textProps, toggleClip, toggleMask, unitKeyForObj, unitObjs,
  type ProtoExtraState, type ProtoFrameDoc, type ProtoTextProps,
} from '../lib/protoEngine/layerModel'
import { buildProtoPsd, defaultCreateCanvas, renderLayerCanvas, trimLayer } from '../lib/protoEngine/psdWriter'
import { createProtoFrame, exportProtoPng, loadPhotoImage, minZoomForPhoto, transformToPhotoFit } from '../lib/protoEngine/render'
import { importPsdToFrame } from '../lib/protoEngine/importPsd'
import { makeFrameInfo } from '../lib/protoEngine/frameInfo'

interface ProtoFrameEditorProps {
  /** Desain yang diedit; null = editor tertutup. */
  design: GeneratedDesign | null
  onClose: () => void
  /** Dipanggil setelah simpan berhasil (desain lama terganti). */
  onSaved?: () => void
}

/** Satu panel kontrol yang terbuka dalam satu waktu (tab bawah editor). */
type ProtoTab = 'foto' | 'frame' | 'teks' | 'stiker' | 'layer'

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body?.appendChild(a)
  a.click()
  a.remove()
}

/** Stiker bawaan panel Stiker (port daftar prototipe). */
const STICKERS: { key: string; label: string; make: () => ProtoExtraState }[] = [
  {
    key: 'teks', label: 'Teks bebas',
    make: () => ({
      kind: 'text', label: null, shape: null, rowId: null, left: FRAME_W / 2, top: FRAME_H / 2,
      scaleX: 1, scaleY: 1, angle: 0, fill: '#6d1220', text: 'Teks baru', fontFamily: 'Montserrat',
      fontSize: 40, fontWeight: 700, fontStyle: 'normal', width: 690, charSpacing: 0,
      opacity: 1, visible: true, mask: false, clipBelow: false,
    }),
  },
  {
    key: 'bintang', label: 'Bintang',
    make: () => ({
      kind: 'glyph', label: 'Bintang', shape: null, rowId: null, left: FRAME_W / 2, top: FRAME_H / 2,
      scaleX: 1, scaleY: 1, angle: 0, fill: '#c39a3b', text: '★', fontSize: 120,
      opacity: 1, visible: true, mask: false, clipBelow: false,
    }),
  },
  {
    key: 'hati', label: 'Hati',
    make: () => ({
      kind: 'shape', label: 'Hati', shape: 'hati', rowId: null, left: FRAME_W / 2, top: FRAME_H / 2,
      scaleX: 1, scaleY: 1, angle: 0, fill: '#d96b8f',
      opacity: 1, visible: true, mask: false, clipBelow: false,
    }),
  },
  {
    key: 'lingkaran', label: 'Lingkaran',
    make: () => ({
      kind: 'shape', label: 'Lingkaran', shape: 'lingkaran', rowId: null, left: FRAME_W / 2, top: FRAME_H / 2,
      scaleX: 1, scaleY: 1, angle: 0, fill: '#7a9e7e',
      opacity: 1, visible: true, mask: false, clipBelow: false,
    }),
  },
  {
    key: 'kotak', label: 'Kotak',
    make: () => ({
      kind: 'shape', label: 'Kotak', shape: 'kotak', rowId: null, left: FRAME_W / 2, top: FRAME_H / 2,
      scaleX: 1, scaleY: 1, angle: 0, fill: '#5b7fa6',
      opacity: 1, visible: true, mask: false, clipBelow: false,
    }),
  },
  {
    key: 'segitiga', label: 'Segitiga',
    make: () => ({
      kind: 'shape', label: 'Segitiga', shape: 'segitiga', rowId: null, left: FRAME_W / 2, top: FRAME_H / 2,
      scaleX: 1, scaleY: 1, angle: 0, fill: '#c39a3b',
      opacity: 1, visible: true, mask: false, clipBelow: false,
    }),
  },
]

export function ProtoFrameEditor({ design, onClose, onSaved }: ProtoFrameEditorProps) {
  const { state, saveGeneratedDesign, gasRefreshing } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<DesignEdit>(() => (design ? resolveEditDefaults(state, design) : {}))
  const [reg, setReg] = useState<Registration | null>(null)
  /** Foto yang sedang dimuat (per photoId) — pemilih foto menandainya. */
  const [loadingIds, setLoadingIds] = useState<ReadonlySet<string>>(new Set())
  /** Foto yang gagal dimuat / timeout (per photoId) — bisa dicoba lagi. */
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set())
  const [tab, setTab] = useState<ProtoTab>('foto')
  const [saving, setSaving] = useState(false)
  /** Handle sudah jadi dan siap diedit. */
  const [ready, setReady] = useState(false)
  const [canvasError, setCanvasError] = useState<string | null>(null)
  /** Kunci unit/layer yang sedang dipilih di kanvas/panel. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  /** Naik setiap commit — memicu render ulang panel Layer + thumbnail. */
  const [docVersion, setDocVersion] = useState(0)
  /** Thumbnail 40×50 per kunci layer (dari renderLayerCanvas). */
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  /** Kunci layer yang menu •••-nya sedang terbuka. */
  const [menuKey, setMenuKey] = useState<string | null>(null)
  /** Nama baru saat rename layer (null = tidak sedang rename). */
  const [renameKey, setRenameKey] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [fontEntries, setFontEntries] = useState<FontEntry[]>(() => getCachedFonts() ?? BUILTIN_FONT_FILES)
  const canvasBoxRef = useRef<HTMLDivElement | null>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<ProtoFrameHandle | null>(null)
  /** design.id yang dipakai handle saat ini (ganti desain → bangun ulang). */
  const builtForDesignRef = useRef<string | null>(null)
  const undoRef = useRef<ProtoFrameDoc[]>([])
  const redoRef = useRef<ProtoFrameDoc[]>([])
  const lastDocRef = useRef<ProtoFrameDoc | null>(null)
  /** Data URL foto per photoId (untuk restore undo + ganti foto). */
  const photoSourcesRef = useRef<Record<string, string>>({})
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const stickerInputRef = useRef<HTMLInputElement | null>(null)
  const [rebuildNonce, setRebuildNonce] = useState(0)
  /** Naik saat user menekan Coba lagi pada keadaan pendaftaran hilang. */
  const [retryNonce, setRetryNonce] = useState(0)
  const designId = design?.id
  const ownerId = design ? registrationOfDesign(state, design)?.id : undefined

  const aliveRef = useRef(true)
  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  // Registry font (bawaan + upload-an) untuk pemilih font panel Teks.
  useEffect(() => {
    let cancelled = false
    void loadFontRegistry().then((entries) => { if (!cancelled) setFontEntries(entries) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  const families = useMemo(() => registryFamilies(fontEntries), [fontEntries])

  /**
   * Muat satu foto (batas waktu PHOTO_LOAD_TIMEOUT_MS) lalu gabungkan
   * hasilnya ke reg + photoSources. Pola progresif yang sama dengan
   * editor lama: foto utama dulu, foto lain menyusul di latar belakang.
   */
  const loadPhoto = useCallback(async (photoId: string, alive: () => boolean): Promise<boolean> => {
    if (!photoId) return false
    setLoadingIds((prev) => new Set(prev).add(photoId))
    const url = await fetchPhotoDataUrlTimed(photoId, PHOTO_LOAD_TIMEOUT_MS)
    if (!alive()) return false
    setLoadingIds((prev) => { const next = new Set(prev); next.delete(photoId); return next })
    if (url) {
      photoSourcesRef.current[photoId] = url
      setFailedIds((prev) => { const next = new Set(prev); next.delete(photoId); return next })
      setReg((prev) => (prev ? { ...prev, photos: prev.photos.map((p) => (p.id === photoId ? { ...p, rawPhotoUrl: url } : p)) } : prev))
      return true
    }
    setFailedIds((prev) => new Set(prev).add(photoId))
    return false
  }, [])

  // Buka desain baru: muat penyesuaian tersimpan + foto secara PROGRESIF.
  useEffect(() => {
    if (!design) return
    const initialEdit = resolveEditDefaults(state, design)
    setEdit(initialEdit)
    setTab('foto')
    setReady(false)
    setCanvasError(null)
    setSelectedKey(null)
    setMenuKey(null)
    setRenameKey(null)
    setThumbs({})
    undoRef.current = []
    redoRef.current = []
    lastDocRef.current = null
    handleRef.current?.dispose()
    handleRef.current = null
    builtForDesignRef.current = null
    const owner = registrationOfDesign(state, design)
    if (!owner) { setReg(null); return }
    setReg(owner)
    for (const p of owner.photos) if (p.rawPhotoUrl) photoSourcesRef.current[p.id] = p.rawPhotoUrl
    const needsLoad = (id: string | undefined) => !!id && !owner.photos.find((p) => p.id === id)?.rawPhotoUrl
    const primaryId = initialEdit.photoId ?? owner.photos[0]?.id
    let cancelled = false
    const alive = () => !cancelled && aliveRef.current
    void (async () => {
      if (needsLoad(primaryId)) await loadPhoto(primaryId!, alive)
      if (!alive()) return
      await Promise.all(
        owner.photos
          .filter((p) => p.id !== primaryId && !p.rawPhotoUrl)
          .map((p) => loadPhoto(p.id, alive)),
      )
    })()
    return () => {
      cancelled = true
      // Unmount / ganti desain: bebaskan kanvas Fabric (tanpa ini kanvas
      // stub tes tertinggal dengan objek lama).
      handleRef.current?.dispose()
      handleRef.current = null
      builtForDesignRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, ownerId, retryNonce])

  const event = design ? getEvent(state.events, design.eventId) : undefined
  const template = useMemo(
    () => (design ? effectiveTemplate(event, design.templateType) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, design?.templateType],
  )
  const templateForEdit: EventTemplate | undefined = useMemo(() => {
    if (!template || !design) return template
    if (!edit.designId || edit.designId === (template.layoutConfig?.designId ?? 'maroon')) return template
    return { ...template, layoutConfig: { ...template.layoutConfig, designId: edit.designId } }
  }, [template, edit.designId, design?.designId])

  const selectedPhoto = useMemo(() => {
    if (!reg) return undefined
    return reg.photos.find((p) => p.id === edit.photoId) ?? reg.photos[0]
  }, [reg, edit.photoId])
  const selectedReady = !!selectedPhoto?.rawPhotoUrl
  const selectedFailed = !!selectedPhoto && !selectedReady && failedIds.has(selectedPhoto.id)
  const selectedLoading = !!reg && reg.photos.length > 0 && !selectedReady && !selectedFailed

  /** Nama/nomor untuk FrameInput (override editor menang atas pendaftaran). */
  const nameValue = edit.textOverrides?.nama_anak ?? reg?.childFullName ?? ''
  const numberValue = edit.textOverrides?.nomor_peserta ?? (reg?.participantNumber ? `#${padNumber(reg.participantNumber)}` : '')

  /** Tangkap dokumen saat ini → edit.protoDoc + tumpuk undo. */
  const commit = useCallback((pushHistory = true) => {
    const h = handleRef.current
    if (!h) return
    const doc = captureFrameDoc(h)
    if (pushHistory && lastDocRef.current) {
      undoRef.current.push(lastDocRef.current)
      if (undoRef.current.length > 50) undoRef.current.shift()
      redoRef.current = []
    }
    lastDocRef.current = doc
    setEdit((prev) => ({ ...prev, protoDoc: doc }))
    setDocVersion((v) => v + 1)
  }, [])

  const restoreDoc = useCallback(async (doc: ProtoFrameDoc) => {
    const h = handleRef.current
    if (!h) return
    await restoreFrameDoc(h, doc, {
      loadPhoto: async (pid) => {
        const url = photoSourcesRef.current[pid] ?? h.photoSources[pid]
        if (!url) return null
        return loadPhotoImage(url)
      },
    })
    lastDocRef.current = captureFrameDoc(h)
    setEdit((prev) => ({ ...prev, protoDoc: lastDocRef.current ?? undefined }))
    h.canvas.requestRenderAll()
    setDocVersion((v) => v + 1)
  }, [])

  const undo = useCallback(() => {
    const doc = undoRef.current.pop()
    if (!doc || !lastDocRef.current) return
    redoRef.current.push(lastDocRef.current)
    void restoreDoc(doc)
  }, [restoreDoc])
  const redo = useCallback(() => {
    const doc = redoRef.current.pop()
    if (!doc || !lastDocRef.current) return
    undoRef.current.push(lastDocRef.current)
    void restoreDoc(doc)
  }, [restoreDoc])

  /** Pas kanvas Fabric ke wadah: sisi persegi = sisi TERKECIL wadah, supaya
   *  frame 1254×1254 selalu tampil UTUH (fit, bukan crop). Wadah flex-1 di
   *  kolom bisa lebih lebar daripada tinggi di HP — dulu kanvas diukur dari
   *  lebar saja, jadi bawah frame terpotong oleh overflow-hidden wadah
   *  (terlihat di screenshot user 2026-12-10: hanya ~60% frame tampil).
   *  Wadah memakai flex centering, jadi kanvas persegi menempel di tengah. */
  const fitCanvasToBox = useCallback(() => {
    const box = canvasBoxRef.current
    const h = handleRef.current
    if (!box || !h) return
    const r = box.getBoundingClientRect()
    const size = Math.max(120, Math.min(r.width, r.height))
    const scale = size / FRAME_W
    h.canvas.setDimensions({ width: Math.round(FRAME_W * scale), height: Math.round(FRAME_H * scale) })
    h.canvas.setZoom(scale)
    h.canvas.requestRenderAll()
  }, [])

  // Bangun handle saat foto utama siap; ganti foto bila pemilih berubah.
  // Guard photoId: pemuatan latar foto LAIN tidak boleh me-reset foto
  // yang sedang diedit.
  useEffect(() => {
    if (!design || !reg || !selectedPhoto?.rawPhotoUrl) return
    const el = canvasElRef.current
    if (!el) return
    let cancelled = false
    const url = selectedPhoto.rawPhotoUrl
    const photoId = selectedPhoto.id
    void (async () => {
      try {
        const existing = handleRef.current
        // Desain yang sama: hanya ganti foto bila pemilih berubah.
        if (existing && builtForDesignRef.current === designId) {
          if (existing.photoId === photoId) return
          const img = await loadPhotoImage(url)
          if (cancelled) return
          setFramePhoto(existing, img, photoId)
          fitFramePhoto(existing)
          applyPhotoFilters(existing)
          existing.canvas.requestRenderAll()
          commit()
          return
        }
        // Desain baru (atau bangun ulang setelah Reset): buang handle lama
        // — nama/nomor/varian harus dari desain baru, bukan sisa desain lama.
        existing?.dispose()
        handleRef.current = null
        const initialEdit = resolveEditDefaults(state, design)
        const variant = (initialEdit.designId === 'pink' ? 'pink' : 'maroon') as FrameVariantKey
        const nomorShown = numberValue.startsWith('#') ? numberValue : `#${numberValue}`
        const sub = numberValue
          ? `${nomorShown}${reg?.category ? ` • ${reg.category}` : ''}`
          : (event ? `Event Ke-${event.id}` : '')
        // Panel info dari data asli (tema/hadiah/biaya/IG event + pendaftaran).
        const editPkg = event?.packages.find((p) => p.id === reg?.packageId)
        const editFee = editPkg?.price ?? reg?.finalAmount ?? reg?.originalAmount ?? 0
        const h = await createProtoFrame(el, {
          photoDataUrl: url,
          photoId,
          name: nameValue || 'Nama Peserta',
          sub,
          variant,
          layerFonts: templateForEdit?.layoutConfig?.layerFonts,
          photoFit: initialEdit.photoFit,
          info: makeFrameInfo(
            event?.theme ?? '',
            state.prizes.filter((p) => p.eventId === design.eventId),
            formatBiayaRibu(editFee),
            event ?? null,
            reg?.ageDisplay ?? '',
            reg?.domicile ?? '',
          ),
        }, { doc: initialEdit.protoDoc })
        if (cancelled) { h.dispose(); return }
        handleRef.current = h
        builtForDesignRef.current = designId ?? null
        lastDocRef.current = captureFrameDoc(h)
        const onSelect = (e: fabric.IEvent) => {
          if (e.target) setSelectedKey(unitKeyForObj(h, e.target))
        }
        h.canvas.on('selection:created', onSelect)
        h.canvas.on('selection:updated', onSelect)
        h.canvas.on('selection:cleared', () => setSelectedKey(null))
        h.canvas.on('object:modified', () => commit())
        fitCanvasToBox()
        setReady(true)
      } catch (e) {
        if (!cancelled) setCanvasError(e instanceof Error ? e.message : 'Kanvas gagal dibuat.')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, selectedPhoto?.rawPhotoUrl, rebuildNonce])

  // Resize kanvas mengikuti wadah.
  useEffect(() => {
    if (!ready) return
    fitCanvasToBox()
    const box = canvasBoxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => fitCanvasToBox())
    observer.observe(box)
    return () => observer.disconnect()
  }, [ready, fitCanvasToBox])

  // Thumbnail layer (40×40) — dihitung ulang tiap commit.
  useEffect(() => {
    const h = handleRef.current
    if (!ready || !h) return
    const next: Record<string, string> = {}
    for (const key of h.layerOrder) {
      try {
        const el = renderLayerCanvas(h, unitObjs(h, key), 0.032)
        next[key] = (el as unknown as { toDataURL: () => string }).toDataURL()
      } catch { /* thumbnail opsional */ }
    }
    setThumbs(next)
  }, [ready, docVersion])

  /** Coba lagi memuat foto yang sedang dipakai. */
  const retryPhoto = (photoId?: string) => {
    const id = photoId ?? edit.photoId ?? reg?.photos[0]?.id
    if (id) void loadPhoto(id, () => aliveRef.current)
  }

  /** Pilih foto lain dari peserta yang sama (tanpa me-reset layer). */
  const choosePhoto = (photoId: string) => {
    if (photoId === edit.photoId) return
    setEdit((prev) => ({ ...prev, photoId }))
  }

  /** Ganti varian Maroon/Pink (definisi warna di kode, tanpa master). */
  const chooseVariant = (variantId: string) => {
    const h = handleRef.current
    if (!h) return
    applyFrameVariant(h, (variantId === 'pink' ? 'pink' : 'maroon') as FrameVariantKey)
    setEdit((prev) => ({ ...prev, designId: variantId }))
    commit()
  }

  /** Tambah stiker/teks bebas dari panel Stiker. */
  const addSticker = (make: () => ProtoExtraState) => {
    const h = handleRef.current
    if (!h) return
    const o = addExtraToHandle(h, make())
    h.canvas.setActiveObject(o)
    h.canvas.requestRenderAll()
    setSelectedKey(rowKeyFor(h, o))
    setTab('layer')
    commit()
  }

  /** Gabung objek terpilih ke layer di bawahnya (port mergeDown prototipe). */
  const mergeDownSelected = () => {
    const h = handleRef.current
    const sel = selectedObj()
    if (!h || !sel || !canMergeDown(h, sel)) return
    const idx = h.userStack.indexOf(sel)
    const below = h.userStack[idx - 1]
    const el = renderLayerCanvas(h, [below, sel])
    const t = trimLayer(el, defaultCreateCanvas)
    if (!t) return
    const id = `gabung-${Date.now()}`
    h.importedImages[id] = t.canvas as unknown as HTMLCanvasElement
    // Kanvas hasil trim sudah dalam unit desain (skala ekspor 1) — tanpa
    // bagi 2 seperti dulu (trim 2x); skala 1 menempel di posisi trim.
    const merged = createExtra(h, {
      kind: 'image', label: layerLabel(h, below), shape: null, rowId: rowKeyFor(h, below),
      left: t.left, top: t.top, scaleX: 1, scaleY: 1, angle: 0, fill: '',
      imageId: id, opacity: 1, visible: true, mask: false, clipBelow: false,
    })
    h.canvas.remove(sel)
    h.canvas.remove(below)
    h.userStack.splice(idx - 1, 2, merged)
    const upperKey = rowKeyFor(h, sel)
    if (upperKey !== rowKeyFor(h, below)) {
      const oi = h.layerOrder.indexOf(upperKey)
      if (oi >= 0) h.layerOrder.splice(oi, 1)
    }
    h.canvas.add(merged)
    reorderStack(h)
    h.canvas.setActiveObject(merged)
    setSelectedKey(rowKeyFor(h, merged))
    commit()
  }

  /** Objek kanvas untuk kunci terpilih (null bila tidak ada). */
  function selectedObj(): fabric.Object | null {
    const h = handleRef.current
    if (!h || !selectedKey) return null
    const objs = unitObjs(h, selectedKey)
    return objs[0] ?? null
  }

  /** Terapkan patch properti teks ke objek terpilih lalu commit. */
  const patchSelectedText = (patch: Partial<ProtoTextProps>) => {
    const h = handleRef.current
    const o = selectedObj()
    if (!h || !o || !isTextObj(o)) return
    applyTextProps(o, { ...textProps(o), ...patch })
    h.canvas.requestRenderAll()
    commit()
  }

  /** Hapus objek ekstra terpilih (unit tetap tidak bisa dihapus). */
  const deleteSelected = () => {
    const h = handleRef.current
    const o = selectedObj()
    if (!h || !o || !isExtraObj(h, o)) return
    h.canvas.remove(o)
    h.userStack = h.userStack.filter((x) => x !== o)
    const key = rowKeyFor(h, o)
    h.layerOrder = h.layerOrder.filter((k) => k !== key)
    delete h.customNames[key]
    reorderStack(h)
    setSelectedKey(null)
    commit()
  }

  /** Impor PSD ke dokumen frame (port importPsd prototipe). */
  const onImportFile = async (file: File) => {
    const h = handleRef.current
    if (!h) return
    try {
      const buf = await file.arrayBuffer()
      const res = await importPsdToFrame(h, buf)
      commit()
      toast(`PSD diimpor: ${res.layers} layer${res.substitutedFonts.length ? ` — font diganti: ${res.substitutedFonts.join(', ')}` : ''}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengimpor PSD.', 'error')
    }
  }

  /** Impor gambar sebagai stiker (dari panel Stiker). */
  const onStickerFile = async (file: File) => {
    const h = handleRef.current
    if (!h) return
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(new Error('Gambar gagal dibaca.'))
        r.readAsDataURL(file)
      })
      const img = await loadPhotoImage(url)
      const id = `stiker-${Date.now()}`
      h.importedImages[id] = img.getElement() as unknown as HTMLCanvasElement
      const o = addExtraToHandle(h, {
        kind: 'image', label: 'Gambar', shape: null, rowId: null,
        left: FRAME_W / 2, top: FRAME_H / 2, scaleX: 0.5, scaleY: 0.5, angle: 0, fill: '',
        imageId: id, opacity: 1, visible: true, mask: false, clipBelow: false,
      })
      h.canvas.setActiveObject(o)
      setSelectedKey(rowKeyFor(h, o))
      setTab('layer')
      commit()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gambar gagal dimuat.', 'error')
    }
  }

  /** Unduh PNG 1254×1254 dari kanvas saat ini. */
  const downloadPng = () => {
    const h = handleRef.current
    if (!h) return
    try {
      downloadDataUrl(exportProtoPng(h), `${design?.title ?? 'frame'}.png`)
    } catch {
      toast('Gagal mengunduh PNG.', 'error')
    }
  }

  /** Unduh PSD editable dari kanvas saat ini. */
  const downloadPsd = () => {
    const h = handleRef.current
    if (!h) return
    try {
      const bytes = buildProtoPsd(h)
      downloadDataUrl(bytesToDataUrl(bytes, 'image/vnd.adobe.photoshop'), `${design?.title ?? 'frame'}.psd`)
    } catch {
      toast('Gagal mengunduh PSD.', 'error')
    }
  }

  const save = async () => {
    if (!design || saving || psdPending) return
    const h = handleRef.current
    let editToSave = edit
    if (h) {
      const doc = captureFrameDoc(h)
      const photo = h.photo
      const photoFit: PhotoFit | undefined = photo?.width && photo?.height
        ? transformToPhotoFit(photo, minZoomForPhoto(photo.width, photo.height))
        : undefined
      editToSave = { ...edit, protoDoc: doc, ...(photoFit ? { photoFit } : {}) }
    }
    setSaving(true)
    try {
      const res = await saveEditedDesign(state, design, editToSave, {
        saveDesign: saveGeneratedDesign,
        actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
      }, 1)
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

  // Nilai turunan di bawah ini harus aman saat design=null (editor
  // tertutup): parent selalu me-render komponen ini tanpa kondisional,
  // jadi semua hook di atas dan di bawah harus jalan di setiap render.
  const liveDesign = design ? ((state.generatedDesigns ?? []).find((d) => d.id === design.id) ?? design) : null
  const psdPending = liveDesign?.psdStatus === 'pending'
  const h = handleRef.current
  const designs = template && design ? visibleDesignsForType(design.templateType, template.layoutConfig) : []
  const photoZoom = h?.photo ? photoZoomPct(h) : 100
  const photoMinZoom = h?.photo?.width && h?.photo?.height
    ? Math.round(minZoomForPhoto(h.photo.width, h.photo.height) * 100)
    : 100
  const selObj = selectedKey && h ? (unitObjs(h, selectedKey)[0] ?? null) : null
  const selIsText = isTextObj(selObj)
  const selText = selIsText && selObj ? textProps(selObj) : null
  // Urutan layer untuk panel: atas → bawah (kebalikan layerOrder).
  const layerKeys = h ? [...h.layerOrder].reverse() : []
  const layerLabelOf = (key: string): string => {
    if (!h) return key
    if (key === 'frame') return 'Frame & dekorasi'
    if (key === 'bg') return 'Latar'
    if (key === 'photo') return 'Foto'
    const objs = unitObjs(h, key)
    return objs.length ? layerLabel(h, objs[0]) : (h.customNames[key] ?? key)
  }
  const layerVisibleOf = (key: string): boolean => {
    if (!h) return false
    if (key === 'frame') return h.frameImg ? h.frameImg.visible !== false : !h.frameHidden
    if (key === 'bg') return h.bgRect.visible !== false
    const objs = unitObjs(h, key)
    return objs.length ? objs.every((o) => o.visible !== false) : true
  }
  const setLayerVisible = (key: string, v: boolean) => {
    if (!h) return
    if (key === 'frame') {
      if (h.frameImg) h.frameImg.visible = v
      else h.frameHidden = !v
      applyDecor(h)
    } else if (key === 'bg') {
      h.bgRect.visible = v
      syncCanvasBg(h)
    } else {
      for (const o of unitObjs(h, key)) o.visible = v
    }
    h.canvas.requestRenderAll()
    commit()
  }
  const setTextOverride = (key: 'nama_anak' | 'nomor_peserta', value: string) => {
    const target = key === 'nama_anak' ? h?.nameText : h?.subText
    const fallback = key === 'nama_anak' ? (reg?.childFullName ?? '') : (reg?.participantNumber ? `#${padNumber(reg.participantNumber)}` : '')
    if (target && h) {
      const text = value.trim() === '' ? fallback : value
      target.set({ text })
      // Nomor tampil sebagai nilai kartu nomor Pink ("#001 • BABY").
      if (key === 'nomor_peserta' && h.subText) {
        const nomor = value.trim() === '' ? fallback : value
        const nomorShown = nomor.startsWith('#') ? nomor : `#${nomor}`
        h.subText.set({ text: nomor ? `${nomorShown}${reg?.category ? ` • ${reg.category}` : ''}` : '' })
      }
      h.canvas.requestRenderAll()
    }
    setEdit((prev) => {
      const next = { ...(prev.textOverrides ?? {}) }
      if (value.trim() === '') delete next[key]
      else next[key] = value
      return { ...prev, textOverrides: next }
    })
    if (h) commit()
  }

  const tabs: { id: ProtoTab; label: string; icon: typeof ImageIcon }[] = [
    { id: 'foto' as const, label: 'Foto', icon: ImageIcon },
    { id: 'frame' as const, label: 'Frame', icon: Palette },
    { id: 'teks' as const, label: 'Teks', icon: Type },
    { id: 'stiker' as const, label: 'Stiker', icon: Shapes },
    { id: 'layer' as const, label: 'Layer', icon: Layers },
  ]
  const activeTab: ProtoTab = tabs.some((t) => t.id === tab) ? tab : 'foto'

  // Early return HARUS di sini, setelah SEMUA hook — bukan di atas.
  // Regresi 2026-12-09: return sebelum hook membuat jumlah hook berubah
  // saat design null → terisi, React #310 melempar dan seluruh app crash
  // saat user klik Edit.
  if (!design) return null

  return (
    <Modal open onClose={onClose} title={`Edit — ${design.title}`} fullScreen>
      {/* Bar atas: undo/redo, impor PSD, unduh PNG/PSD — SATU baris ringkas:
          label disembunyikan di layar kecil (ikon saja, tetap 44px), label
          tampil lagi di sm+; tanpa flex-wrap supaya tidak makan 2 baris dan
          kanvas dapat ruang lebih. */}
      <div className="flex shrink-0 flex-nowrap items-center gap-1 border-b border-slate-100 pb-2">
        <Button size="sm" variant="ghost" type="button" aria-label="Urungkan" disabled={undoRef.current.length === 0} onClick={undo} className="min-h-11 min-w-11 shrink-0 px-2">
          <Undo2 size={16} />
        </Button>
        <Button size="sm" variant="ghost" type="button" aria-label="Ulangi" disabled={redoRef.current.length === 0} onClick={redo} className="min-h-11 min-w-11 shrink-0 px-2">
          <Redo2 size={16} />
        </Button>
        <span className="mx-1 h-6 w-px shrink-0 bg-slate-200" />
        <Button size="sm" variant="ghost" type="button" onClick={() => importInputRef.current?.click()} disabled={!ready} className="min-h-11 shrink-0">
          <Upload size={14} /> <span className="hidden sm:inline">Impor PSD</span>
        </Button>
        <input ref={importInputRef} type="file" accept=".psd" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImportFile(f); e.target.value = '' }} />
        <Button size="sm" variant="ghost" type="button" onClick={downloadPng} disabled={!ready} className="min-h-11 shrink-0">
          <Download size={14} /> <span className="hidden sm:inline">PNG</span>
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={downloadPsd} disabled={!ready} className="min-h-11 shrink-0">
          <FileDown size={14} /> <span className="hidden sm:inline">PSD</span>
        </Button>
      </div>
      {!reg && <EditorRegMissing refreshing={gasRefreshing} onRetry={() => setRetryNonce((n) => n + 1)} />}
      {reg && reg.photos.length === 0 && (
        <p className="mt-2 shrink-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — peserta ini tidak punya foto.</p>
      )}
      {reg && reg.photos.length > 0 && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 pt-2">
          {selectedFailed && (
            <p className="shrink-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
              Foto utama gagal dimuat — mungkin koneksi lambat atau foto tidak tersedia.{' '}
              <button type="button" className="font-semibold underline" onClick={() => retryPhoto()}>Coba lagi</button>
            </p>
          )}
          {/* Kanvas Fabric — pratinjau SEKALIGUS permukaan edit: seret
              objek untuk memindah, tarik sudut untuk skala, putar lewat
              handle. Wadah flex-1 + flex centering: kanvas persegi selalu
              muat utuh (fitCanvasToBox memakai sisi terkecil wadah), jadi
              kanvas adalah elemen paling dominan di layar, bukan panel. */}
          <div
            ref={canvasBoxRef}
            className="relative mx-auto flex min-h-0 w-full max-w-[420px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:max-w-[520px]"
            style={{ touchAction: 'none' }}
          >
            <canvas ref={canvasElRef} aria-label="Kanvas edit frame" className="absolute inset-0 h-full w-full" />
            {!ready && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-400">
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
                ) : canvasError ? (
                  <span>{canvasError}</span>
                ) : (
                  'Membuat kanvas…'
                )}
              </div>
            )}
          </div>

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

          {/* Panel aktif saja yang dirender — ringkas (maks 24dvh) dengan
              scroll internal, supaya kanvas tetap dominan. */}
          <div className="max-h-[24dvh] shrink-0 overflow-y-auto overscroll-contain">
            {activeTab === 'foto' && (
              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Foto peserta</p>
                  {/* Strip horizontal (bukan grid 3 baris): semua foto
                      terjangkau dengan satu geseran, tidak mendominasi layar. */}
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {reg.photos.map((p) => {
                      const resolved = !!p.rawPhotoUrl
                      const failed = failedIds.has(p.id)
                      const loading = loadingIds.has(p.id)
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={loading}
                          onClick={() => { if (resolved) choosePhoto(p.id); else retryPhoto(p.id) }}
                          className={`shrink-0 overflow-hidden rounded-lg border-2 ${edit.photoId === p.id ? 'border-brand-500' : 'border-transparent'} ${resolved ? '' : 'opacity-80'}`}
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
                {h?.photo && (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-600">Posisi &amp; ukuran foto</p>
                    <p className="text-[11px] text-slate-400">Seret foto di kanvas untuk menggeser, tarik sudutnya untuk mengubah ukuran, atau pakai slider di bawah.</p>
                    <div className="text-xs text-slate-600">
                      <div className="flex items-center justify-between gap-2">
                        <span>Zoom: {photoZoom}%</span>
                        <span className="flex gap-1">
                          <Button size="sm" variant="ghost" type="button" aria-label="Perkecil foto" disabled={photoZoom <= photoMinZoom} onClick={() => { setPhotoZoomPct(h, photoZoom - 10); h.canvas.requestRenderAll(); commit() }} className="min-h-11 min-w-11 px-2">
                            <Minus size={16} />
                          </Button>
                          <Button size="sm" variant="ghost" type="button" aria-label="Perbesar foto" disabled={photoZoom >= 350} onClick={() => { setPhotoZoomPct(h, photoZoom + 10); h.canvas.requestRenderAll(); commit() }} className="min-h-11 min-w-11 px-2">
                            <Plus size={16} />
                          </Button>
                        </span>
                      </div>
                      <input type="range" min={photoMinZoom} max={350} value={photoZoom} onChange={(e) => { setPhotoZoomPct(h, Number(e.target.value)); h.canvas.requestRenderAll(); commit() }} className="mt-1 h-8 w-full" aria-label="Zoom foto" />
                      {photoZoom <= photoMinZoom && (
                        <span className="text-[11px] text-slate-400">Sudah paling kecil — seluruh foto terlihat utuh.</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="ghost" type="button" onClick={() => { fitFramePhoto(h); h.canvas.requestRenderAll(); commit() }}>
                        <Move size={14} /> Pas ke kotak
                      </Button>
                      <Button size="sm" variant="ghost" type="button" aria-label="Balik horizontal" onClick={() => { if (h.photo) { h.photo.flipX = !h.photo.flipX; h.canvas.requestRenderAll(); commit() } }}>
                        <FlipHorizontal2 size={14} /> Balik
                      </Button>
                      <Button size="sm" variant="ghost" type="button" aria-label="Putar foto" onClick={() => { if (h.photo) { h.photo.rotate((h.photo.angle || 0) + 90); h.canvas.requestRenderAll(); commit() } }}>
                        <RotateCw size={14} /> Putar
                      </Button>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold text-slate-600">Filter foto</p>
                      <div className="flex flex-wrap gap-1">
                        {FILTER_PRESETS.map((preset) => (
                          <Button
                            key={preset.key}
                            size="sm"
                            variant={h.filterState.preset === preset.key ? 'primary' : 'ghost'}
                            type="button"
                            onClick={() => { h.filterState = { ...preset, preset: preset.key }; applyPhotoFilters(h); h.canvas.requestRenderAll(); commit() }}
                          >
                            <Wand2 size={13} /> {preset.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            {activeTab === 'frame' && h && (
              <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Varian desain</p>
                  <div className="flex flex-wrap gap-2">
                    {designs.map((d) => (
                      <Button
                        key={d.id}
                        size="sm"
                        variant={(edit.designId ?? design.designId) === d.id ? 'primary' : 'ghost'}
                        onClick={() => chooseVariant(d.id)}
                        className="min-h-11 px-4"
                      >
                        {designLabelFor(d, template?.layoutConfig)}
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Dekorasi</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant={h.decor.stars ? 'primary' : 'ghost'} type="button" onClick={() => { h.decor.stars = !h.decor.stars; applyDecor(h); commit() }}>
                      <Star size={14} /> Bintang
                    </Button>
                    <Button size="sm" variant={h.decor.inner ? 'primary' : 'ghost'} type="button" onClick={() => { h.decor.inner = !h.decor.inner; applyDecor(h); commit() }}>
                      Bingkai dalam
                    </Button>
                    <Button size="sm" variant={layerVisibleOf('frame') ? 'primary' : 'ghost'} type="button" onClick={() => setLayerVisible('frame', !layerVisibleOf('frame'))}>
                      {layerVisibleOf('frame') ? <Eye size={14} /> : <EyeOff size={14} />} Frame
                    </Button>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Warna latar</p>
                  <div className="flex flex-wrap gap-1">
                    {FRAME_BG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Latar ${c}`}
                        onClick={() => { h.bgRect.set('fill', c); h.canvas.backgroundColor = c as unknown as string; h.canvas.requestRenderAll(); commit() }}
                        className={`h-8 w-8 rounded-full border-2 ${((h.bgRect.fill as string) || '').toLowerCase() === c.toLowerCase() ? 'border-brand-500' : 'border-slate-300'}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Warna pita bawah</p>
                  <div className="flex flex-wrap gap-1">
                    {FRAME_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Pita ${c}`}
                        onClick={() => { h.band.set('fill', c); h.canvas.requestRenderAll(); commit() }}
                        className={`h-8 w-8 rounded-full border-2 ${((h.band.fill as string) || '').toLowerCase() === c.toLowerCase() ? 'border-brand-500' : 'border-slate-300'}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
            {activeTab === 'teks' && (
              <div className="flex flex-col gap-3">
                <Input label="Nama anak" value={nameValue} onChange={(e) => setTextOverride('nama_anak', e.target.value)} className="min-h-11" />
                <Input label="Nomor peserta" value={numberValue} onChange={(e) => setTextOverride('nomor_peserta', e.target.value)} className="min-h-11" />
                {selIsText && selText && selObj ? (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-600">Teks terpilih: {selObj && h ? layerLabel(h, selObj) : ''}</p>
                    <label className="block text-xs text-slate-600">
                      Isi teks
                      <input
                        type="text"
                        value={(selObj as fabric.Text).text ?? ''}
                        onChange={(e) => { (selObj as fabric.Text).set('text', e.target.value); (selObj as fabric.Text).initDimensions?.(); h?.canvas.requestRenderAll(); commit() }}
                        className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                      />
                    </label>
                    <label className="block text-xs text-slate-600">
                      Font
                      <select
                        value={selText.fontFamily}
                        onChange={(e) => patchSelectedText({ fontFamily: e.target.value })}
                        className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
                      >
                        {families.map((f) => (
                          <option key={f} value={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs text-slate-600">
                      Ukuran: {Math.round(selText.fontSize ?? 0)}px
                      <input type="range" min={10} max={120} value={Math.round(selText.fontSize ?? 32)} onChange={(e) => patchSelectedText({ fontSize: Number(e.target.value) })} className="mt-1 h-8 w-full" />
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {([400, 600, 700, 800] as const).map((w) => (
                        <Button key={w} size="sm" variant={Number(selText.fontWeight) === w ? 'primary' : 'ghost'} type="button" onClick={() => patchSelectedText({ fontWeight: w })}>
                          {w === 400 ? 'Normal' : w === 600 ? 'Semi' : w === 700 ? 'Tebal' : 'Ekstra'}
                        </Button>
                      ))}
                      <Button size="sm" variant={selText.fontStyle === 'italic' ? 'primary' : 'ghost'} type="button" onClick={() => patchSelectedText({ fontStyle: selText.fontStyle === 'italic' ? 'normal' : 'italic' })}>
                        Miring
                      </Button>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold text-slate-600">Warna teks</p>
                      <div className="flex flex-wrap gap-1">
                        {FRAME_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Warna ${c}`}
                            onClick={() => patchSelectedText({ fill: c })}
                            className={`h-8 w-8 rounded-full border-2 ${(selText.fill || '').toLowerCase() === c.toLowerCase() ? 'border-brand-500' : 'border-slate-300'}`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                    <label className="block text-xs text-slate-600">
                      Jarak huruf: {selText.charSpacing ?? 0}
                      <input type="range" min={0} max={300} value={selText.charSpacing ?? 0} onChange={(e) => patchSelectedText({ charSpacing: Number(e.target.value) })} className="mt-1 h-8 w-full" />
                    </label>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant={selText.outline ? 'primary' : 'ghost'} type="button" onClick={() => patchSelectedText({ outline: !selText.outline })}>
                        Garis tepi emas
                      </Button>
                      <Button size="sm" variant={selText.shadow ? 'primary' : 'ghost'} type="button" onClick={() => patchSelectedText({ shadow: !selText.shadow })}>
                        Bayangan
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Ketuk teks di kanvas (nama, keterangan, judul, pita) untuk mengubah font, ukuran, dan warnanya.</p>
                )}
              </div>
            )}
            {activeTab === 'stiker' && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-slate-600">Tambah ke kanvas</p>
                <div className="flex flex-wrap gap-2">
                  {STICKERS.map((s) => (
                    <Button key={s.key} size="sm" variant="ghost" type="button" onClick={() => addSticker(s.make)} className="min-h-11">
                      <Plus size={14} /> {s.label}
                    </Button>
                  ))}
                  <Button size="sm" variant="ghost" type="button" onClick={() => stickerInputRef.current?.click()} className="min-h-11">
                    <ImageIcon size={14} /> Gambar…
                  </Button>
                  <input ref={stickerInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onStickerFile(f); e.target.value = '' }} />
                </div>
                <p className="text-[11px] text-slate-400">Stiker yang ditambahkan bisa digeser, diperbesar, dan diatur lewat panel Layer (gandakan, mask, gabung ke bawah, hapus).</p>
              </div>
            )}
            {activeTab === 'layer' && h && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-600">Layer (atas → bawah)</p>
                  <Button size="sm" variant="ghost" type="button" aria-label="Tambah teks bebas" onClick={() => addSticker(STICKERS[0].make)}>
                    <Plus size={14} /> Teks
                  </Button>
                </div>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {layerKeys.map((key) => {
                    const objs = unitObjs(h, key)
                    const obj = objs[0]
                    const isSel = selectedKey === key
                    const visible = layerVisibleOf(key)
                    const canMoveUp = canMoveUnit(h, key, 1)
                    const canMoveDown = canMoveUnit(h, key, -1)
                    return (
                      <li
                        key={key}
                        draggable
                        onDragStart={(e) => { e.dataTransfer.setData('text/plain', key) }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault()
                          const dragged = e.dataTransfer.getData('text/plain')
                          if (!dragged || dragged === key) return
                          const order = h.layerOrder.filter((k) => k !== dragged)
                          // Panel tampil terbalik (atas → bawah): drop di
                          // atas baris target = setelahnya di layerOrder.
                          const targetIdx = order.indexOf(key)
                          order.splice(targetIdx + 1, 0, dragged)
                          h.layerOrder = order
                          reorderStack(h)
                          commit()
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 ${isSel ? 'bg-brand-50' : ''}`}
                      >
                        <span className="cursor-grab text-slate-300" title="Seret untuk pindah"><GripVertical size={16} /></span>
                        <button
                          type="button"
                          aria-label={visible ? `Sembunyikan ${layerLabelOf(key)}` : `Tampilkan ${layerLabelOf(key)}`}
                          onClick={() => setLayerVisible(key, !visible)}
                          className="text-slate-500"
                        >
                          {visible ? <Eye size={16} /> : <EyeOff size={16} />}
                        </button>
                        {thumbs[key] ? (
                          <img src={thumbs[key]} alt="" className="h-10 w-10 shrink-0 rounded border border-slate-200 bg-white object-cover" />
                        ) : (
                          <span className="h-10 w-10 shrink-0 rounded border border-slate-200 bg-slate-50" />
                        )}
                        <button
                          type="button"
                          className="min-w-0 flex-1 truncate text-left text-xs font-medium text-slate-700"
                          onClick={() => {
                            setSelectedKey(key)
                            if (obj) { h.canvas.setActiveObject(obj); h.canvas.requestRenderAll() }
                          }}
                        >
                          {layerLabelOf(key)}
                        </button>
                        <span className="flex flex-col">
                          <button type="button" aria-label={`Naik ${layerLabelOf(key)}`} disabled={!canMoveUp} onClick={() => { if (moveUnit(h, key, 1)) commit() }} className="text-slate-500 disabled:opacity-30">
                            <ChevronUp size={15} />
                          </button>
                          <button type="button" aria-label={`Turun ${layerLabelOf(key)}`} disabled={!canMoveDown} onClick={() => { if (moveUnit(h, key, -1)) commit() }} className="text-slate-500 disabled:opacity-30">
                            <ChevronDown size={15} />
                          </button>
                        </span>
                        <button
                          type="button"
                          aria-label={`Menu ${layerLabelOf(key)}`}
                          onClick={() => { setMenuKey(menuKey === key ? null : key); setSelectedKey(key) }}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100"
                        >
                          <MoreVertical size={16} />
                        </button>
                        {menuKey === key && obj && (
                          <div className="absolute right-2 z-20 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg" role="menu">
                            {renameKey === key ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault()
                                  if (renameValue.trim()) {
                                    h.customNames[key] = renameValue.trim()
                                    commit()
                                  }
                                  setRenameKey(null)
                                }}
                                className="flex gap-1 p-1"
                              >
                                <input
                                  autoFocus
                                  value={renameValue}
                                  onChange={(e) => setRenameValue(e.target.value)}
                                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                                  aria-label="Nama layer baru"
                                />
                                <Button size="sm" type="submit">OK</Button>
                              </form>
                            ) : (
                              <>
                                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100" onClick={() => { setRenameKey(key); setRenameValue(layerLabelOf(key)); }}>Ubah nama</button>
                                {isTextObj(obj) && (
                                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100" onClick={() => { setMenuKey(null); setSelectedKey(key); setTab('teks') }}>Edit teks</button>
                                )}
                                {isExtraObj(h, obj) && (
                                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100" onClick={() => { const copy = duplicateObject(h, obj); if (copy) { h.canvas.setActiveObject(copy); setSelectedKey(rowKeyFor(h, copy)); } setMenuKey(null); commit() }}>Gandakan</button>
                                )}
                                {canMask(h, obj) && (
                                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100" onClick={() => { toggleMask(h, obj); setMenuKey(null); commit() }}>
                                    {((obj as unknown as { __maskFrame?: boolean }).__maskFrame) ? 'Lepas mask' : 'Jadikan mask'}
                                  </button>
                                )}
                                {canClip(h, obj) && (
                                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100" onClick={() => { toggleClip(h, obj); setMenuKey(null); commit() }}>
                                    {((obj as unknown as { __clipBelow?: boolean }).__clipBelow) ? 'Lepas clipping mask' : 'Clipping mask'}
                                  </button>
                                )}
                                {canMergeDown(h, obj) && (
                                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100" onClick={() => { setMenuKey(null); mergeDownSelected() }}>Gabung ke bawah</button>
                                )}
                                {isExtraObj(h, obj) && (
                                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-xs text-rose-600 hover:bg-rose-50" onClick={() => { setMenuKey(null); deleteSelected() }}>Hapus</button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                <p className="text-[11px] text-slate-400">Seret baris (≡) untuk mengubah urutan; ketuk ••• untuk rename, gandakan, mask, clipping mask, gabung ke bawah, atau hapus.</p>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <Button
              size="sm"
              variant="ghost"
              disabled={!ready}
              onClick={() => {
                const defaults = resolveEditDefaults(state, design)
                handleRef.current?.dispose()
                handleRef.current = null
                lastDocRef.current = null
                undoRef.current = []
                redoRef.current = []
                setEdit(defaults)
                setReady(false)
                setRebuildNonce((n) => n + 1)
                setDocVersion((v) => v + 1)
              }}
            >
              <RotateCcw size={14} /> Reset perubahan
            </Button>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>Batal</Button>
              <Button
                size="sm"
                onClick={() => void save()}
                disabled={saving || psdPending || !ready}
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
