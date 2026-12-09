import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RotateCcw } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Input, Modal, useToast } from './ui'
import { PhotoImg } from './PhotoImg'
import {
  buildEditRow, clampPhotoFit, defaultPhotoFit, dragFitDelta,
  registrationOfDesign, resolveEditDefaults, saveEditedDesign,
} from '../lib/designEdit'
import { effectiveTemplate, loadRenderSetup, renderRowPng, templateHasMaster, type RenderSetup } from '../lib/assetGenerator'
import { designLabelFor, designForTemplate, visibleDesignsForType } from '../assets/masterPsd'
import { getEvent, padNumber } from '../lib/utils'
import { fetchPhotoDataUrlTimed, PHOTO_LOAD_TIMEOUT_MS } from '../lib/gasPhoto'
import type { AppState, DesignEdit, EventTemplate, GeneratedDesign, PhotoFit, Registration } from '../types'

interface DesignEditorProps {
  /** Desain yang diedit; null = editor tertutup. */
  design: GeneratedDesign | null
  onClose: () => void
  /** Dipanggil setelah simpan berhasil (desain lama terganti). */
  onSaved?: () => void
}

/**
 * Live-edit hasil generate (v1).
 *
 * Membuka satu desain (Frame Peserta / Poster Pemenang) dengan pratinjau
 * yang diperbarui live saat diubah: pilih foto lain dari peserta yang
 * sama, geser + zoom foto (slider atau drag di pratinjau), ganti varian
 * desain (Maroon/Pink), dan override teks nama/nomor. Simpan me-render
 * penuh lewat jalur generate yang sama (PNG + PSD) dan mengganti desain
 * lama — tanpa auto-download.
 */
