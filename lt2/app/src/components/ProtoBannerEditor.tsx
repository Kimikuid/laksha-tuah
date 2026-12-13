/**
 * Editor banner/slide 7 tipe — mesin prototipe (Fase 3 Tahap C).
 * Kanvas Fabric adalah pratinjau (bannerDesign). Tanpa foto peserta:
 * tab Teks (override tema live) + Layer (tampil/sembunyi + urutan
 * unit). Simpan lewat saveEditedDesign → generateBannerRows, tanpa
 * auto-download. Semua hook sebelum early return (React #310).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown, ChevronUp, Download, Eye, EyeOff, FileDown, Layers, Loader2, Type,
} from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Input, Modal, useToast } from './ui'
import { resolveEditDefaults, saveEditedDesign } from '../lib/designEdit'
import { effectiveTemplate, TEMPLATE_LABELS } from '../lib/assetGenerator'
import { bytesToDataUrl, enabledCategoriesOf, eventIg, getEvent, rupiah, totalPrizeCash } from '../lib/utils'
import { formatTanggalSertifikat } from '../lib/protoEngine/generateAward'
import type { DesignEdit, GeneratedDesign } from '../types'
import {
  BANNER_DEFS, applyBannerLayerOrder, isBannerType, setBannerTema,
  type BannerType, type ProtoBannerHandle,
} from '../lib/protoEngine/bannerDesign'
import { buildBannerPsd } from '../lib/protoEngine/psdWriter'
import { createProtoBanner, exportBannerPng } from '../lib/protoEngine/render'

interface ProtoBannerEditorProps {
  design: GeneratedDesign | null
  onClose: () => void
  onSaved?: () => void
}

type BannerTab = 'teks' | 'layer'

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body?.appendChild(a)
  a.click()
  a.remove()
}

export function ProtoBannerEditor({ design, onClose, onSaved }: ProtoBannerEditorProps) {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState<DesignEdit>(() => (design ? resolveEditDefaults(state, design) : {}))
  const [tab, setTab] = useState<BannerTab>('teks')
  const [saving, setSaving] = useState(false)
  const [ready, setReady] = useState(false)
  const [canvasError, setCanvasError] = useState<string | null>(null)
  const [docVersion, setDocVersion] = useState(0)
  const canvasBoxRef = useRef<HTMLDivElement | null>(null)
  const canvasElRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<ProtoBannerHandle | null>(null)
  const designId = design?.id

  const bannerType: BannerType = design && isBannerType(design.templateType) ? design.templateType : 'MAIN_BANNER'
  const bannerDef = BANNER_DEFS[bannerType]
  const event = design ? getEvent(state.events, design.eventId) : undefined
  const template = useMemo(
    () => (design ? effectiveTemplate(event, design.templateType) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, design?.templateType],
  )
  const temaValue = edit.textOverrides?.tema_event ?? event?.theme ?? ''

  const fitCanvasToBox = useCallback(() => {
    const box = canvasBoxRef.current
    const h = handleRef.current
    if (!box || !h) return
    const r = box.getBoundingClientRect()
    const scale = Math.max(0.05, Math.min(r.width / bannerDef.width, r.height / bannerDef.height))
    h.canvas.setDimensions({ width: Math.round(bannerDef.width * scale), height: Math.round(bannerDef.height * scale) })
    h.canvas.setZoom(scale)
    h.canvas.requestRenderAll()
  }, [bannerDef.width, bannerDef.height])

  useEffect(() => {
    if (!design) return
    const initialEdit = resolveEditDefaults(state, design)
    setEdit(initialEdit)
    setTab('teks')
    setReady(false)
    setCanvasError(null)
    handleRef.current?.dispose()
    handleRef.current = null
    const el = canvasElRef.current
    if (!el) return
    let cancelled = false
    void (async () => {
      try {
        const prizes = state.prizes.filter((p) => p.eventId === design.eventId)
        const totalCash = prizes.length ? totalPrizeCash(prizes, enabledCategoriesOf(event)) : 0
        const harga = (trophyType: string) =>
          event?.packages.find((p) => p.trophyType === trophyType && p.isActive !== false)?.price
        const harga1 = harga('1_LEG')
        const harga2 = harga('2_LEGS')
        const h = await createProtoBanner(el, bannerType, {
          tema: initialEdit.textOverrides?.tema_event ?? event?.theme ?? '',
          eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
          tanggal: formatTanggalSertifikat(event?.announcementDate),
          ...(totalCash > 0 ? { hadiahNilai: rupiah(totalCash) } : {}),
          ...(harga1 ? { harga1: rupiah(harga1) } : {}),
          ...(harga2 ? { harga2: rupiah(harga2) } : {}),
          ig: eventIg(event),
          layerFonts: template?.layoutConfig?.layerFonts,
        }, { doc: initialEdit.protoBannerDoc })
        if (cancelled) { h.dispose(); return }
        handleRef.current = h
        fitCanvasToBox()
        setReady(true)
      } catch (e) {
        if (!cancelled) setCanvasError(e instanceof Error ? e.message : 'Kanvas gagal dibuat.')
      }
    })()
    return () => {
      cancelled = true
      handleRef.current?.dispose()
      handleRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId])

  useEffect(() => {
    if (!ready) return
    fitCanvasToBox()
    const box = canvasBoxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => fitCanvasToBox())
    observer.observe(box)
    return () => observer.disconnect()
  }, [ready, fitCanvasToBox])

  const setTemaOverride = (value: string) => {
    const h = handleRef.current
    if (h) setBannerTema(h, value.trim() || event?.theme || 'Sadar Kamera')
    setEdit((prev) => {
      const next = { ...(prev.textOverrides ?? {}) }
      if (value.trim() === '') delete next.tema_event
      else next.tema_event = value
      return { ...prev, textOverrides: next }
    })
  }

  const downloadPng = () => {
    const h = handleRef.current
    if (!h) return
    try { downloadDataUrl(exportBannerPng(h), `${design?.title ?? 'desain'}.png`) }
    catch { toast('Gagal mengunduh PNG.', 'error') }
  }
  const downloadPsd = () => {
    const h = handleRef.current
    if (!h) return
    try { downloadDataUrl(bytesToDataUrl(buildBannerPsd(h), 'image/vnd.adobe.photoshop'), `${design?.title ?? 'desain'}.psd`) }
    catch { toast('Gagal mengunduh PSD.', 'error') }
  }

  const liveDesign = design ? ((state.generatedDesigns ?? []).find((d) => d.id === design.id) ?? design) : null
  const psdPending = liveDesign?.psdStatus === 'pending'

  const save = async () => {
    if (!design || saving || psdPending) return
    const h = handleRef.current
    const editToSave: DesignEdit = h
      ? {
        ...edit,
        protoBannerDoc: {
          layerOrder: [...h.layerOrder],
          hiddenUnits: [...h.hiddenUnits],
        },
      }
      : edit
    setSaving(true)
    try {
      const res = await saveEditedDesign(state, design, editToSave, {
        saveDesign: saveGeneratedDesign,
        actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
      })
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
  const layerKeys = h ? [...h.layerOrder].reverse() : []

  const moveUnit = (key: string, dir: 1 | -1) => {
    if (!h) return
    const i = h.layerOrder.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= h.layerOrder.length) return
    ;[h.layerOrder[i], h.layerOrder[j]] = [h.layerOrder[j], h.layerOrder[i]]
    applyBannerLayerOrder(h)
    setDocVersion((v) => v + 1)
  }
  const toggleUnit = (key: string) => {
    if (!h) return
    if (h.hiddenUnits.has(key)) h.hiddenUnits.delete(key)
    else h.hiddenUnits.add(key)
    applyBannerLayerOrder(h)
    setDocVersion((v) => v + 1)
  }

  const tabs: { id: BannerTab; label: string; icon: typeof Type }[] = [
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
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">{TEMPLATE_LABELS[bannerType]} · mesin baru · {bannerDef.width}×{bannerDef.height}</span>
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
              {canvasError ? <span>{canvasError}</span> : <><Loader2 size={18} className="animate-spin" /><span>Memuat desain…</span></>}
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
          {tab === 'teks' && (
            <div className="space-y-3 p-1">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-600">Tema event</span>
                <Input className="mt-1 w-full" value={temaValue} onChange={(e) => setTemaOverride(e.target.value)} placeholder={event?.theme ?? ''} />
              </label>
              <p className="text-[10px] leading-relaxed text-slate-500">
                Kosongkan untuk kembali ke tema asli event. Tema panjang otomatis mengecil
                {bannerDef.texts.find((t) => t.key === 'tema_event')?.maxLines ? ' dan pecah dua baris seimbang' : ' agar muat satu baris'}.
                Data lain (hadiah, harga, tanggal, IG) mengikuti data event.
              </p>
            </div>
          )}
          {tab === 'layer' && h && (
            <div className="space-y-1 p-1">
              {layerKeys.map((key) => {
                const hidden = h.hiddenUnits.has(key)
                return (
                  <div key={key} className="flex items-center gap-1 rounded-lg border border-slate-100 px-2 py-1">
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700">{bannerDef.unitLabels[key] ?? key}</span>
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
