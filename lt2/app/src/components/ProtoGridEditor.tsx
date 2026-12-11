/**
 * Editor Grid 20 Golden Ticket + Voucher — mesin prototipe (Fase 3
 * Tahap B). Kanvas Fabric adalah pratinjau (gridDesign). Tab Foto
 * (pilih sel 1–20, ganti foto dari foto pendaftaran pemenang sel itu,
 * zoom + seret per sel), Teks (override judul + tema live), Layer
 * (tampil/sembunyi + urutan unit). Simpan lewat saveEditedDesign →
 * generateGridRows, tanpa auto-download.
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
import { resolveEditDefaults, saveEditedDesign } from '../lib/designEdit'
import { effectiveTemplate, gridWinnerEntries } from '../lib/assetGenerator'
import { bytesToDataUrl, getEvent } from '../lib/utils'
import { fetchPhotoDataUrlTimed, PHOTO_LOAD_TIMEOUT_MS } from '../lib/gasPhoto'
import type { DesignEdit, GeneratedDesign, PhotoFit, Registration } from '../types'
import {
  GRID_DEFS, applyGridLayerOrder, clampGridPhoto, fitGridPhoto, gridMinZoomPct,
  gridZoomPct, isGridType, setGridPhoto, setGridText, setGridZoomPct,
  type GridType, type ProtoGridHandle,
} from '../lib/protoEngine/gridDesign'
import { buildGridPsd } from '../lib/protoEngine/psdWriter'
import {
  createProtoGrid, exportGridPng, gridTransformToPhotoFit, loadPhotoImage,
} from '../lib/protoEngine/render'

interface ProtoGridEditorProps {
  design: GeneratedDesign | null
  onClose: () => void
  onSaved?: () => void
}

type GridTab = 'foto' | 'teks' | 'layer'

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body?.appendChild(a)
  a.click()
  a.remove()
}

export function ProtoGridEditor({ design, onClose, onSaved }: ProtoGridEditorProps) {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<DesignEdit>(() => (design ? resolveEditDefaults(state, design) : {}))
  const [regsById, setRegsById] = useState<Record<string, Registration>>({})
  const [loadingIds, setLoadingIds] = useState<ReadonlySet<string>>(new Set())
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set())
  const [tab, setTab] = useState<GridTab>('foto')
  const [cell, setCell] = useState(0)
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(false)
  const [canvasError, setCanvasError] = useState<string | null>(null)
  const [docVersion, setDocVersion] = useState(0)
  const canvasBoxRef = useRef<HTMLDivElement | null>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<ProtoGridHandle | null>(null)
  const builtForDesignRef = useRef<string | null>(null)
  const designId = design?.id

  const gridType: GridType = design && isGridType(design.templateType) ? design.templateType : 'GRID_20_GOLDEN_TICKET'
  const gridDef = GRID_DEFS[gridType]
  const event = design ? getEvent(state.events, design.eventId) : undefined
  const template = useMemo(
    () => (design ? effectiveTemplate(event, design.templateType) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, design?.templateType],
  )
  const entries = useMemo(
    () => (design ? gridWinnerEntries(state, design.eventId, gridType).entries : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [designId, gridType],
  )
  const titleDefault = gridType === 'GRID_20_GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN'
  const titleValue = edit.textOverrides?.predikat_juara ?? titleDefault
  const temaValue = edit.textOverrides?.tema_event ?? event?.theme ?? ''

  const aliveRef = useRef(true)
  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  const loadPhoto = useCallback(async (regId: string, photoId: string, alive: () => boolean): Promise<boolean> => {
    if (!photoId) return false
    setLoadingIds((prev) => new Set(prev).add(photoId))
    const url = await fetchPhotoDataUrlTimed(photoId, PHOTO_LOAD_TIMEOUT_MS)
    if (!alive()) return false
    setLoadingIds((prev) => { const next = new Set(prev); next.delete(photoId); return next })
    if (url) {
      setFailedIds((prev) => { const next = new Set(prev); next.delete(photoId); return next })
      setRegsById((prev) => {
        const reg = prev[regId]
        if (!reg) return prev
        return { ...prev, [regId]: { ...reg, photos: reg.photos.map((p) => (p.id === photoId ? { ...p, rawPhotoUrl: url } : p)) } }
      })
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
    setCell(0)
    setReady(false)
    setCanvasError(null)
    handleRef.current?.dispose()
    handleRef.current = null
    builtForDesignRef.current = null
    const initialRegs: Record<string, Registration> = {}
    for (const e of entries) initialRegs[e.reg.id] = e.reg
    setRegsById(initialRegs)
    let cancelled = false
    const alive = () => !cancelled && aliveRef.current
    void (async () => {
      // Foto terpilih tiap sel dulu (kanvas), alternatif menyusul.
      await Promise.all(entries.map(async (e, i) => {
        const wantedId = initialEdit.protoGridDoc?.photoIds?.[i] ?? e.photoId
        const photo = e.reg.photos.find((p) => p.id === wantedId) ?? e.reg.photos.find((p) => p.id === e.photoId)
        if (photo && !photo.rawPhotoUrl) await loadPhoto(e.reg.id, photo.id, alive)
      }))
      if (!alive()) return
      await Promise.all(entries.flatMap((e) =>
        e.reg.photos.filter((p) => !p.rawPhotoUrl).map((p) => loadPhoto(e.reg.id, p.id, alive)),
      ))
    })()
    return () => {
      cancelled = true
      handleRef.current?.dispose()
      handleRef.current = null
      builtForDesignRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId])

  const photoUrlOf = useCallback((index: number): string => {
    const entry = entries[index]
    if (!entry) return ''
    const reg = regsById[entry.reg.id] ?? entry.reg
    const wantedId = edit.protoGridDoc?.photoIds?.[index] ?? entry.photoId
    const photo = reg.photos.find((p) => p.id === wantedId) ?? reg.photos.find((p) => p.id === entry.photoId)
    return photo?.rawPhotoUrl ?? ''
  }, [entries, regsById, edit.protoGridDoc?.photoIds])

  const fitCanvasToBox = useCallback(() => {
    const box = canvasBoxRef.current
    const h = handleRef.current
    if (!box || !h) return
    const r = box.getBoundingClientRect()
    const scale = Math.max(0.05, Math.min(r.width / gridDef.width, r.height / gridDef.height))
    h.canvas.setDimensions({ width: Math.round(gridDef.width * scale), height: Math.round(gridDef.height * scale) })
    h.canvas.setZoom(scale)
    h.canvas.requestRenderAll()
  }, [gridDef.width, gridDef.height])

  const urlsKey = entries.map((_, i) => photoUrlOf(i) ? '1' : '0').join('')
  const photoIdsKey = (edit.protoGridDoc?.photoIds ?? []).join(',')

  useEffect(() => {
    if (!design) return
    const el = canvasElRef.current
    if (!el) return
    let cancelled = false
    void (async () => {
      try {
        const existing = handleRef.current
        if (existing && builtForDesignRef.current === designId) {
          // Foto sel yang baru ter-resolve / diganti: pasang ulang sel itu.
          let changed = false
          for (let i = 0; i < entries.length; i++) {
            const wantedId = edit.protoGridDoc?.photoIds?.[i] ?? entries[i].photoId
            if (existing.photoIds[i] === wantedId && existing.photos[i]) continue
            const url = photoUrlOf(i)
            if (!url) continue
            const img = await loadPhotoImage(url)
            if (cancelled) return
            setGridPhoto(existing, i, img, wantedId)
            fitGridPhoto(existing, i)
            changed = true
          }
          if (changed) {
            existing.canvas.requestRenderAll()
            setDocVersion((v) => v + 1)
          }
          return
        }
        existing?.dispose()
        handleRef.current = null
        const initialEdit = resolveEditDefaults(state, design)
        const { handle: h } = await createProtoGrid(el, gridType, {
          photoDataUrls: entries.map((_, i) => photoUrlOf(i)),
          photoIds: entries.map((e, i) => initialEdit.protoGridDoc?.photoIds?.[i] ?? e.photoId),
          title: initialEdit.textOverrides?.predikat_juara ?? titleDefault,
          tema: initialEdit.textOverrides?.tema_event ?? event?.theme ?? '',
          eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
          layerFonts: template?.layoutConfig?.layerFonts,
          photoFits: initialEdit.protoGridDoc?.photoFits,
        }, { doc: initialEdit.protoGridDoc })
        if (cancelled) { h.dispose(); return }
        handleRef.current = h
        builtForDesignRef.current = designId ?? null
        h.canvas.on('object:modified', (opt: { target?: unknown }) => {
          const idx = h.photos.findIndex((p) => p && p === opt.target)
          if (idx >= 0) clampGridPhoto(h, idx)
          h.canvas.requestRenderAll()
          setDocVersion((v) => v + 1)
        })
        h.canvas.on('selection:created', (opt: { selected?: unknown[] }) => {
          const idx = h.photos.findIndex((p) => p && opt.selected?.includes(p))
          if (idx >= 0) setCell(idx)
        })
        fitCanvasToBox()
        setReady(true)
      } catch (e) {
        if (!cancelled) setCanvasError(e instanceof Error ? e.message : 'Kanvas gagal dibuat.')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, urlsKey, photoIdsKey])

  useEffect(() => {
    if (!ready) return
    fitCanvasToBox()
    const box = canvasBoxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => fitCanvasToBox())
    observer.observe(box)
    return () => observer.disconnect()
  }, [ready, fitCanvasToBox])

  const selectedEntry = entries[cell]
  const selectedReg = selectedEntry ? (regsById[selectedEntry.reg.id] ?? selectedEntry.reg) : undefined
  const selectedPhotoId = edit.protoGridDoc?.photoIds?.[cell] ?? selectedEntry?.photoId

  const choosePhoto = (photoId: string) => {
    if (!selectedEntry || photoId === selectedPhotoId) return
    setEdit((prev) => {
      const photoIds = [...(prev.protoGridDoc?.photoIds ?? entries.map((e) => e.photoId))]
      photoIds[cell] = photoId
      return { ...prev, protoGridDoc: { ...prev.protoGridDoc, photoIds } }
    })
  }

  const setTextOverride = (key: 'predikat_juara' | 'tema_event', value: string) => {
    const h = handleRef.current
    if (h) {
      if (key === 'predikat_juara') setGridText(h, 'judul_grid', value.trim() || titleDefault)
      else setGridText(h, 'tema_event', value.trim() || event?.theme || 'Sadar Kamera')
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
    try { downloadDataUrl(exportGridPng(h), `${design?.title ?? 'desain'}.png`) }
    catch { toast('Gagal mengunduh PNG.', 'error') }
  }
  const downloadPsd = () => {
    const h = handleRef.current
    if (!h) return
    try { downloadDataUrl(bytesToDataUrl(buildGridPsd(h), 'image/vnd.adobe.photoshop'), `${design?.title ?? 'desain'}.psd`) }
    catch { toast('Gagal mengunduh PSD.', 'error') }
  }

  const liveDesign = design ? ((state.generatedDesigns ?? []).find((d) => d.id === design.id) ?? design) : null
  const psdPending = liveDesign?.psdStatus === 'pending'

  const save = async () => {
    if (!design || saving || psdPending) return
    const h = handleRef.current
    let editToSave = edit
    if (h) {
      const photoFits: PhotoFit[] = entries.map((_, i) => {
        const photo = h.photos[i]
        return photo
          ? gridTransformToPhotoFit(gridType, i, photo, gridMinZoomPct(h, i) / 100)
          : (edit.protoGridDoc?.photoFits?.[i] ?? { dx: 0, dy: 0, zoom: 1 })
      })
      editToSave = {
        ...edit,
        protoGridDoc: {
          layerOrder: [...h.layerOrder],
          hiddenUnits: [...h.hiddenUnits],
          photoIds: entries.map((e, i) => h.photoIds[i] ?? e.photoId),
          photoFits,
        },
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
  const zoom = h ? gridZoomPct(h, cell) : 100
  const minZoom = h ? gridMinZoomPct(h, cell) : 100
  const layerKeys = h ? [...h.layerOrder].reverse() : []

  const moveUnit = (key: string, dir: 1 | -1) => {
    if (!h) return
    const i = h.layerOrder.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= h.layerOrder.length) return
    ;[h.layerOrder[i], h.layerOrder[j]] = [h.layerOrder[j], h.layerOrder[i]]
    applyGridLayerOrder(h)
    setDocVersion((v) => v + 1)
  }
  const toggleUnit = (key: string) => {
    if (!h) return
    if (h.hiddenUnits.has(key)) h.hiddenUnits.delete(key)
    else h.hiddenUnits.add(key)
    applyGridLayerOrder(h)
    setDocVersion((v) => v + 1)
  }

  const tabs: { id: GridTab; label: string; icon: typeof ImageIcon }[] = [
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
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">Grid 20 · mesin baru · {gridDef.width}×{gridDef.height}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 pt-2">
        <div
          ref={canvasBoxRef}
          className="relative mx-auto flex min-h-0 w-full max-w-[420px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:max-w-[520px]"
          style={{ touchAction: 'none' }}
        >
          <canvas ref={canvasElRef} aria-label="Kanvas edit desain" className="absolute inset-0 h-full w-full" />
          {!ready && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-400">
              {canvasError ? <span>{canvasError}</span> : <><Loader2 size={18} className="animate-spin" /><span>Memuat foto…</span></>}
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
                  Pilih sel
                  <span className="ml-1 font-normal text-slate-400">— {entries.length} dari 20 sel terisi pemenang</span>
                </p>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {Array.from({ length: 20 }, (_, i) => {
                    const entry = entries[i]
                    const url = entry ? photoUrlOf(i) : ''
                    return (
                      <button
                        key={i} type="button" disabled={!entry}
                        aria-label={`Pilih sel ${i + 1}`}
                        aria-pressed={cell === i}
                        onClick={() => setCell(i)}
                        className={`relative h-14 w-12 shrink-0 overflow-hidden rounded-lg border-2 ${cell === i ? 'border-brand-600' : 'border-transparent'} ${entry ? '' : 'opacity-40'}`}
                        title={entry ? `Sel ${i + 1} — ${entry.reg.childFullName}` : `Sel ${i + 1} kosong`}
                      >
                        {url ? (
                          <PhotoImg photoId={entry.photoId} src={url} alt={`Sel ${i + 1}`} className="h-full w-full object-cover" eager />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center bg-slate-100 text-[10px] font-semibold text-slate-500">{i + 1}</span>
                        )}
                        <span className="absolute bottom-0 left-0 rounded-tr bg-black/50 px-1 text-[9px] font-bold text-white">{i + 1}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
              {selectedEntry && selectedReg && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">
                    Ganti foto sel {cell + 1} — {selectedReg.childFullName}
                    <span className="ml-1 font-normal text-slate-400">
                      {selectedReg.photos.length > 1
                        ? `pilih dari ${selectedReg.photos.length} foto pendaftaran`
                        : 'hanya ada 1 foto pendaftaran'}
                    </span>
                  </p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {selectedReg.photos.map((p) => {
                      const resolved = !!p.rawPhotoUrl
                      const failed = failedIds.has(p.id)
                      const loading = loadingIds.has(p.id)
                      const selected = selectedPhotoId === p.id
                      return (
                        <button
                          key={p.id} type="button"
                          disabled={loading}
                          aria-label={`Pilih foto ${p.photoIndex}`}
                          aria-pressed={selected}
                          onClick={() => {
                            if (resolved) choosePhoto(p.id)
                            else void loadPhoto(selectedReg.id, p.id, () => aliveRef.current)
                          }}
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
              )}
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-600">Zoom foto sel {cell + 1} — {zoom}% (seret foto di kanvas untuk geser)</span>
                <div className="mt-1 flex items-center gap-2">
                  <button type="button" aria-label="Perkecil" className="min-h-11 min-w-11 rounded-lg bg-slate-100" disabled={!h} onClick={() => { if (h) { setGridZoomPct(h, cell, zoom - 10); setDocVersion((v) => v + 1) } }}><Minus size={15} className="mx-auto" /></button>
                  <input
                    type="range" min={minZoom} max={350} value={zoom} disabled={!h}
                    className="min-w-0 flex-1"
                    onChange={(e) => { if (h) { setGridZoomPct(h, cell, Number(e.target.value)); setDocVersion((v) => v + 1) } }}
                  />
                  <button type="button" aria-label="Perbesar" className="min-h-11 min-w-11 rounded-lg bg-slate-100" disabled={!h} onClick={() => { if (h) { setGridZoomPct(h, cell, zoom + 10); setDocVersion((v) => v + 1) } }}><Plus size={15} className="mx-auto" /></button>
                </div>
              </label>
              <Button size="sm" variant="ghost" type="button" disabled={!h} onClick={() => { if (h) { fitGridPhoto(h, cell); h.canvas.requestRenderAll(); setDocVersion((v) => v + 1) } }}>
                Pas-kan foto (cover)
              </Button>
            </div>
          )}
          {tab === 'teks' && (
            <div className="space-y-3 p-1">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-600">Judul grid</span>
                <Input className="mt-1 w-full" value={titleValue} onChange={(e) => setTextOverride('predikat_juara', e.target.value)} placeholder={titleDefault} />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-600">Tema event</span>
                <Input className="mt-1 w-full" value={temaValue} onChange={(e) => setTextOverride('tema_event', e.target.value)} placeholder={event?.theme ?? ''} />
              </label>
              <p className="text-[10px] leading-relaxed text-slate-500">Kosongkan untuk kembali ke data asli. Judul/tema panjang otomatis mengecil agar muat satu baris.</p>
            </div>
          )}
          {tab === 'layer' && h && (
            <div className="space-y-1 p-1">
              {layerKeys.map((key) => {
                const hidden = h.hiddenUnits.has(key)
                return (
                  <div key={key} className="flex items-center gap-1 rounded-lg border border-slate-100 px-2 py-1">
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700">{gridDef.unitLabels[key] ?? key}</span>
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
    </Modal>
  )
}