export function DesignEditor({ design, onClose, onSaved }: DesignEditorProps) {
  const { state, saveGeneratedDesign } = useStore()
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
  const setupRef = useRef<RenderSetup | null>(null)
  const dragRef = useRef<{ x: number; y: number; fit: PhotoFit } | null>(null)
  const previewBoxRef = useRef<HTMLDivElement | null>(null)
  const designId = design?.id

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
  }, [designId])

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

  const row = useMemo(() => {
    if (!design || !resolvedState) return null
    return buildEditRow(resolvedState, design, edit)
  }, [design, resolvedState, edit])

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
          setupRef.current = setup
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

  if (!design) return null

  const liveDesign = (state.generatedDesigns ?? []).find((d) => d.id === design.id) ?? design
  const psdPending = liveDesign.psdStatus === 'pending'
  const editableType = design.templateType === 'PARTICIPANT_FRAME' || design.templateType === 'WINNER_SINGLE_FRAME'
  const fit = edit.photoFit ?? defaultPhotoFit()
  const setFit = (patch: Partial<PhotoFit>) =>
    setEdit((prev) => ({ ...prev, photoFit: clampPhotoFit({ ...(prev.photoFit ?? defaultPhotoFit()), ...patch }) }))
  const designs = template ? visibleDesignsForType(design.templateType, template.layoutConfig) : []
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

  const onDragStart = (e: React.PointerEvent) => {
    if (!row || !templateForEdit) return
    const box = setupRef.current?.photoBox
    if (!box) return
    dragRef.current = { x: e.clientX, y: e.clientY, fit }
    try { (e.target as HTMLElement).setPointerCapture?.(e.pointerId) } catch { /* abaikan */ }
  }
  const onDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    const box = setupRef.current?.photoBox
    if (!drag || !box || !templateForEdit) return
    const rect = previewBoxRef.current?.getBoundingClientRect()
    if (!rect || !rect.width || !rect.height) return
    const next = dragFitDelta(
      drag.fit, e.clientX - drag.x, e.clientY - drag.y,
      rect.width, rect.height, templateForEdit.canvasWidth, templateForEdit.canvasHeight,
      box.width, box.height,
    )
    setEdit((prev) => ({ ...prev, photoFit: next }))
  }
  const onDragEnd = () => { dragRef.current = null }

  const save = async () => {
    if (saving || psdPending) return
    setSaving(true)
    try {
      const res = await saveEditedDesign(state, design, edit, {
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

  return (
    <Modal open onClose={onClose} title={`Edit — ${design.title}`} width="max-w-2xl">
      {!editableType && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Jenis aset ini belum bisa diedit — live-edit v1 hanya untuk Frame Peserta dan Poster Pemenang.</p>
      )}
      {editableType && !template && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Template tidak tersedia — pasang master di halaman Template dulu.</p>
      )}
      {editableType && template && !templateHasMaster(template) && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Master template belum terpasang — pasang master di halaman Template dulu.</p>
      )}
      {editableType && template && !reg && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — pendaftaran atau foto aslinya tidak ditemukan (mungkin sudah dihapus).</p>
      )}
      {editableType && template && reg && reg.photos.length === 0 && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — peserta ini tidak punya foto.</p>
      )}
      {editableType && template && reg && reg.photos.length > 0 && selectedReady && !row && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Desain ini tidak bisa diedit — pendaftaran atau foto aslinya tidak ditemukan (mungkin sudah dihapus).</p>
      )}
      {editableType && template && reg && reg.photos.length > 0 && (row || !selectedReady) && (
        <div className="space-y-4">
          {/* Foto utama gagal: pesan jelas + tombol coba-lagi (bukan loading tanpa akhir). */}
          {selectedFailed && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
              Foto utama gagal dimuat — mungkin koneksi lambat atau foto tidak tersedia.{' '}
              <button type="button" className="font-semibold underline" onClick={() => retryPhoto()}>Coba lagi</button>
            </p>
          )}
          {/* Pratinjau live — geser foto langsung di sini. */}
          <div
            ref={previewBoxRef}
            className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            style={{ touchAction: 'none' }}
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            onPointerCancel={onDragEnd}
          >
            {previewUrl ? (
              <img src={previewUrl} alt={`Pratinjau ${design.title}`} className="w-full" draggable={false} />
            ) : (
              <div className="flex h-48 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-400">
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
            <p className="text-xs text-rose-600">
              {previewError}{' '}
              <button type="button" className="font-semibold underline" onClick={() => setPreviewNonce((n) => n + 1)}>Coba lagi</button>
            </p>
          )}
          <p className="text-[11px] text-slate-400">Geser foto langsung di pratinjau, atau pakai slider di bawah. Pratinjau diperbarui otomatis setiap perubahan.</p>

          {/* Pilih foto — tetap aktif walau pratinjau belum siap, supaya
           *  bisa pindah ke foto lain yang sudah termuat. Foto yang belum
           *  siap tidak di-render lewat PhotoImg (akan memicu fetch
           *  sendiri tanpa batas waktu dan berebut koneksi dengan foto
           *  utama); slotnya menampilkan status per foto. */}
          {reg.photos.length > 1 && (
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
                        <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-14 w-12 object-cover" eager />
                      ) : (
                        <span className="flex h-14 w-12 flex-col items-center justify-center bg-slate-100 text-[10px] font-medium text-slate-500">
                          {loading ? 'Memuat…' : failed ? 'Gagal' : 'Memuat…'}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Kontrol edit — nonaktif sampai pratinjau siap (foto utama termuat). */}
          <div className={row ? undefined : 'pointer-events-none opacity-50'} aria-disabled={!row}>
          {/* Geser + zoom foto. */}
          <div className="space-y-3 rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-600">Posisi foto</p>
            <label className="block text-xs text-slate-600">
              Geser kiri–kanan: {Math.round(fit.dx * 100)}%
              <input type="range" min={-50} max={50} value={Math.round(fit.dx * 100)} onChange={(e) => setFit({ dx: Number(e.target.value) / 100 })} className="mt-1 w-full" />
            </label>
            <label className="block text-xs text-slate-600">
              Geser atas–bawah: {Math.round(fit.dy * 100)}%
              <input type="range" min={-50} max={50} value={Math.round(fit.dy * 100)} onChange={(e) => setFit({ dy: Number(e.target.value) / 100 })} className="mt-1 w-full" />
            </label>
            <label className="block text-xs text-slate-600">
              Zoom: {Math.round(fit.zoom * 100)}%
              <input type="range" min={100} max={300} value={Math.round(fit.zoom * 100)} onChange={(e) => setFit({ zoom: Number(e.target.value) / 100 })} className="mt-1 w-full" />
            </label>
          </div>

          {/* Varian desain (hanya bila ada pilihan). */}
          {designs.length > 1 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-600">Varian desain</p>
              <div className="flex flex-wrap gap-2">
                {designs.map((d) => (
                  <Button
                    key={d.id}
                    size="sm"
                    variant={(edit.designId ?? design.designId) === d.id ? 'primary' : 'ghost'}
                    onClick={() => setEdit((prev) => ({ ...prev, designId: d.id }))}
                  >
                    {designLabelFor(d, template.layoutConfig)}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Override teks nama/nomor. */}
          <div className="grid grid-cols-2 gap-3">
            <Input label="Nama anak" value={nameValue} onChange={(e) => setTextOverride('nama_anak', e.target.value)} />
            <Input label="Nomor peserta" value={numberValue} onChange={(e) => setTextOverride('nomor_peserta', e.target.value)} />
          </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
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
            <p className="text-[11px] text-amber-700">Menunggu PSD hasil generate selesai dibuat sebelum menyimpan edit…</p>
          )}
        </div>
      )}
    </Modal>
  )
}
