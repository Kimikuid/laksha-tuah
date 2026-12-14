import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeftRight, ArrowRight, Check, Columns2, Focus, Maximize2, RotateCcw, SkipForward, Star, Trophy, Undo2, X, ZoomIn } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, SectionTitle, Select, Tabs } from '../../components/ui'
import { useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { categoryLabel, enabledCategoriesOf, eventPrizes, mainPrizes, padNumber, prizeDisplayTitle, prizeGiftLabel, rupiah, uid } from '../../lib/utils'
import {
  judgingCategories, judgingCurrentRound, judgingEmptyPredicateSlots, judgingFocusNext, judgingFocusProgress, judgingFocusQueue,
  judgingFocusSkip, judgingGridFilter, judgingIsEliminated, judgingNeedsSoftLimitWarning, judgingParticipantPhotoInfo,
  judgingPhotoState, judgingRoundLabel, judgingRoundPool, judgingRoundProgress, judgingSwipeDecision,
  judgingUndoPop, judgingUndoPush, type JudgingGridFilter, type JudgingPredicateSlot,
} from '../../lib/judging'
import { fetchPhotoDataUrl } from '../../lib/gasPhoto'
import type { Category, ContestEvent, JudgingMark, Prize, Registration, RegistrationPhoto } from '../../types'

interface FunnelPhoto {
  photoId: string
  registrationId: string
  reg: Registration
  photo: RegistrationPhoto
}

/**
 * Penjurian bertahap (funnel) — babak seleksi berurutan per kategori.
 * Foto ditandai Lolos ke babak berikutnya / Gugur (bisa dikembalikan),
 * kandidat juara ditandai bintang kapan saja, predikat resmi ditetapkan
 * dari finalis/kandidat lewat jalur addCustomWinner yang sama dengan
 * "Tambah Pemenang Predikat Baru". Keadaan babak tersimpan di server
 * (tabel JudgingMarks) — bisa dilanjut di perangkat lain.
 */
export type PenjurianSection = 'seleksi' | 'kandidat'

export function PenjurianFunnel({ event, approved, activeSection = 'seleksi' }: { event: ContestEvent; approved: Registration[]; activeSection?: PenjurianSection }) {
  const { state, saveJudgingMark, addCustomWinner, toggleShortlist } = useStore()
  const toast = useToast()
  // Kategori funnel = kategori aktif event + kategori berpeserta/
  // berpemenang (dimatikan sesudah ada peserta tetap dinilai).
  const categories: Category[] = judgingCategories(
    enabledCategoriesOf(event), approved,
    (state.winners ?? []).filter((w) => w.eventId === event.id),
  )
  const [category, setCategory] = useState<Category>(categories[0] ?? 'BABY')
  const activeCategory = categories.includes(category) ? category : (categories[0] ?? 'BABY')
  // Babak yang sedang dilihat: mulai dari babak berjalan saat halaman
  // dibuka, lalu TIDAK ikut meloncat saat foto pertama lolos — juri
  // pindah babak hanya lewat tombol Lanjut / chip babak.
  const [viewRound, setViewRound] = useState<number>(() =>
    judgingCurrentRound(
      (state.judgingMarks ?? []).filter((m) => m.eventId === event.id && m.category === (categories[0] ?? 'BABY')),
      categories[0] ?? 'BABY',
    ))
  const [detailId, setDetailId] = useState<string | null>(null)
  const [compareMode, setCompareMode] = useState(false)
  const [compareIds, setCompareIds] = useState<(string | null)[]>([null, null])
  const [pendingAdvance, setPendingAdvance] = useState<FunnelPhoto | null>(null)
  const [scoreDraft, setScoreDraft] = useState('')
  const [predicateTitle, setPredicateTitle] = useState('')
  const [predicatePrizeId, setPredicatePrizeId] = useState<number | ''>('')
  const [predicateSaving, setPredicateSaving] = useState(false)
  // Mode Fokus Seleksi: satu foto besar, keputusan Lolos/Gugur besar di
  // jangkauan jempol, maju otomatis. Urutan sesi bisa berubah (Lewati);
  // tumpukan urungkan menyimpan keadaan tanda sebelum tiap keputusan.
  const [gridFilter, setGridFilter] = useState<JudgingGridFilter>('all')
  const [focusOpen, setFocusOpen] = useState(false)
  const [dragX, setDragX] = useState(0)
  const [exiting, setExiting] = useState<0 | 1 | -1>(0)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [trayOpen, setTrayOpen] = useState(false)
  const [trayCompare, setTrayCompare] = useState<string[]>([])
  const [pendingSlot, setPendingSlot] = useState<{ fp: FunnelPhoto; slot: JudgingPredicateSlot } | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; dx: number; moved: boolean } | null>(null)
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [focusOrder, setFocusOrder] = useState<string[]>([])
  const [undoStack, setUndoStack] = useState<{ photoId: string; round: number; eliminated: boolean; isCandidate: boolean }[]>([])

  const marks = useMemo(
    () => (state.judgingMarks ?? []).filter((m) => m.eventId === event.id && m.category === activeCategory),
    [state.judgingMarks, event.id, activeCategory],
  )
  const markByPhoto = useMemo(() => new Map(marks.map((m) => [m.photoId, m])), [marks])
  const allPhotos: FunnelPhoto[] = useMemo(
    () => approved
      .filter((r) => r.category === activeCategory)
      .flatMap((r) => r.photos.map((p) => ({ photoId: p.id, registrationId: r.id, reg: r, photo: p }))),
    [approved, activeCategory],
  )
  const currentRound = judgingCurrentRound(marks, activeCategory)
  const round = Math.min(viewRound, currentRound + 1)
  const pool = judgingRoundPool(allPhotos, marks, round)
  const progress = judgingRoundProgress(allPhotos, marks, round)
  // Bintang Favorit lama (isShortlisted, kini tersimpan server) ikut
  // tampil sebagai kandidat — migrasi tampilan, tanpa menulis ulang data.
  const isCandidatePhoto = (fp: FunnelPhoto) =>
    (markByPhoto.get(fp.photoId)?.isCandidate ?? false) || fp.photo.isShortlisted
  const candidates = allPhotos.filter(isCandidatePhoto)
  // Kandidat bisa sekaligus gugur (bintang tidak dilepas saat eliminasi,
  // data tidak diubah): tandai jelas di semua UI kandidat dan jangan
  // tawarkan penetapan predikat sebelum fotonya dikembalikan.
  const isEliminatedPhoto = (fp: FunnelPhoto) => judgingIsEliminated(markByPhoto.get(fp.photoId))
  const eliminatedCandidates = candidates.filter(isEliminatedPhoto)
  const candidateCountLabel = eliminatedCandidates.length > 0
    ? `${candidates.length} kandidat juara (${eliminatedCandidates.length} gugur)`
    : `${candidates.length} kandidat juara`
  const detail = detailId ? allPhotos.find((p) => p.photoId === detailId) : undefined
  const prizeList = eventPrizes(event.id, state.prizes)
  const emptySlots = judgingEmptyPredicateSlots(
    mainPrizes(event.id, state.prizes),
    (state.winners ?? []).filter((w) => w.eventId === event.id),
    activeCategory,
    (p) => prizeDisplayTitle(p as Prize, state.prizes, categories),
  )
  const candidateIds = new Set(candidates.map((fp) => fp.photoId))
  const visiblePool = judgingGridFilter(pool, marks, round, gridFilter, candidateIds)

  const saveMark = async (fp: FunnelPhoto, patch: Partial<JudgingMark>) => {
    const existing = markByPhoto.get(fp.photoId)
    const mark: JudgingMark = {
      id: existing?.id ?? uid('jmk'),
      eventId: event.id,
      category: activeCategory,
      registrationId: fp.registrationId,
      photoId: fp.photoId,
      round: existing?.round ?? 1,
      eliminated: existing?.eliminated ?? false,
      isCandidate: existing?.isCandidate ?? false,
      ...(existing?.score !== undefined ? { score: existing.score } : {}),
      ...patch,
    }
    const res = await saveJudgingMark(mark)
    if (!res.ok) toast(res.message, 'error')
    return res.ok
  }

  const snapshot = (fp: FunnelPhoto) => {
    const m = markByPhoto.get(fp.photoId)
    return { photoId: fp.photoId, round: m?.round ?? round, eliminated: m?.eliminated ?? false, isCandidate: m?.isCandidate ?? false }
  }
  const advance = (fp: FunnelPhoto) => {
    if (judgingNeedsSoftLimitWarning(allPhotos, marks, round, fp.registrationId, fp.photoId)) {
      setPendingAdvance(fp)
      return
    }
    setUndoStack((prev) => judgingUndoPush(prev, snapshot(fp)))
    void saveMark(fp, { round: round + 1, eliminated: false })
  }
  const undoAdvance = (fp: FunnelPhoto) => void saveMark(fp, { round, eliminated: false })
  const eliminate = (fp: FunnelPhoto) => {
    setUndoStack((prev) => judgingUndoPush(prev, snapshot(fp)))
    void saveMark(fp, { round, eliminated: true })
  }
  const undoLast = () => {
    const { entry: last, stack } = judgingUndoPop(undoStack)
    if (!last) return
    const fp = allPhotos.find((p) => p.photoId === last.photoId)
    setUndoStack(stack)
    if (fp) void saveMark(fp, { round: last.round, eliminated: last.eliminated, isCandidate: last.isCandidate })
  }
  const restore = (fp: FunnelPhoto) => void saveMark(fp, { round, eliminated: false })
  const toggleCandidate = (fp: FunnelPhoto) => {
    const next = !isCandidatePhoto(fp)
    // Melepas kandidat yang berasal dari bintang Favorit lama juga
    // melepas bintangnya di server supaya tidak muncul lagi.
    if (!next && fp.photo.isShortlisted) toggleShortlist(fp.photoId)
    void saveMark(fp, { isCandidate: next })
  }

  const openDetail = (fp: FunnelPhoto) => {
    setDetailId(fp.photoId)
    const score = markByPhoto.get(fp.photoId)?.score
    setScoreDraft(score === undefined ? '' : String(score))
    setPredicateTitle('')
    setPredicatePrizeId('')
  }

  const pickCompare = (fp: FunnelPhoto) => {
    setCompareIds((prev) => {
      if (prev[0] === fp.photoId) return [null, prev[1]]
      if (prev[1] === fp.photoId) return [prev[0], null]
      if (!prev[0]) return [fp.photoId, prev[1]]
      if (!prev[1]) return [prev[0], fp.photoId]
      return [prev[1], fp.photoId]
    })
  }

  const assignPredicate = async () => {
    if (!detail) return
    if (!predicateTitle.trim()) { toast('Predikat / gelar pemenang wajib diisi.', 'error'); return }
    setPredicateSaving(true)
    const res = await addCustomWinner({
      eventId: event.id,
      registrationId: detail.registrationId,
      awardTitle: predicateTitle.trim(),
      prizeId: predicatePrizeId === '' ? null : predicatePrizeId,
      notes: `Ditetapkan dari penjurian bertahap babak ${round} kategori ${categoryLabel(activeCategory)}.`,
      selectedPhotoId: detail.photoId,
    })
    setPredicateSaving(false)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setDetailId(null)
  }

  const assignSlot = async (fp: FunnelPhoto, slot: JudgingPredicateSlot) => {
    setPredicateSaving(true)
    const res = await addCustomWinner({
      eventId: event.id,
      registrationId: fp.registrationId,
      awardTitle: slot.title,
      prizeId: slot.prizeId,
      notes: `Ditetapkan dari penjurian bertahap babak ${round} kategori ${categoryLabel(activeCategory)}.`,
      selectedPhotoId: fp.photoId,
    })
    setPredicateSaving(false)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) { setPendingSlot(null); setDetailId(null) }
  }

  const stateBadge = (fp: FunnelPhoto) => {
    const st = judgingPhotoState(markByPhoto.get(fp.photoId), round)
    if (st === 'advanced') return <Badge tone="green">Lolos ke Babak {round + 1}</Badge>
    if (st === 'eliminated') return <Badge tone="red">Gugur</Badge>
    return <Badge tone="slate">Belum diputus</Badge>
  }

  /** Badge Gugur untuk permukaan kandidat (tab Kandidat, tray, banding):
   *  kandidat yang sudah gugur tetap terlihat, tapi jelas statusnya. */
  const candidateGugurBadge = (fp: FunnelPhoto) => (
    isEliminatedPhoto(fp)
      ? <span className="mt-0.5 block"><Badge tone="red">Gugur di Babak {markByPhoto.get(fp.photoId)?.round ?? round}</Badge></span>
      : null
  )

  const actionButtons = (fp: FunnelPhoto, big = false) => {
    const st = judgingPhotoState(markByPhoto.get(fp.photoId), round)
    const isCandidate = isCandidatePhoto(fp)
    return (
      <div className={`flex flex-wrap gap-1.5 ${big ? '' : 'mt-1.5'}`}>
        {st === 'alive' && (
          <>
            <Button size="sm" onClick={() => advance(fp)}><Check size={13} /> Lolos</Button>
            <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => eliminate(fp)}><X size={13} /> Gugur</Button>
          </>
        )}
        {st === 'advanced' && (
          <Button size="sm" variant="ghost" onClick={() => undoAdvance(fp)}><RotateCcw size={13} /> Batalkan lolos</Button>
        )}
        {st === 'eliminated' && (
          <Button size="sm" variant="ghost" onClick={() => restore(fp)}><RotateCcw size={13} /> Kembalikan</Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={isCandidate}
          className={isCandidate ? 'text-amber-600' : 'text-slate-500'}
          onClick={() => toggleCandidate(fp)}
        >
          <Star size={13} fill={isCandidate ? 'currentColor' : 'none'} /> {isCandidate ? 'Kandidat' : 'Tandai kandidat'}
        </Button>
      </div>
    )
  }

  const comparePhotos = compareIds.map((id) => (id ? allPhotos.find((p) => p.photoId === id) : undefined))

  // --- Mode Fokus Seleksi ---
  const focusQueue = judgingFocusQueue(allPhotos, marks, round)
  const focusCurrent = focusOpen ? judgingFocusNext(focusOrder, allPhotos, marks, round) : undefined
  const focusProgress = judgingFocusProgress(allPhotos, marks, round)
  const focusNextPhoto = (() => {
    if (!focusCurrent) return undefined
    const rest = focusQueue.filter((p) => p.photoId !== focusCurrent.photoId)
    return judgingFocusNext(focusOrder, rest, marks, round) ?? rest[0]
  })()
  const openFocus = () => {
    setFocusOrder(allPhotos.map((p) => p.photoId))
    setUndoStack([])
    setFocusOpen(true)
  }
  const switchFocus = (nextCategory: Category, nextRound: number) => {
    setDragX(0); setExiting(0); setTrayOpen(false); setZoomOpen(false)
    setCategory(nextCategory)
    setViewRound(nextRound)
    setFocusOrder(allPhotos.map((p) => p.photoId))
    setUndoStack([])
  }
  const focusInfo = focusCurrent ? judgingParticipantPhotoInfo(allPhotos, marks, round, focusCurrent.photoId) : null
  const decideWithExit = (fp: FunnelPhoto, dir: 1 | -1) => {
    if (reducedMotion) { dir === 1 ? advance(fp) : eliminate(fp); return }
    setExiting(dir)
    window.setTimeout(() => {
      setExiting(0); setDragX(0)
      dir === 1 ? advance(fp) : eliminate(fp)
    }, 180)
  }
  const onPhotoPointerDown = (e: React.PointerEvent) => {
    dragRef.current = { startX: e.clientX, startY: e.clientY, dx: 0, moved: false }
  }
  const onPhotoPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d || exiting !== 0) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) d.moved = true
    if (d.moved) { d.dx = dx; setDragX(dx) }
  }
  const onPhotoPointerUp = () => {
    const d = dragRef.current
    dragRef.current = null
    if (!d || !focusCurrent) { setDragX(0); return }
    if (!d.moved) { setDragX(0); setZoomOpen(true); return }
    const decision = judgingSwipeDecision(d.dx)
    if (decision === 'advance') decideWithExit(focusCurrent, 1)
    else if (decision === 'eliminate') decideWithExit(focusCurrent, -1)
    else setDragX(0)
  }
  // Prefetch foto berikutnya supaya perpindahan terasa seketika.
  useEffect(() => {
    if (!focusOpen || !focusNextPhoto || focusNextPhoto.photo.rawPhotoUrl) return
    void fetchPhotoDataUrl(focusNextPhoto.photoId)
  }, [focusOpen, focusNextPhoto?.photoId]) // eslint-disable-line react-hooks/exhaustive-deps
  // Kunci scroll latar selama mode fokus terbuka.
  useEffect(() => {
    if (!focusOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [focusOpen])

  return (
    <>
    <div className={activeSection === 'seleksi' ? '' : 'hidden'}>
    <Card dense>
      <SectionTitle
        dense
        title="Seleksi Bertahap"
        subtitle="Babak seleksi berurutan per kategori — ketuk foto untuk detail besar, tandai Lolos/Gugur, bintang untuk kandidat juara. Keadaan tersimpan di server."
      />
      <button
        type="button"
        onClick={openFocus}
        className="app-press mb-3 flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl bg-brand-700 px-4 py-3.5 text-white shadow-sm transition hover:bg-brand-800"
      >
        <span className="flex items-center gap-2 text-base font-bold"><Focus size={20} /> Mulai Seleksi Fokus</span>
        <span className="text-[11px] font-semibold text-brand-100">satu foto besar · Lolos / Gugur · maju otomatis</span>
      </button>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Tabs
          tabs={categories.map((c) => ({ id: c, label: categoryLabel(c) }))}
          active={activeCategory}
          onChange={(id) => {
            const next = id as Category
            setCategory(next)
            setViewRound(judgingCurrentRound(
              (state.judgingMarks ?? []).filter((m) => m.eventId === event.id && m.category === next),
              next,
            ))
            setCompareIds([null, null])
          }}
        />
        <Button
          size="sm"
          variant={compareMode ? 'primary' : 'ghost'}
          aria-pressed={compareMode}
          onClick={() => setCompareMode((v) => !v)}
        >
          <Columns2 size={14} /> Mode Banding
        </Button>
      </div>

      <div className="mb-3 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2.5">
        <p className="text-sm font-bold text-brand-900">
          {judgingRoundLabel(round, progress)}
        </p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-brand-100" role="progressbar" aria-valuemin={0} aria-valuemax={progress.pool} aria-valuenow={progress.advanced + progress.eliminated} aria-label="Kemajuan keputusan babak ini">
          <div className="h-full rounded-full bg-gold-400 transition-[width] duration-300" style={{ width: `${progress.pool ? ((progress.advanced + progress.eliminated) / progress.pool) * 100 : 0}%` }} />
        </div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-brand-800">
          {progress.advanced} sudah lolos ke babak berikutnya · {progress.alive} belum diputus · {progress.eliminated} gugur
          {candidates.length > 0 ? ` · ${candidateCountLabel}` : ''}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {Array.from({ length: currentRound + 1 }, (_, i) => i + 1).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={round === r}
              onClick={() => setViewRound(r)}
              className={`app-press rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${round === r ? 'border-brand-700 bg-brand-700 text-white' : 'border-brand-200 bg-white text-brand-700'}`}
            >
              Babak {r}{r === currentRound + 1 ? ' (berikutnya)' : ''}
            </button>
          ))}
          <span className="ml-auto flex flex-col items-end gap-0.5">
            <Button size="sm" disabled={progress.advanced === 0} onClick={() => setViewRound(round + 1)}>
              Lanjut Babak Berikutnya <ArrowRight size={14} />
            </Button>
            {progress.advanced === 0 && <span className="text-[10px] text-slate-400">Tandai foto Lolos dulu</span>}
          </span>
        </div>
        {round < currentRound && (
          <p className="mt-1.5 text-[11px] text-brand-800">Babak sebelumnya bisa dibuka lagi lewat chip babak — foto gugur bisa dikembalikan, foto lolos bisa dibatalkan.</p>
        )}
      </div>

      {compareMode && (
        <div className="mb-3 rounded-xl border border-gold-200 bg-gold-50 p-2.5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold text-gold-900">Bandingkan dua foto berdampingan</p>
            <span className="text-[11px] text-gold-800">Ketuk dua foto di grid untuk memilih pasangan.</span>
            {comparePhotos[0] && comparePhotos[1] && (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setCompareIds(([a, b]) => [b, a])}>
                <ArrowLeftRight size={13} /> Tukar posisi
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {comparePhotos.map((fp, i) => (
              <div key={i} className="min-w-0 rounded-xl border border-[var(--line)] bg-white p-2">
                {fp ? (
                  <>
                    <button type="button" className="block w-full" onClick={() => openDetail(fp)} aria-label={`Detail foto ${fp.reg.childFullName}`}>
                      <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className="aspect-[4/5] w-full rounded-lg object-cover" />
                    </button>
                    <p className="mt-1.5 truncate text-xs font-bold text-slate-900">{fp.reg.childFullName}</p>
                    <p className="text-[11px] text-slate-500">#{padNumber(fp.reg.participantNumber ?? 0)} · {categoryLabel(activeCategory)}</p>
                    <div className="mt-1">{stateBadge(fp)}</div>
                    {actionButtons(fp)}
                    <Button size="sm" variant="ghost" className="mt-1 text-slate-500" onClick={() => setCompareIds((prev) => (i === 0 ? [null, prev[1]] : [prev[0], null]))}>
                      Ganti foto ini
                    </Button>
                  </>
                ) : (
                  <div className="flex aspect-[4/5] w-full items-center justify-center rounded-lg border border-dashed border-slate-300 px-3 text-center text-[11px] leading-relaxed text-slate-400">
                    Ketuk foto di grid untuk mengisi sisi ini
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {allPhotos.length === 0 ? (
        <EmptyState title={`Belum ada foto kategori ${categoryLabel(activeCategory)}`} description="Foto peserta terverifikasi kategori ini akan tampil di Babak 1." />
      ) : pool.length === 0 ? (
        <EmptyState title={`Babak ${round} masih kosong`} description="Belum ada foto yang lolos ke babak ini. Kembali ke babak sebelumnya dan tandai foto Lolos." />
      ) : (
        <>
        <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter foto babak ini">
          {([
            ['all', `Semua (${progress.pool})`],
            ['pending', `Belum diputus (${progress.alive})`],
            ['advanced', `Lolos (${progress.advanced})`],
            ['eliminated', `Gugur (${progress.eliminated})`],
            ['candidate', `Kandidat (${candidates.length})`],
          ] as [JudgingGridFilter, string][]).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={gridFilter === id} onClick={() => setGridFilter(id)} className={`app-press rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${gridFilter === id ? 'border-brand-700 bg-brand-700 text-white' : 'border-[var(--line)] bg-white text-slate-600'}`}>
              {label}
            </button>
          ))}
        </div>
        {visiblePool.length === 0 ? (
          <EmptyState title="Tidak ada foto di filter ini" description="Coba filter lain, atau putus foto yang belum diputus lewat Seleksi Fokus." />
        ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visiblePool.map((fp) => {
            const st = judgingPhotoState(markByPhoto.get(fp.photoId), round)
            const isCandidate = isCandidatePhoto(fp)
            const inCompare = compareIds.includes(fp.photoId)
            return (
              <div
                key={fp.photoId}
                className={`rounded-xl border p-1.5 ${st === 'advanced' ? 'border-emerald-300 bg-emerald-50/60' : st === 'eliminated' ? 'border-rose-200 bg-rose-50/50 opacity-75' : 'border-[var(--line)] bg-white'} ${inCompare ? 'ring-2 ring-gold-400' : ''}`}
              >
                <button
                  type="button"
                  className="relative block w-full"
                  onClick={() => (compareMode ? pickCompare(fp) : openDetail(fp))}
                  aria-label={compareMode ? `Pilih foto ${fp.reg.childFullName} untuk dibandingkan` : `Detail foto ${fp.reg.childFullName}`}
                >
                  <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className={`aspect-[4/5] w-full rounded-lg object-cover ${st === 'eliminated' ? 'grayscale' : ''}`} />
                  {isCandidate && (
                    <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-white" title="Kandidat juara">
                      <Star size={13} fill="currentColor" />
                    </span>
                  )}
                  <span className="absolute left-1 top-1 rounded-md bg-slate-900/60 px-1 py-0.5 text-[9px] font-bold text-white">#{padNumber(fp.reg.participantNumber ?? 0)}</span>
                </button>
                <p className="mt-1 truncate text-[11px] font-semibold text-slate-800">{fp.reg.childFullName}</p>
                <div className="mt-0.5">{stateBadge(fp)}</div>
                {actionButtons(fp)}
              </div>
            )
          })}
        </div>
        )}
        </>
      )}

    </Card>

    </div>
    <div className={activeSection === 'kandidat' ? '' : 'hidden'}>
    <Card dense>
      <SectionTitle dense title="Kandidat Juara" subtitle="Foto berbintang dari seleksi — bandingkan dua kandidat, lalu tetapkan predikat dari slot yang masih kosong" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Tabs
          tabs={categories.map((c) => ({ id: c, label: categoryLabel(c) }))}
          active={activeCategory}
          onChange={(id) => {
            const next = id as Category
            setCategory(next)
            setViewRound(judgingCurrentRound(
              (state.judgingMarks ?? []).filter((m) => m.eventId === event.id && m.category === next),
              next,
            ))
            setTrayCompare([])
          }}
        />
        <span className="text-[11px] text-slate-500">{candidateCountLabel} {categoryLabel(activeCategory)} · Babak berjalan {currentRound} · slot kosong: {emptySlots.length > 0 ? emptySlots.map((sl) => sl.displayTitle).join(', ') : 'tidak ada'}</span>
      </div>
      {candidates.length === 0 ? (
        <EmptyState title={`Belum ada kandidat ${categoryLabel(activeCategory)}`} description="Tandai bintang Kandidat pada foto yang menjanjikan di tab Seleksi atau Mode Fokus — mereka terkumpul di sini untuk dibandingkan dan ditetapkan predikatnya." />
      ) : (
        <>
          <p className="mb-2 text-[11px] leading-relaxed text-slate-500">Ketuk dua kandidat untuk membandingkan berdampingan, atau ketuk Predikat pada kandidat untuk menetapkan gelar resminya.{eliminatedCandidates.length > 0 && ' Kandidat berlabel Gugur sudah tereliminasi — kembalikan dulu dari tab Seleksi sebelum menetapkan predikat.'}</p>
          {trayCompare.length === 2 && (
            <div className="mb-3 grid grid-cols-2 gap-2">
              {trayCompare.map((id) => {
                const fp = candidates.find((c) => c.photoId === id)
                if (!fp) return null
                return (
                  <div key={id} className={`min-w-0 rounded-xl border bg-white p-2 ${isEliminatedPhoto(fp) ? 'border-rose-200 opacity-80' : 'border-gold-200'}`}>
                    <button type="button" className="block w-full" onClick={() => openDetail(fp)} aria-label={`Detail kandidat ${fp.reg.childFullName}`}>
                      <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className={`aspect-[4/5] w-full rounded-lg object-cover ${isEliminatedPhoto(fp) ? 'grayscale' : ''}`} />
                    </button>
                    <p className="mt-1.5 truncate text-xs font-bold text-slate-900">{fp.reg.childFullName}</p>
                    <p className="text-[11px] text-slate-500">#{padNumber(fp.reg.participantNumber ?? 0)} · Babak berjalan {currentRound}</p>
                    {candidateGugurBadge(fp)}
                    {isEliminatedPhoto(fp) ? (
                      <p className="mt-1.5 text-[10px] leading-relaxed text-rose-600">Sudah gugur — kembalikan dari tab Seleksi untuk menetapkan predikat.</p>
                    ) : emptySlots.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {emptySlots.map((slot) => (
                          <button key={slot.prizeId} type="button" onClick={() => setPendingSlot({ fp, slot })} className="app-press rounded-full border border-gold-400 bg-gold-50 px-2 py-1 text-[10px] font-bold text-gold-900">
                            <Trophy size={10} className="mr-0.5 inline" />{slot.displayTitle}
                          </button>
                        ))}
                      </div>
                    ) : <p className="mt-1.5 text-[10px] text-slate-400">Semua slot predikat utama sudah terisi.</p>}
                  </div>
                )
              })}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
            {candidates.map((fp) => {
              const picked = trayCompare.includes(fp.photoId)
              const gugur = isEliminatedPhoto(fp)
              return (
                <div key={fp.photoId} className={`rounded-xl border bg-white p-1.5 ${picked ? 'border-gold-400 ring-2 ring-gold-300' : gugur ? 'border-rose-200 opacity-80' : 'border-[var(--line)]'}`}>
                  <button type="button" aria-pressed={picked} aria-label={`${picked ? 'Batalkan' : 'Pilih'} kandidat ${fp.reg.childFullName}${gugur ? ' (gugur)' : ''} untuk dibandingkan`} className="block w-full" onClick={() => setTrayCompare((prev) => prev.includes(fp.photoId) ? prev.filter((x) => x !== fp.photoId) : [...prev.slice(-1), fp.photoId])}>
                    <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className={`aspect-[4/5] w-full rounded-lg object-cover ${gugur ? 'grayscale' : ''}`} />
                  </button>
                  <p className="mt-1 truncate text-[11px] font-semibold text-slate-800">{fp.reg.childFullName}</p>
                  <p className="text-[10px] text-slate-500">#{padNumber(fp.reg.participantNumber ?? 0)} · Babak berjalan {currentRound}</p>
                  {candidateGugurBadge(fp)}
                  {gugur ? (
                    <p className="mt-1 rounded-lg bg-rose-50 px-1 py-1.5 text-center text-[10px] font-semibold leading-snug text-rose-600">Gugur — kembalikan di Seleksi untuk predikat</p>
                  ) : (
                    <button type="button" onClick={() => openDetail(fp)} className="app-press mt-1 flex w-full items-center justify-center gap-1 rounded-lg bg-gold-50 px-1 py-1.5 text-[10px] font-bold text-gold-900">
                      <Trophy size={10} /> Predikat…
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </Card>
    </div>

      <Modal open={!!detail} onClose={() => setDetailId(null)} title={detail ? `${detail.reg.childFullName} · #${padNumber(detail.reg.participantNumber ?? 0)}` : ''}>
        {detail && (
          <div className="space-y-3">
            <PhotoImg photoId={detail.photoId} src={detail.photo.rawPhotoUrl} alt={detail.reg.childFullName} className="max-h-[55vh] w-full rounded-xl object-contain" />
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="purple">{categoryLabel(activeCategory)}</Badge>
              {stateBadge(detail)}
              <span className="text-[11px] text-slate-500">Babak berjalan {currentRound} dari penjurian bertahap</span>
            </div>
            {actionButtons(detail, true)}
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="label">Skor kriteria (opsional, 0–100)</p>
              <div className="flex items-end gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={scoreDraft}
                  onChange={(e) => setScoreDraft(e.target.value)}
                  placeholder="Kosong = belum dinilai"
                  className="max-w-[180px]"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const value = scoreDraft.trim() === '' ? undefined : Number(scoreDraft)
                    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 100)) {
                      toast('Skor kriteria harus 0–100 atau kosong.', 'error')
                      return
                    }
                    const ok = await saveMark(detail, value === undefined ? { score: undefined } : { score: value })
                    if (ok) toast('Skor kriteria tersimpan.')
                  }}
                >
                  Simpan skor
                </Button>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Alat bantu juri saja — tidak wajib dan tidak menentukan pemenang otomatis.</p>
            </div>
            <div className="rounded-xl border border-gold-200 bg-gold-50 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-gold-900"><Trophy size={14} /> Tetapkan predikat pemenang dari foto ini</p>
              {isEliminatedPhoto(detail) ? (
                <p className="text-[11px] leading-relaxed text-rose-700">Foto ini <strong>sudah gugur</strong>{isCandidatePhoto(detail) ? ' (tetap bertanda kandidat)' : ''} — predikat tidak bisa ditetapkan dari foto gugur. Ketuk <strong>Kembalikan</strong> di atas dulu bila keputusan gugur ingin dibatalkan.</p>
              ) : (<>
              {emptySlots.length > 0 ? (
                <div className="mb-3">
                  <p className="mb-1.5 text-[11px] font-semibold text-gold-800">Slot {categoryLabel(activeCategory)} yang masih kosong — ketuk untuk menetapkan:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {emptySlots.map((slot) => (
                      <button key={slot.prizeId} type="button" onClick={() => setPendingSlot({ fp: detail, slot })} className="app-press rounded-full border border-gold-400 bg-white px-3 py-1.5 text-xs font-bold text-gold-900">
                        {slot.displayTitle}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="mb-3 text-[11px] text-gold-800">Semua slot predikat utama {categoryLabel(activeCategory)} sudah terisi.</p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <Input label="Predikat / gelar *" value={predicateTitle} onChange={(e) => setPredicateTitle(e.target.value)} placeholder="Contoh: Best of the Best" />
                <Select label="Hadiah" value={predicatePrizeId} onChange={(e) => setPredicatePrizeId(e.target.value === '' ? '' : Number(e.target.value))}>
                  <option value="">Tanpa hadiah (hanya predikat)</option>
                  {prizeList.map((p) => (
                    <option key={p.id} value={p.id}>{prizeDisplayTitle(p, state.prizes, categories)}{p.cashAmount > 0 ? ` — ${rupiah(p.cashAmount)}` : ''}{prizeGiftLabel(p) ? ` + ${prizeGiftLabel(p)}` : ''}</option>
                  ))}
                </Select>
              </div>
              <Button className="mt-2" onClick={assignPredicate} disabled={predicateSaving}>
                <Trophy size={15} /> {predicateSaving ? 'Menyimpan…' : 'Tetapkan Predikat'}
              </Button>
              <p className="mt-1.5 text-[11px] leading-relaxed text-gold-800">Memakai jalur penetapan pemenang yang sama seperti Tambah Pemenang Predikat Baru.</p>
              </>)}
            </div>
          </div>
        )}
      </Modal>


      {focusOpen && createPortal(
        <div className="fixed inset-0 z-40 flex flex-col bg-[var(--canvas)]" role="dialog" aria-modal="true" aria-label="Mode Fokus Seleksi">
          {/* Kepala ringkas: progres + tutup */}
          <div className="flex items-center gap-2 px-3 pb-1 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900">
                Babak {round} · {focusProgress.decided} dari {focusProgress.total} diputus
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={focusProgress.total} aria-valuenow={focusProgress.decided} aria-label="Kemajuan seleksi babak ini">
                <div className="h-full rounded-full bg-gold-400 transition-[width] duration-300" style={{ width: `${focusProgress.total ? (focusProgress.decided / focusProgress.total) * 100 : 0}%` }} />
              </div>
            </div>
            <button type="button" onClick={() => setTrayOpen(true)} aria-label="Buka tray kandidat juara" className="app-press flex h-10 shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 text-xs font-bold text-amber-700">
              <Star size={15} fill="currentColor" /> {candidates.length}
            </button>
            <button type="button" onClick={() => setFocusOpen(false)} aria-label="Tutup mode fokus" className="app-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-white text-slate-600">
              <X size={18} />
            </button>
          </div>
          {/* Ganti kategori / babak tanpa keluar mode */}
          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
            {categories.map((c) => (
              <button key={c} type="button" aria-pressed={activeCategory === c} onClick={() => switchFocus(c, judgingCurrentRound((state.judgingMarks ?? []).filter((m) => m.eventId === event.id && m.category === c), c))} className={`app-press rounded-full border px-3 py-1.5 text-xs font-bold transition ${activeCategory === c ? 'border-brand-700 bg-brand-700 text-white' : 'border-brand-200 bg-white text-brand-700'}`}>
                {categoryLabel(c)}
              </button>
            ))}
            <span className="mx-0.5 h-5 w-px bg-[var(--line)]" aria-hidden="true" />
            {Array.from({ length: currentRound + 1 }, (_, i) => i + 1).map((r) => (
              <button key={r} type="button" aria-pressed={round === r} onClick={() => switchFocus(activeCategory, r)} className={`app-press rounded-full border px-3 py-1.5 text-xs font-bold transition ${round === r ? 'border-gold-500 bg-gold-400 text-gold-900' : 'border-[var(--line)] bg-white text-slate-600'}`}>
                Babak {r}
              </button>
            ))}
          </div>

          {focusCurrent ? (
            <>
              {/* Foto besar memenuhi sisa layar */}
              <div className="relative min-h-0 flex-1 touch-pan-y px-3">
                <div
                  role="button"
                  aria-label={`Foto ${focusCurrent.reg.childFullName}. Geser kanan untuk Lolos, kiri untuk Gugur, ketuk untuk zoom.`}
                  className="relative h-full w-full cursor-grab select-none active:cursor-grabbing"
                  style={{
                    transform: reducedMotion ? undefined : `translateX(${exiting !== 0 ? exiting * 420 : dragX}px) rotate(${exiting !== 0 ? exiting * 6 : dragX / 24}deg)`,
                    transition: dragRef.current?.moved && exiting === 0 ? 'none' : 'transform 180ms ease-out',
                    opacity: exiting !== 0 ? 0.35 : 1,
                  }}
                  onPointerDown={onPhotoPointerDown}
                  onPointerMove={onPhotoPointerMove}
                  onPointerUp={onPhotoPointerUp}
                  onPointerCancel={() => { dragRef.current = null; setDragX(0) }}
                >
                  <PhotoImg key={focusCurrent.photoId} photoId={focusCurrent.photoId} src={focusCurrent.photo.rawPhotoUrl} alt={focusCurrent.reg.childFullName} eager className="pointer-events-none h-full w-full rounded-2xl object-contain" />
                  <span aria-hidden="true" className="absolute left-3 top-3 rounded-xl border-2 border-emerald-500 bg-white/90 px-2.5 py-1 text-sm font-black tracking-wide text-emerald-600" style={{ opacity: Math.min(1, Math.max(0, dragX / 90)) }}>LOLOS</span>
                  <span aria-hidden="true" className="absolute right-3 top-3 rounded-xl border-2 border-rose-500 bg-white/90 px-2.5 py-1 text-sm font-black tracking-wide text-rose-600" style={{ opacity: Math.min(1, Math.max(0, -dragX / 90)) }}>GUGUR</span>
                  {isCandidatePhoto(focusCurrent) && (
                    <span className="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-white" title="Kandidat juara">
                      <Star size={16} fill="currentColor" />
                    </span>
                  )}
                  <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-slate-900/55 px-2 py-1 text-[10px] font-semibold text-white">
                    <ZoomIn size={11} /> ketuk zoom · geser ← Gugur · Lolos →
                  </span>
                </div>
              </div>
              {/* Info peserta ringkas */}
              <div className="flex items-center gap-2 px-4 pb-1 pt-2">
                <p className="min-w-0 flex-1 truncate text-base font-bold text-slate-900">
                  {focusCurrent.reg.childFullName}
                  <span className="ml-2 text-sm font-semibold text-slate-500">#{padNumber(focusCurrent.reg.participantNumber ?? 0)} · {categoryLabel(activeCategory)}</span>
                </p>
                <span className="shrink-0 text-[11px] font-semibold text-slate-400">{focusProgress.remaining} tersisa</span>
              </div>
              {focusInfo && focusInfo.total > 0 && (
                <p className="px-4 pb-1 text-[11px] leading-relaxed text-slate-500">
                  Foto {focusInfo.index} dari {focusInfo.total} milik peserta ini di Babak {round}
                  {focusInfo.advancedSiblings > 0
                    ? focusInfo.advancedSiblings >= 2
                      ? <span className="font-semibold text-amber-700"> · sudah {focusInfo.advancedSiblings} fotonya lolos — meloloskan ini jadi foto ketiga (akan diminta konfirmasi)</span>
                      : ` · ${focusInfo.advancedSiblings} fotonya sudah lolos`
                    : ' · belum ada fotonya yang lolos'}
                </p>
              )}
              {/* Keputusan besar di jangkauan jempol */}
              <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <div className="grid grid-cols-2 gap-2.5">
                  <button type="button" onClick={() => decideWithExit(focusCurrent, -1)} className="app-press flex items-center justify-center gap-2 rounded-2xl border-2 border-rose-300 bg-white px-4 py-4 text-lg font-bold text-rose-600 transition active:bg-rose-50">
                    <X size={22} strokeWidth={3} /> Gugur
                  </button>
                  <button type="button" onClick={() => decideWithExit(focusCurrent, 1)} className="app-press flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-4 text-lg font-bold text-white shadow-sm transition active:bg-emerald-700">
                    <Check size={22} strokeWidth={3} /> Lolos
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button type="button" onClick={undoLast} disabled={undoStack.length === 0} className="app-press flex items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-2 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-40">
                    <Undo2 size={16} /> Urungkan{undoStack.length > 1 ? ` (${undoStack.length})` : ''}
                  </button>
                  <button type="button" aria-pressed={isCandidatePhoto(focusCurrent)} onClick={() => toggleCandidate(focusCurrent)} className={`app-press flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-sm font-semibold ${isCandidatePhoto(focusCurrent) ? 'border-amber-400 bg-amber-50 text-amber-700' : 'border-[var(--line)] bg-white text-slate-600'}`}>
                    <Star size={16} fill={isCandidatePhoto(focusCurrent) ? 'currentColor' : 'none'} /> Kandidat
                  </button>
                  <button type="button" onClick={() => setFocusOrder((prev) => judgingFocusSkip(prev.length ? prev : allPhotos.map((p) => p.photoId), focusCurrent.photoId))} className="app-press flex items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-2 py-2.5 text-sm font-semibold text-slate-600">
                    <SkipForward size={16} /> Lewati
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Babak selesai / kosong */
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                <Check size={30} strokeWidth={3} />
              </span>
              <p className="mt-4 text-lg font-bold text-slate-900">
                {focusProgress.total === 0 ? `Babak ${round} masih kosong` : `Babak ${round} selesai diputus`}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                {focusProgress.total === 0
                  ? 'Belum ada foto yang mencapai babak ini. Kembali ke babak sebelumnya untuk meloloskan foto.'
                  : `${progress.advanced} foto lolos ke Babak ${round + 1} · ${progress.eliminated} gugur${candidates.length > 0 ? ` · ${candidateCountLabel}` : ''}.`}
              </p>
              <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
                {progress.advanced > 0 && (
                  <button type="button" onClick={() => switchFocus(activeCategory, round + 1)} className="app-press flex items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 py-3.5 text-base font-bold text-white">
                    Lanjut Babak {round + 1} <ArrowRight size={18} />
                  </button>
                )}
                {undoStack.length > 0 && (
                  <button type="button" onClick={undoLast} className="app-press flex items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-semibold text-slate-600">
                    <Undo2 size={16} /> Urungkan keputusan terakhir
                  </button>
                )}
                <button type="button" onClick={() => setFocusOpen(false)} className="app-press rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-semibold text-slate-600">
                  Lihat grid babak
                </button>
              </div>
            </div>
          )}
          {zoomOpen && focusCurrent && (
            <div className="absolute inset-0 z-10 flex flex-col bg-slate-950/95" role="dialog" aria-modal="true" aria-label={`Zoom foto ${focusCurrent.reg.childFullName}`}>
              <div className="flex items-center gap-2 px-3 py-2">
                <p className="min-w-0 flex-1 truncate text-sm font-bold text-white">{focusCurrent.reg.childFullName} <span className="font-semibold text-slate-300">#{padNumber(focusCurrent.reg.participantNumber ?? 0)}</span></p>
                <button type="button" onClick={() => setZoomOpen(false)} aria-label="Tutup zoom" className="app-press flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"><X size={18} /></button>
              </div>
              <button type="button" className="min-h-0 flex-1 px-2 pb-3" onClick={() => setZoomOpen(false)} aria-label="Ketuk untuk kembali ke seleksi">
                <PhotoImg photoId={focusCurrent.photoId} src={focusCurrent.photo.rawPhotoUrl} alt={focusCurrent.reg.childFullName} eager className="h-full w-full object-contain" />
              </button>
            </div>
          )}

          {trayOpen && (
            <div className="absolute inset-0 z-10 flex flex-col justify-end bg-slate-950/45" role="dialog" aria-modal="true" aria-label="Tray kandidat juara">
              <div className="max-h-[86%] overflow-y-auto rounded-t-3xl bg-[var(--canvas)] px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <div className="mb-2 flex items-center gap-2">
                  <p className="flex min-w-0 flex-1 items-center gap-1.5 text-base font-bold text-slate-900">
                    <Star size={17} className="text-amber-500" fill="currentColor" /> Kandidat {categoryLabel(activeCategory)} ({candidates.length}{eliminatedCandidates.length > 0 ? `, ${eliminatedCandidates.length} gugur` : ''})
                  </p>
                  <button type="button" onClick={() => setTrayOpen(false)} aria-label="Tutup tray kandidat" className="app-press flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-white text-slate-600"><X size={16} /></button>
                </div>
                {candidates.length === 0 ? (
                  <p className="py-6 text-center text-sm leading-relaxed text-slate-500">Belum ada kandidat. Tandai bintang pada foto yang menjanjikan selama seleksi — mereka terkumpul di sini untuk dibandingkan dan ditetapkan predikatnya.</p>
                ) : (
                  <>
                    <p className="mb-2 text-[11px] leading-relaxed text-slate-500">Ketuk dua kandidat untuk membandingkan berdampingan. Slot predikat kosong: {emptySlots.length > 0 ? emptySlots.map((sl) => sl.displayTitle).join(', ') : 'tidak ada'}.</p>
                    {trayCompare.length === 2 && (
                      <div className="mb-3 grid grid-cols-2 gap-2">
                        {trayCompare.map((id) => {
                          const fp = candidates.find((c) => c.photoId === id)
                          if (!fp) return null
                          return (
                            <div key={id} className={`min-w-0 rounded-xl border bg-white p-2 ${isEliminatedPhoto(fp) ? 'border-rose-200 opacity-80' : 'border-gold-200'}`}>
                              <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className={`aspect-[4/5] w-full rounded-lg object-cover ${isEliminatedPhoto(fp) ? 'grayscale' : ''}`} />
                              <p className="mt-1.5 truncate text-xs font-bold text-slate-900">{fp.reg.childFullName}</p>
                              <p className="text-[11px] text-slate-500">#{padNumber(fp.reg.participantNumber ?? 0)} · Babak berjalan {currentRound}</p>
                              {candidateGugurBadge(fp)}
                              {isEliminatedPhoto(fp) ? (
                                <p className="mt-1.5 text-[10px] leading-relaxed text-rose-600">Sudah gugur — kembalikan dari grid Seleksi untuk menetapkan predikat.</p>
                              ) : emptySlots.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {emptySlots.map((slot) => (
                                    <button key={slot.prizeId} type="button" onClick={() => setPendingSlot({ fp, slot })} className="app-press rounded-full border border-gold-400 bg-gold-50 px-2 py-1 text-[10px] font-bold text-gold-900">
                                      <Trophy size={10} className="mr-0.5 inline" />{slot.displayTitle}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      {candidates.map((fp) => {
                        const picked = trayCompare.includes(fp.photoId)
                        const gugur = isEliminatedPhoto(fp)
                        return (
                          <div key={fp.photoId} className={`rounded-xl border bg-white p-1.5 ${picked ? 'border-gold-400 ring-2 ring-gold-300' : gugur ? 'border-rose-200 opacity-80' : 'border-[var(--line)]'}`}>
                            <button
                              type="button"
                              aria-pressed={picked}
                              aria-label={`${picked ? 'Batalkan' : 'Pilih'} kandidat ${fp.reg.childFullName}${gugur ? ' (gugur)' : ''} untuk dibandingkan`}
                              className="block w-full"
                              onClick={() => setTrayCompare((prev) => prev.includes(fp.photoId) ? prev.filter((x) => x !== fp.photoId) : [...prev.slice(-1), fp.photoId])}
                            >
                              <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className={`aspect-[4/5] w-full rounded-lg object-cover ${gugur ? 'grayscale' : ''}`} />
                            </button>
                            <p className="mt-1 truncate text-[11px] font-semibold text-slate-800">{fp.reg.childFullName}</p>
                            <p className="text-[10px] text-slate-500">#{padNumber(fp.reg.participantNumber ?? 0)} · Babak berjalan {currentRound}</p>
                            {candidateGugurBadge(fp)}
                            {gugur ? (
                              <p className="mt-1 rounded-lg bg-rose-50 px-1 py-1.5 text-center text-[10px] font-semibold leading-snug text-rose-600">Gugur — kembalikan di Seleksi untuk predikat</p>
                            ) : emptySlots.length > 0 && (
                              <button type="button" onClick={() => { setTrayOpen(false); openDetail(fp) }} className="app-press mt-1 flex w-full items-center justify-center gap-1 rounded-lg bg-gold-50 px-1 py-1.5 text-[10px] font-bold text-gold-900">
                                <Maximize2 size={10} /> Predikat…
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}

      <ConfirmDialog
        open={!!pendingSlot}
        onClose={() => setPendingSlot(null)}
        title="Tetapkan predikat pemenang?"
        message={pendingSlot ? `${pendingSlot.fp.reg.childFullName} (#${padNumber(pendingSlot.fp.reg.participantNumber ?? 0)}, ${categoryLabel(activeCategory)}) ditetapkan sebagai ${pendingSlot.slot.displayTitle} dengan foto ini. Penetapan ini memakai jalur pemenang resmi yang sama.` : ''}
        confirmLabel={predicateSaving ? 'Menyimpan…' : 'Ya, tetapkan'}
        onConfirm={() => { if (pendingSlot) void assignSlot(pendingSlot.fp, pendingSlot.slot) }}
      />

      <ConfirmDialog
        open={!!pendingAdvance}
        onClose={() => setPendingAdvance(null)}
        title="Foto ketiga peserta yang sama"
        message={pendingAdvance ? `${pendingAdvance.reg.childFullName} sudah punya 2 foto yang lolos dari Babak ${round}. Meloloskan foto ketiga tetap boleh — lanjutkan?` : ''}
        confirmLabel="Ya, tetap loloskan"
        onConfirm={() => {
          if (pendingAdvance) {
            setUndoStack((prev) => judgingUndoPush(prev, snapshot(pendingAdvance)))
            void saveMark(pendingAdvance, { round: round + 1, eliminated: false })
          }
          setPendingAdvance(null)
        }}
      />
    </>
  )
}
