/**
 * Editor Poster Pemenang — mesin prototipe (Fase 2, 2026-12-11).
 *
 * Kanvas Fabric ADALAH pratinjau: poster 1080×1350 dibangun dari
 * buildProtoPoster (artwork ekstraksi master + arc predikat per huruf +
 * foto arch). Tab Foto (pilih foto + zoom, foto bisa diseret di kanvas),
 * Teks (override nama + predikat, arc dibangun ulang live), Layer
 * (tampil/sembunyi + urutan unit). Simpan menangkap protoPosterDoc +
 * PhotoFit + override teks, render penuh lewat generatePosterRows
 * (saveEditedDesign) — mengganti desain lama, tanpa auto-download.
 * Semua hook sebelum early return (pelajaran React #310).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown, ChevronUp, Download, Eye, EyeOff, FileDown, Image as ImageIcon,
  Layers, Loader2, Minus, Plus, Type,
} from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Input, Modal, useToast } from './ui'
import { PhotoImg } from './PhotoImg'
import { EditorRegMissing } from './EditorRegMissing'
import { registrationOfDesign, resolveEditDefaults, saveEditedDesign } from '../lib/designEdit'
import { effectiveTemplate } from '../lib/assetGenerator'
import { bytesToDataUrl, getEvent, padNumber } from '../lib/utils'
import { fetchPhotoDataUrlTimed, PHOTO_LOAD_TIMEOUT_MS } from '../lib/gasPhoto'
import type { DesignEdit, GeneratedDesign, PhotoFit, Registration } from '../types'
import {
  POSTER_H, POSTER_UNIT_LABELS, POSTER_W, applyPosterLayerOrder, clampPosterPhoto,
  fitPosterPhoto, posterMinZoomPct, posterZoomPct, setPosterName, setPosterPhoto,
  setPosterPredicate, setPosterZoomPct, type ProtoPosterHandle,
} from '../lib/protoEngine/posterDesign'
import { buildPosterPsd } from '../lib/protoEngine/psdWriter'
import {
  createProtoPoster, exportPosterPng, loadPhotoImage, posterTransformToPhotoFit,
} from '../lib/protoEngine/render'

interface ProtoPosterEditorProps {
  design: GeneratedDesign | null
  onClose: () => void
  onSaved?: () => void
}

type PosterTab = 'foto' | 'teks' | 'layer'

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body?.appendChild(a)
  a.click()
  a.remove()
}

export function ProtoPosterEditor({ design, onClose, onSaved }: ProtoPosterEditorProps) {
  const { state, saveGeneratedDesign, gasRefreshing } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<DesignEdit>(() => (design ? resolveEditDefaults(state, design) : {}))
  const [reg, setReg] = useState<Registration | null>(null)
  const [loadingIds, setLoadingIds] = useState<ReadonlySet<string>>(new Set())
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set())
  const [tab, setTab] = useState<PosterTab>('foto')
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(false)
  const [canvasError, setCanvasError] = useState<string | null>(null)
  const [docVersion, setDocVersion] = useState(0)
  const canvasBoxRef = useRef<HTMLDivElement | null>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<ProtoPosterHandle | null>(null)
  const builtForDesignRef = useRef<string | null>(null)
  const designId = design?.id
  const ownerId = design ? registrationOfDesign(state, design)?.id : undefined
  const [retryNonce, setRetryNonce] = useState(0)

  const aliveRef = useRef(true)
  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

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

  useEffect(() => {
    if (!design) return
    const initialEdit = resolveEditDefaults(state, design)
    setEdit(initialEdit)
    setTab('foto')
    setReady(false)
    setCanvasError(null)
    handleRef.current?.dispose()
    handleRef.current = null
    builtForDesignRef.current = null
    const owner = registrationOfDesign(state, design)
    if (!owner) { setReg(null); return }
    setReg(owner)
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
  const winner = design ? state.winners.find((w) => `${w.id}-poster` === design.variant) : undefined
  const selectedPhoto = useMemo(() => {
    if (!reg) return undefined
    return reg.photos.find((p) => p.id === edit.photoId) ?? reg.photos[0]
  }, [reg, edit.photoId])
  const selectedReady = !!selectedPhoto?.rawPhotoUrl
  const selectedFailed = !!selectedPhoto && !selectedReady && failedIds.has(selectedPhoto.id)
  const selectedLoading = !!reg && reg.photos.length > 0 && !selectedReady && !selectedFailed

  const nameValue = edit.textOverrides?.nama_anak ?? reg?.childFullName ?? ''
  const predicateValue = edit.textOverrides?.predikat_juara ?? winner?.awardTitle ?? 'Pemenang'

  const fitCanvasToBox = useCallback(() => {
    const box = canvasBoxRef.current
    const h = handleRef.current
    if (!box || !h) return
    const r = box.getBoundingClientRect()
    const scale = Math.max(0.05, Math.min(r.width / POSTER_W, r.height / POSTER_H))
    h.canvas.setDimensions({ width: Math.round(POSTER_W * scale), height: Math.round(POSTER_H * scale) })
    h.canvas.setZoom(scale)
    h.canvas.requestRenderAll()
  }, [])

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
        if (existing && builtForDesignRef.current === designId) {
          if (existing.photoId === photoId) return
          const img = await loadPhotoImage(url)
          if (cancelled) return
          setPosterPhoto(existing, img, photoId)
          fitPosterPhoto(existing)
          existing.canvas.requestRenderAll()
          setDocVersion((v) => v + 1)
          return
        }
        existing?.dispose()
        handleRef.current = null
        const initialEdit = resolveEditDefaults(state, design)
        const h = await createProtoPoster(el, {
          photoDataUrl: url,
          photoId,
          name: nameValue || 'Nama Pemenang',
          predicate: predicateValue,
          nomor: reg.participantNumber ? `#${padNumber(reg.participantNumber)}` : '',
          kategori: reg.category,
          tema: event?.theme ?? '',
          usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
          domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
          layerFonts: template?.layoutConfig?.layerFonts,
          photoFit: initialEdit.photoFit,
        }, { doc: initialEdit.protoPosterDoc })
        if (cancelled) { h.dispose(); return }
        handleRef.current = h
        builtForDesignRef.current = designId ?? null
        h.canvas.on('object:modified', () => {
          clampPosterPhoto(h)
          h.canvas.requestRenderAll()
          setDocVersion((v) => v + 1)
        })
        fitCanvasToBox()
        setReady(true)
      } catch (e) {
        if (!cancelled) setCanvasError(e instanceof Error ? e.message : 'Kanvas gagal dibuat.')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, selectedPhoto?.rawPhotoUrl])

  useEffect(() => {
    if (!ready) return
    fitCanvasToBox()
    const box = canvasBoxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => fitCanvasToBox())
    observer.observe(box)
    return () => observer.disconnect()
  }, [ready, fitCanvasToBox])

  const retryPhoto = (photoId?: string) => {
    const id = photoId ?? edit.photoId ?? reg?.photos[0]?.id
    if (id) void loadPhoto(id, () => aliveRef.current)
  }

  /** Ganti foto poster dari foto pendaftaran pemenang (pola editor frame):
   *  foto baru tampil di arch dengan cover-fit awal (efek kanvas
   *  setPosterPhoto + fitPosterPhoto), ikut tersimpan lewat edit.photoId. */
  const choosePhoto = (photoId: string) => {
    if (photoId === edit.photoId) return
    setEdit((prev) => ({ ...prev, photoId }))
  }

  const setTextOverride = (key: 'nama_anak' | 'predikat_juara', value: string) => {
    const h = handleRef.current
    if (h) {
      if (key === 'nama_anak') setPosterName(h, value.trim() || reg?.childFullName || 'Nama Pemenang')
      else setPosterPredicate(h, value.trim() || winner?.awardTitle || 'Pemenang')
    }
    setEdit((prev) => {
      const next = { ...(prev.textOverrides ?? {}) }
      if (value.trim() === '') delete next[key]
      else next[key] = value
      return { ...prev, textOverrides: next }
    })
  }

  const downloadPng = () => {
    const h = handleRef.current
    if (!h) return
    try { downloadDataUrl(exportPosterPng(h), `${design?.title ?? 'poster'}.png`) }
    catch { toast('Gagal mengunduh PNG.', 'error') }
  }
  const downloadPsd = () => {
    const h = handleRef.current
    if (!h) return
    try { downloadDataUrl(bytesToDataUrl(buildPosterPsd(h), 'image/vnd.adobe.photoshop'), `${design?.title ?? 'poster'}.psd`) }
    catch { toast('Gagal mengunduh PSD.', 'error') }
  }

  const liveDesign = design ? ((state.generatedDesigns ?? []).find((d) => d.id === design.id) ?? design) : null
  const psdPending = liveDesign?.psdStatus === 'pending'

  const save = async () => {
    if (!design || saving || psdPending) return
    const h = handleRef.current
    let editToSave = edit
    if (h) {
      const photoFit: PhotoFit | undefined = h.photo
        ? posterTransformToPhotoFit(h.photo, posterMinZoomPct(h) / 100)
        : undefined
      editToSave = {
        ...edit,
        protoPosterDoc: { layerOrder: [...h.layerOrder], hiddenUnits: [...h.hiddenUnits] },
        ...(photoFit ? { photoFit } : {}),
      }
    }
    setSaving(true)
    try {
      const res = await saveEditedDesign(state, design, editToSave, {
        saveDesign: saveGeneratedDesign,
        actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
      }, 0.05)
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

  const h = handleRef.current
  void docVersion
  const zoom = h ? posterZoomPct(h) : 100
  const minZoom = h ? posterMinZoomPct(h) : 100
  const layerKeys = h ? [...h.layerOrder].reverse() : []

  const moveUnit = (key: string, dir: 1 | -1) => {
    if (!h) return
    const i = h.layerOrder.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= h.layerOrder.length) return
    ;[h.layerOrder[i], h.layerOrder[j]] = [h.layerOrder[j], h.layerOrder[i]]
    applyPosterLayerOrder(h)
    setDocVersion((v) => v + 1)
  }
  const toggleUnit = (key: string) => {
    if (!h || key === 'data') return
    if (h.hiddenUnits.has(key)) h.hiddenUnits.delete(key)
    else h.hiddenUnits.add(key)
    applyPosterLayerOrder(h)
    setDocVersion((v) => v + 1)
  }

  const tabs: { id: PosterTab; label: string; icon: typeof ImageIcon }[] = [
    { id: 'foto', label: 'Foto', icon: ImageIcon },
    { id: 'teks', label: 'Teks', icon: Type },
    { id: 'layer', label: 'Layer', icon: Layers },
  ]

  if (!design) return null

  return (
    <Modal open onClose={onClose} title={`Edit — ${design.title}`} fullScreen>
      <div className="flex shrink-0 flex-nowrap items-center gap-1 border-b border-slate-100 pb-2">
        <Button size="sm" variant="ghost" type="button" onClick={downloadPng} disabled={!ready} className="min-h-11 shrink-0">
          <Download size={14} /> <span className="hidden sm:inline">PNG</span>
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={downloadPsd} disabled={!ready} className="min-h-11 shrink-0">
          <FileDown size={14} /> <span className="hidden sm:inline">PSD</span>
        </Button>
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">Poster Pemenang · mesin baru · 1080×1350</span>
      </div>
      {!reg && <EditorRegMissing refreshing={gasRefreshing} onRetry={() => setRetryNonce((n) => n + 1)} />}
      {reg && reg.photos.length === 0 && (
        <p className="mt-2 shrink-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — peserta ini tidak punya foto.</p>
      )}
      {reg && reg.photos.length > 0 && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 pt-2">
          {selectedFailed && (
            <p className="shrink-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
              Foto utama gagal dimuat.{' '}
              <button type="button" className="font-semibold underline" onClick={() => retryPhoto()}>Coba lagi</button>
            </p>
          )}
          <div
            ref={canvasBoxRef}
            className="relative mx-auto flex min-h-0 w-full max-w-[420px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:max-w-[520px]"
            style={{ touchAction: 'none' }}
          >
            <canvas ref={canvasElRef} aria-label="Kanvas edit poster" className="absolute inset-0 h-full w-full" />
            {!ready && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-400">
                {selectedLoading ? (
                  <><Loader2 size={18} className="animate-spin" /><span>Memuat foto…</span></>
                ) : canvasError ? <span>{canvasError}</span> : 'Membuat kanvas…'}
              </div>
            )}
          </div>

          <div role="tablist" aria-label="Panel edit" className="grid shrink-0 gap-1 rounded-xl bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
            {tabs.map((t) => (
              <button
                key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold transition ${tab === t.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                <t.icon size={17} /> {t.label}
              </button>
            ))}
          </div>

          <div className="max-h-[24dvh] shrink-0 overflow-y-auto overscroll-contain">
            {tab === 'foto' && (
              <div className="space-y-3 p-1">
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">
                    Ganti foto
                    <span className="ml-1 font-normal text-slate-400">
                      {reg.photos.length > 1
                        ? `— pilih dari ${reg.photos.length} foto pendaftaran pemenang`
                        : '— pemenang ini hanya punya 1 foto pendaftaran'}
                    </span>
                  </p>
                  {/* Strip horizontal satu baris (pola editor frame): semua
                      foto terjangkau satu geseran, kanvas tetap dominan.
                      Foto belum ter-resolve: ketuk untuk coba lagi, bukan
                      dipilih diam-diam. */}
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {reg.photos.map((p) => {
                      const resolved = !!p.rawPhotoUrl
                      const failed = failedIds.has(p.id)
                      const loading = loadingIds.has(p.id)
                      const selected = selectedPhoto?.id === p.id
                      return (
                        <button
                          key={p.id} type="button"
                          disabled={loading}
                          aria-label={`Pilih foto ${p.photoIndex}`}
                          aria-pressed={selected}
                          onClick={() => { if (resolved) choosePhoto(p.id); else retryPhoto(p.id) }}
                          className={`relative h-16 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${selected ? 'border-brand-600' : 'border-transparent'} ${resolved ? '' : 'opacity-80'}`}
                          title={resolved ? `Foto ${p.photoIndex}` : failed ? `Foto ${p.photoIndex} gagal dimuat — ketuk untuk coba lagi` : `Foto ${p.photoIndex} masih dimuat…`}
                        >
                          {resolved ? (
                            <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-full w-full object-cover" eager />
                          ) : (
                            <span className="flex h-full w-full flex-col items-center justify-center bg-slate-100 text-[10px] font-medium text-slate-500">
                              {loading ? 'Memuat…' : failed ? 'Gagal' : 'Memuat…'}
                            </span>
                          )}
                          {loading && <Loader2 size={14} className="absolute inset-0 m-auto animate-spin text-white" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Zoom foto — {zoom}% (seret foto di kanvas untuk geser)</span>
                  <div className="mt-1 flex items-center gap-2">
                    <button type="button" aria-label="Perkecil" className="min-h-11 min-w-11 rounded-lg bg-slate-100" disabled={!h} onClick={() => { if (h) { setPosterZoomPct(h, zoom - 10); setDocVersion((v) => v + 1) } }}><Minus size={15} className="mx-auto" /></button>
                    <input
                      type="range" min={minZoom} max={350} value={zoom} disabled={!h}
                      className="min-w-0 flex-1"
                      onChange={(e) => { if (h) { setPosterZoomPct(h, Number(e.target.value)); setDocVersion((v) => v + 1) } }}
                    />
                    <button type="button" aria-label="Perbesar" className="min-h-11 min-w-11 rounded-lg bg-slate-100" disabled={!h} onClick={() => { if (h) { setPosterZoomPct(h, zoom + 10); setDocVersion((v) => v + 1) } }}><Plus size={15} className="mx-auto" /></button>
                  </div>
                </label>
                <Button size="sm" variant="ghost" type="button" disabled={!h} onClick={() => { if (h) { fitPosterPhoto(h); h.canvas.requestRenderAll(); setDocVersion((v) => v + 1) } }}>
                  Pas-kan foto (cover)
                </Button>
              </div>
            )}
            {tab === 'teks' && (
              <div className="space-y-3 p-1">
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Nama pemenang (plakat)</span>
                  <Input className="mt-1 w-full" value={nameValue} onChange={(e) => setTextOverride('nama_anak', e.target.value)} placeholder={reg.childFullName} />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Predikat juara (teks melengkung)</span>
                  <Input className="mt-1 w-full" value={predicateValue} onChange={(e) => setTextOverride('predikat_juara', e.target.value)} placeholder={winner?.awardTitle ?? 'Pemenang'} />
                </label>
                <p className="text-[10px] leading-relaxed text-slate-500">Kosongkan untuk kembali ke data asli. Predikat panjang otomatis mengecil mengikuti busur.</p>
              </div>
            )}
            {tab === 'layer' && h && (
              <div className="space-y-1 p-1">
                {layerKeys.map((key) => {
                  const hidden = key === 'data' || h.hiddenUnits.has(key)
                  return (
                    <div key={key} className="flex items-center gap-1 rounded-lg border border-slate-100 px-2 py-1">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700">{POSTER_UNIT_LABELS[key] ?? key}</span>
                      <button type="button" aria-label="Naikkan layer" className="min-h-9 min-w-9 rounded bg-slate-50 disabled:opacity-40" disabled={key === 'data'} onClick={() => moveUnit(key, 1)}><ChevronUp size={14} className="mx-auto" /></button>
                      <button type="button" aria-label="Turunkan layer" className="min-h-9 min-w-9 rounded bg-slate-50 disabled:opacity-40" disabled={key === 'data'} onClick={() => moveUnit(key, -1)}><ChevronDown size={14} className="mx-auto" /></button>
                      <button type="button" aria-label={hidden ? 'Tampilkan layer' : 'Sembunyikan layer'} className="min-h-9 min-w-9 rounded bg-slate-50 disabled:opacity-40" disabled={key === 'data'} onClick={() => toggleUnit(key)}>
                        {hidden ? <EyeOff size={14} className="mx-auto" /> : <Eye size={14} className="mx-auto" />}
                      </button>
                    </div>
                  )
                })}
                <p className="text-[10px] leading-relaxed text-slate-500">Data tersembunyi (nomor/kategori/tema/usia/domisili) selalu ikut di PSD sebagai layer hidden, seperti master lama.</p>
              </div>
            )}
          </div>

          <div className="flex shrink-0 gap-2 pb-1">
            <Button variant="ghost" type="button" onClick={onClose} className="min-h-11">Batal</Button>
            <Button type="button" onClick={() => void save()} disabled={!ready || saving || psdPending} className="min-h-11 min-w-0 flex-1">
              {saving ? <Loader2 size={15} className="animate-spin" /> : null}
              {psdPending ? 'PSD masih dibuat…' : 'Simpan hasil edit'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
