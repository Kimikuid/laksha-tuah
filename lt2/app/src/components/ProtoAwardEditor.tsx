/**
 * Editor E-Sertifikat + Stiker Piala — mesin prototipe (Fase 3 Tahap A).
 * Kanvas Fabric adalah pratinjau (awardDesign). Tab Foto (ganti foto +
 * zoom + seret; sertifikat boleh tanpa foto), Teks (override nama +
 * predikat live), Layer (tampil/sembunyi + urutan unit). Simpan lewat
 * saveEditedDesign → generateAwardRows, tanpa auto-download.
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
  AWARD_DEFS, applyAwardLayerOrder, clampAwardPhoto, fitAwardPhoto, isAwardType,
  awardMinZoomPct, awardZoomPct, setAwardPhoto, setAwardText, setAwardZoomPct,
  type AwardType, type ProtoAwardHandle,
} from '../lib/protoEngine/awardDesign'
import { buildAwardPsd } from '../lib/protoEngine/psdWriter'
import { formatTanggalSertifikat } from '../lib/protoEngine/generateAward'
import {
  awardTransformToPhotoFit, createProtoAward, exportAwardPng, loadPhotoImage,
} from '../lib/protoEngine/render'

interface ProtoAwardEditorProps {
  design: GeneratedDesign | null
  onClose: () => void
  onSaved?: () => void
}

type AwardTab = 'foto' | 'teks' | 'layer'

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body?.appendChild(a)
  a.click()
  a.remove()
}

export function ProtoAwardEditor({ design, onClose, onSaved }: ProtoAwardEditorProps) {
  const { state, saveGeneratedDesign, gasRefreshing } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<DesignEdit>(() => (design ? resolveEditDefaults(state, design) : {}))
  const [reg, setReg] = useState<Registration | null>(null)
  const [loadingIds, setLoadingIds] = useState<ReadonlySet<string>>(new Set())
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set())
  const [tab, setTab] = useState<AwardTab>('foto')
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(false)
  const [canvasError, setCanvasError] = useState<string | null>(null)
  const [docVersion, setDocVersion] = useState(0)
  const canvasBoxRef = useRef<HTMLDivElement | null>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<ProtoAwardHandle | null>(null)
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
  const winner = design ? state.winners.find((w) => `${w.id}-stiker` === design.variant) : undefined
  const selectedPhoto = useMemo(() => {
    if (!reg) return undefined
    return reg.photos.find((p) => p.id === edit.photoId) ?? reg.photos[0]
  }, [reg, edit.photoId])
  const selectedReady = !!selectedPhoto?.rawPhotoUrl
  const selectedFailed = !!selectedPhoto && !selectedReady && failedIds.has(selectedPhoto.id)
  const selectedLoading = !!reg && reg.photos.length > 0 && !selectedReady && !selectedFailed

  const nameValue = edit.textOverrides?.nama_anak ?? reg?.childFullName ?? ''
  const awardType: AwardType = design && isAwardType(design.templateType) ? design.templateType : 'E_CERTIFICATE'
  const awardDef = AWARD_DEFS[awardType]
  const predicateDefault = winner?.awardTitle
    ?? (awardType === 'E_CERTIFICATE' ? 'Sertifikat Partisipasi' : 'PESERTA ANTI ZONK')
  const predicateValue = edit.textOverrides?.predikat_juara ?? predicateDefault

  const fitCanvasToBox = useCallback(() => {
    const box = canvasBoxRef.current
    const h = handleRef.current
    if (!box || !h) return
    const r = box.getBoundingClientRect()
    const scale = Math.max(0.05, Math.min(r.width / awardDef.width, r.height / awardDef.height))
    h.canvas.setDimensions({ width: Math.round(awardDef.width * scale), height: Math.round(awardDef.height * scale) })
    h.canvas.setZoom(scale)
    h.canvas.requestRenderAll()
  }, [])

  useEffect(() => {
    if (!design || !reg || (awardDef.photoRequired && !selectedPhoto?.rawPhotoUrl)) return
    const el = canvasElRef.current
    if (!el) return
    let cancelled = false
    const url = selectedPhoto?.rawPhotoUrl
    const photoId = selectedPhoto?.id ?? ''
    void (async () => {
      try {
        const existing = handleRef.current
        if (existing && builtForDesignRef.current === designId) {
          if (existing.photoId === photoId || !url) return
          const img = await loadPhotoImage(url)
          if (cancelled) return
          setAwardPhoto(existing, img, photoId)
          fitAwardPhoto(existing)
          existing.canvas.requestRenderAll()
          setDocVersion((v) => v + 1)
          return
        }
        existing?.dispose()
        handleRef.current = null
        const initialEdit = resolveEditDefaults(state, design)
        const h = await createProtoAward(el, awardType, {
          photoDataUrl: url,
          photoId,
          name: nameValue || 'Nama Peserta',
          predicate: predicateValue,
          nomor: reg.participantNumber ? `#${padNumber(reg.participantNumber)}` : '',
          kategori: reg.category,
          tema: event?.theme ?? '',
          usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
          domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
          tanggal: formatTanggalSertifikat(event?.announcementDate),
          eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
          layerFonts: template?.layoutConfig?.layerFonts,
          photoFit: initialEdit.photoFit,
        }, { doc: initialEdit.protoAwardDoc })
        if (cancelled) { h.dispose(); return }
        handleRef.current = h
        builtForDesignRef.current = designId ?? null
        h.canvas.on('object:modified', () => {
          clampAwardPhoto(h)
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
  }, [designId, selectedPhoto?.rawPhotoUrl, reg?.id])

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

  /** Ganti foto dari foto pendaftaran: foto baru tampil dengan cover-fit
   *  awal (setAwardPhoto + fitAwardPhoto), ikut tersimpan lewat edit.photoId. */
  const choosePhoto = (photoId: string) => {
    if (photoId === edit.photoId) return
    setEdit((prev) => ({ ...prev, photoId }))
  }

  const setTextOverride = (key: 'nama_anak' | 'predikat_juara', value: string) => {
    const h = handleRef.current
    if (h) {
      if (key === 'nama_anak') setAwardText(h, 'nama_anak', value.trim() || reg?.childFullName || 'Nama Peserta')
      else setAwardText(h, 'predikat_juara', value.trim() || predicateDefault)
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
    try { downloadDataUrl(exportAwardPng(h), `${design?.title ?? 'desain'}.png`) }
    catch { toast('Gagal mengunduh PNG.', 'error') }
  }
  const downloadPsd = () => {
    const h = handleRef.current
    if (!h) return
    try { downloadDataUrl(bytesToDataUrl(buildAwardPsd(h), 'image/vnd.adobe.photoshop'), `${design?.title ?? 'desain'}.psd`) }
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
        ? awardTransformToPhotoFit(awardType, h.photo, awardMinZoomPct(h) / 100)
        : undefined
      editToSave = {
        ...edit,
        protoAwardDoc: { layerOrder: [...h.layerOrder], hiddenUnits: [...h.hiddenUnits] },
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
  const zoom = h ? awardZoomPct(h) : 100
  const minZoom = h ? awardMinZoomPct(h) : 100
  const layerKeys = h ? [...h.layerOrder].reverse() : []

  const moveUnit = (key: string, dir: 1 | -1) => {
    if (!h) return
    const i = h.layerOrder.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= h.layerOrder.length) return
    ;[h.layerOrder[i], h.layerOrder[j]] = [h.layerOrder[j], h.layerOrder[i]]
    applyAwardLayerOrder(h)
    setDocVersion((v) => v + 1)
  }
  const toggleUnit = (key: string) => {
    if (!h) return
    if (h.hiddenUnits.has(key)) h.hiddenUnits.delete(key)
    else h.hiddenUnits.add(key)
    applyAwardLayerOrder(h)
    setDocVersion((v) => v + 1)
  }

  const tabs: { id: AwardTab; label: string; icon: typeof ImageIcon }[] = [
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
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">{awardType === 'E_CERTIFICATE' ? 'E-Sertifikat' : 'Stiker Piala'} · mesin baru · {awardDef.width}×{awardDef.height}</span>
      </div>
      {!reg && <EditorRegMissing refreshing={gasRefreshing} onRetry={() => setRetryNonce((n) => n + 1)} />}
      {reg && awardDef.photoRequired && reg.photos.length === 0 && (
        <p className="mt-2 shrink-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — peserta ini tidak punya foto.</p>
      )}
      {reg && (!awardDef.photoRequired || reg.photos.length > 0) && (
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
            <canvas ref={canvasElRef} aria-label="Kanvas edit desain" className="absolute inset-0 h-full w-full" />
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
                        ? `— pilih dari ${reg.photos.length} foto pendaftaran`
                        : reg.photos.length === 1 ? '— hanya ada 1 foto pendaftaran' : '— belum ada foto pendaftaran (sertifikat tetap bisa dibuat)'}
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
                    <button type="button" aria-label="Perkecil" className="min-h-11 min-w-11 rounded-lg bg-slate-100" disabled={!h} onClick={() => { if (h) { setAwardZoomPct(h, zoom - 10); setDocVersion((v) => v + 1) } }}><Minus size={15} className="mx-auto" /></button>
                    <input
                      type="range" min={minZoom} max={350} value={zoom} disabled={!h}
                      className="min-w-0 flex-1"
                      onChange={(e) => { if (h) { setAwardZoomPct(h, Number(e.target.value)); setDocVersion((v) => v + 1) } }}
                    />
                    <button type="button" aria-label="Perbesar" className="min-h-11 min-w-11 rounded-lg bg-slate-100" disabled={!h} onClick={() => { if (h) { setAwardZoomPct(h, zoom + 10); setDocVersion((v) => v + 1) } }}><Plus size={15} className="mx-auto" /></button>
                  </div>
                </label>
                <Button size="sm" variant="ghost" type="button" disabled={!h} onClick={() => { if (h) { fitAwardPhoto(h); h.canvas.requestRenderAll(); setDocVersion((v) => v + 1) } }}>
                  Pas-kan foto (cover)
                </Button>
              </div>
            )}
            {tab === 'teks' && (
              <div className="space-y-3 p-1">
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Nama peserta</span>
                  <Input className="mt-1 w-full" value={nameValue} onChange={(e) => setTextOverride('nama_anak', e.target.value)} placeholder={reg.childFullName} />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Predikat juara</span>
                  <Input className="mt-1 w-full" value={predicateValue} onChange={(e) => setTextOverride('predikat_juara', e.target.value)} placeholder={predicateDefault} />
                </label>
                <p className="text-[10px] leading-relaxed text-slate-500">Kosongkan untuk kembali ke data asli. Nama/predikat panjang otomatis mengecil agar muat.</p>
              </div>
            )}
            {tab === 'layer' && h && (
              <div className="space-y-1 p-1">
                {layerKeys.map((key) => {
                  const hidden = h.hiddenUnits.has(key)
                  return (
                    <div key={key} className="flex items-center gap-1 rounded-lg border border-slate-100 px-2 py-1">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700">{awardDef.unitLabels[key] ?? key}</span>
                      <button type="button" aria-label="Naikkan layer" className="min-h-9 min-w-9 rounded bg-slate-50 disabled:opacity-40" onClick={() => moveUnit(key, 1)}><ChevronUp size={14} className="mx-auto" /></button>
                      <button type="button" aria-label="Turunkan layer" className="min-h-9 min-w-9 rounded bg-slate-50 disabled:opacity-40" onClick={() => moveUnit(key, -1)}><ChevronDown size={14} className="mx-auto" /></button>
                      <button type="button" aria-label={hidden ? 'Tampilkan layer' : 'Sembunyikan layer'} className="min-h-9 min-w-9 rounded bg-slate-50 disabled:opacity-40" onClick={() => toggleUnit(key)}>
                        {hidden ? <EyeOff size={14} className="mx-auto" /> : <Eye size={14} className="mx-auto" />}
                      </button>
                    </div>
                  )
                })}
                <p className="text-[10px] leading-relaxed text-slate-500">Urutan + tampil/sembunyi unit ikut tersimpan dan tercermin di PSD.</p>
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
