import { useMemo, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Check, Columns2, RotateCcw, Star, Trophy, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, SectionTitle, Select, Tabs } from '../../components/ui'
import { useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { categoryLabel, eventPrizes, padNumber, prizeGiftLabel, rupiah, uid } from '../../lib/utils'
import {
  judgingCurrentRound, judgingNeedsSoftLimitWarning,
  judgingPhotoState, judgingRoundPool, judgingRoundProgress,
} from '../../lib/judging'
import type { Category, ContestEvent, JudgingMark, Registration, RegistrationPhoto } from '../../types'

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
export function PenjurianFunnel({ event, approved }: { event: ContestEvent; approved: Registration[] }) {
  const { state, saveJudgingMark, addCustomWinner, toggleShortlist } = useStore()
  const toast = useToast()
  // Fase A: kategori Open belum dibuka — funnel Baby + Kids saja.
  const categories: Category[] = ['BABY', 'KIDS']
  const [category, setCategory] = useState<Category>('BABY')
  const activeCategory = categories.includes(category) ? category : 'BABY'
  // Babak yang sedang dilihat: mulai dari babak berjalan saat halaman
  // dibuka, lalu TIDAK ikut meloncat saat foto pertama lolos — juri
  // pindah babak hanya lewat tombol Lanjut / chip babak.
  const [viewRound, setViewRound] = useState<number>(() =>
    judgingCurrentRound(
      (state.judgingMarks ?? []).filter((m) => m.eventId === event.id && m.category === 'BABY'),
      'BABY',
    ))
  const [detailId, setDetailId] = useState<string | null>(null)
  const [compareMode, setCompareMode] = useState(false)
  const [compareIds, setCompareIds] = useState<(string | null)[]>([null, null])
  const [pendingAdvance, setPendingAdvance] = useState<FunnelPhoto | null>(null)
  const [scoreDraft, setScoreDraft] = useState('')
  const [predicateTitle, setPredicateTitle] = useState('')
  const [predicatePrizeId, setPredicatePrizeId] = useState<number | ''>('')
  const [predicateSaving, setPredicateSaving] = useState(false)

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
  const remaining = progress.alive + progress.advanced
  // Bintang Favorit lama (isShortlisted, kini tersimpan server) ikut
  // tampil sebagai kandidat — migrasi tampilan, tanpa menulis ulang data.
  const isCandidatePhoto = (fp: FunnelPhoto) =>
    (markByPhoto.get(fp.photoId)?.isCandidate ?? false) || fp.photo.isShortlisted
  const candidates = allPhotos.filter(isCandidatePhoto)
  const detail = detailId ? allPhotos.find((p) => p.photoId === detailId) : undefined
  const prizeList = eventPrizes(event.id, state.prizes)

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

  const advance = (fp: FunnelPhoto) => {
    if (judgingNeedsSoftLimitWarning(allPhotos, marks, round, fp.registrationId, fp.photoId)) {
      setPendingAdvance(fp)
      return
    }
    void saveMark(fp, { round: round + 1, eliminated: false })
  }
  const undoAdvance = (fp: FunnelPhoto) => void saveMark(fp, { round, eliminated: false })
  const eliminate = (fp: FunnelPhoto) => void saveMark(fp, { round, eliminated: true })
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

  const stateBadge = (fp: FunnelPhoto) => {
    const st = judgingPhotoState(markByPhoto.get(fp.photoId), round)
    if (st === 'advanced') return <Badge tone="green">Lolos ke Babak {round + 1}</Badge>
    if (st === 'eliminated') return <Badge tone="red">Gugur</Badge>
    return <Badge tone="slate">Belum diputus</Badge>
  }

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

  return (
    <Card dense>
      <SectionTitle
        dense
        title="Penjurian Bertahap (Funnel)"
        subtitle="Babak seleksi berurutan per kategori — ketuk foto untuk detail besar, tandai Lolos/Gugur, bintang untuk kandidat juara. Keadaan tersimpan di server."
      />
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
          Babak {round} · {remaining} foto tersisa dari {progress.pool}
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-brand-800">
          {progress.advanced} sudah lolos ke babak berikutnya · {progress.alive} belum diputus · {progress.eliminated} gugur
          {candidates.length > 0 ? ` · ${candidates.length} kandidat juara` : ''}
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
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => {
              if (progress.advanced === 0) {
                toast(`Belum ada foto yang lolos dari Babak ${round} — tandai Lolos dulu sebelum lanjut.`, 'info')
                return
              }
              setViewRound(round + 1)
            }}
          >
            Lanjut Babak Berikutnya <ArrowRight size={14} />
          </Button>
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {pool.map((fp) => {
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

      {candidates.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-900">
            <Star size={14} fill="currentColor" /> Kandidat juara kategori {categoryLabel(activeCategory)} ({candidates.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {candidates.map((fp) => (
              <button
                key={fp.photoId}
                type="button"
                onClick={() => openDetail(fp)}
                className="app-press flex items-center gap-2 rounded-xl border border-amber-200 bg-white py-1 pl-1 pr-2.5 text-left"
                aria-label={`Detail kandidat ${fp.reg.childFullName}`}
              >
                <PhotoImg photoId={fp.photoId} src={fp.photo.rawPhotoUrl} alt={fp.reg.childFullName} className="h-10 w-9 rounded-lg object-cover" />
                <span className="min-w-0">
                  <span className="block max-w-[140px] truncate text-[11px] font-semibold text-slate-800">{fp.reg.childFullName}</span>
                  <span className="block text-[10px] text-slate-500">#{padNumber(fp.reg.participantNumber ?? 0)} · Babak {markByPhoto.get(fp.photoId)?.round ?? 1}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-amber-800">Ketuk kandidat untuk menetapkan predikat pemenang resminya di babak final.</p>
        </div>
      )}

      <Modal open={!!detail} onClose={() => setDetailId(null)} title={detail ? `${detail.reg.childFullName} · #${padNumber(detail.reg.participantNumber ?? 0)}` : ''}>
        {detail && (
          <div className="space-y-3">
            <PhotoImg photoId={detail.photoId} src={detail.photo.rawPhotoUrl} alt={detail.reg.childFullName} className="max-h-[55vh] w-full rounded-xl object-contain" />
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="purple">{categoryLabel(activeCategory)}</Badge>
              {stateBadge(detail)}
              <span className="text-[11px] text-slate-500">Babak {round} dari penjurian bertahap</span>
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
              <div className="grid gap-2 sm:grid-cols-2">
                <Input label="Predikat / gelar *" value={predicateTitle} onChange={(e) => setPredicateTitle(e.target.value)} placeholder="Contoh: Best of the Best" />
                <Select label="Hadiah" value={predicatePrizeId} onChange={(e) => setPredicatePrizeId(e.target.value === '' ? '' : Number(e.target.value))}>
                  <option value="">Tanpa hadiah (hanya predikat)</option>
                  {prizeList.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}{p.cashAmount > 0 ? ` — ${rupiah(p.cashAmount)}` : ''}{prizeGiftLabel(p) ? ` + ${prizeGiftLabel(p)}` : ''}</option>
                  ))}
                </Select>
              </div>
              <Button className="mt-2" onClick={assignPredicate} disabled={predicateSaving}>
                <Trophy size={15} /> {predicateSaving ? 'Menyimpan…' : 'Tetapkan Predikat'}
              </Button>
              <p className="mt-1.5 text-[11px] leading-relaxed text-gold-800">Memakai jalur penetapan pemenang yang sama seperti Tambah Pemenang Predikat Baru.</p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingAdvance}
        onClose={() => setPendingAdvance(null)}
        title="Foto ketiga peserta yang sama"
        message={pendingAdvance ? `${pendingAdvance.reg.childFullName} sudah punya 2 foto yang lolos dari Babak ${round}. Meloloskan foto ketiga tetap boleh — lanjutkan?` : ''}
        confirmLabel="Ya, tetap loloskan"
        onConfirm={() => {
          if (pendingAdvance) void saveMark(pendingAdvance, { round: round + 1, eliminated: false })
          setPendingAdvance(null)
        }}
      />
    </Card>
  )
}
