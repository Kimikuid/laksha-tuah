import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { AlertTriangle, CalendarDays, Copy, Gift, ImagePlus, Package, Pencil, Plus, Sparkles, Trash2, Users } from 'lucide-react'
import { eventFormDirty, registrationDays, validateEventForm } from '../../lib/eventForm'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Modal, SectionTitle, Select, Textarea, Toggle, useFokusSorot } from '../../components/ui'
import { useToast } from '../../components/ui'
import { deleteArtwork, qrisImageSrc, saveArtwork } from '../../lib/assetStore'
import { dataUrlToBase64, gasUploadQrisImage, isGasEnabled } from '../../lib/gas'
import { ALL_CATEGORIES, categoryLabel, categoryRangeLabel, CRITERIA, enabledCategoriesOf, eventIg, eventWa, formatDate, getEvent, parseEnabledCategories, readFileAsDataURL, REQUIREMENTS, rupiah } from '../../lib/utils'
import type { Category, ContestEvent, EventStatus } from '../../types'
import {
  eventDeleteConfirmMatches, eventDeleteProgressPct, eventDeleteSummaryLines,
  type EventDeletePreview, type EventDeleteStep,
} from '../../lib/eventDelete'

const statuses: EventStatus[] = ['DRAFT', 'OPEN', 'CLOSED_JUDGING', 'ANNOUNCED', 'ARCHIVED']
const tone: Record<EventStatus, 'slate' | 'green' | 'amber' | 'blue' | 'purple'> = {
  DRAFT: 'slate', OPEN: 'green', CLOSED_JUDGING: 'amber', ANNOUNCED: 'blue', ARCHIVED: 'purple',
}

export function Event() {
  const { state, saveEvent, createEvent, setEventStatus, duplicateEvent, setActiveEvent, deleteEventPreview, deleteEventStep } = useStore()
  const toast = useToast()
  const [duplicatingId, setDuplicatingId] = useState<number | null>(null)
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState<ContestEvent | null>(null)
  const [formOriginal, setFormOriginal] = useState<ContestEvent | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const dirty = eventFormDirty(formOriginal, form)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [createOpen, setCreateOpen] = useState(false)
  const [newNumber, setNewNumber] = useState(state.events.length + 1)
  const [newTheme, setNewTheme] = useState('Bebas')
  const [duplicateFrom, setDuplicateFrom] = useState<number | undefined>(undefined)
  const [qrisUrl, setQrisUrl] = useState('')
  const qrisRef = useRef<HTMLInputElement>(null)
  // Hapus Event + Telegram (2026-12-13): dialog ringkasan + konfirmasi
  // ketik + progres bertahap (server resumable, lihat lib/eventDelete).
  const [deleteTarget, setDeleteTarget] = useState<ContestEvent | null>(null)
  const [deletePreview, setDeletePreview] = useState<EventDeletePreview | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleteRunning, setDeleteRunning] = useState(false)
  const [deleteStep, setDeleteStep] = useState<EventDeleteStep | null>(null)
  const [deleteTotalWork, setDeleteTotalWork] = useState(0)
  const [deleteStalled, setDeleteStalled] = useState(false)
  const deleteStopRef = useRef(false)

  const openDelete = async (e: ContestEvent) => {
    setDeleteTarget(e)
    setDeletePreview(null)
    setDeleteConfirm('')
    setDeleteStep(null)
    setDeleteStalled(false)
    deleteStopRef.current = false
    const preview = await deleteEventPreview(e.id)
    setDeletePreview(preview)
    setDeleteTotalWork(preview.telegramWork + preview.dataRows)
    if (!preview.ok) toast(preview.message ?? 'Gagal memuat ringkasan hapus event.', 'error')
  }

  const runDelete = async (force = false) => {
    if (!deleteTarget || deleteRunning) return
    setDeleteRunning(true)
    setDeleteStalled(false)
    deleteStopRef.current = false
    let confirmText = deleteConfirm
    let lastRemaining = -1
    let stall = 0
    try {
      for (let i = 0; i < 200; i++) {
        if (deleteStopRef.current) break
        const step = await deleteEventStep(deleteTarget.id, confirmText, force)
        confirmText = '' // langkah lanjutan memakai job server
        setDeleteStep(step)
        if (!step.ok) { toast(step.message, 'error'); break }
        if (step.done) {
          toast(step.message)
          setDeleteTarget(null)
          break
        }
        if (step.remaining === lastRemaining) stall++
        else { stall = 0; lastRemaining = step.remaining }
        if (stall >= 2) { setDeleteStalled(true); break }
        if (step.rateLimited) await new Promise((r) => setTimeout(r, 6000))
      }
    } finally {
      setDeleteRunning(false)
    }
  }

  useEffect(() => {
    let alive = true
    void qrisImageSrc(form?.qrisImageKey).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [form?.qrisImageKey])

  const onQris = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !form) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('Gunakan PNG, JPG, atau WEBP.', 'error'); return }
    const dataUrl = await readFileAsDataURL(file)
    const previous = form.qrisImageKey
    if (isGasEnabled()) {
      // Unggah ke repo lewat GAS: URL Pages-nya disimpan supaya peserta
      // di perangkat lain ikut melihat QRIS event ini.
      try {
        const up = await gasUploadQrisImage(file.name, dataUrlToBase64(dataUrl))
        updateForm({ ...form, qrisImageKey: up.pagesUrl })
        setQrisUrl(dataUrl)
        toast('Gambar QRIS terunggah — tampil ke peserta sesudah deploy Pages (±2 menit).')
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Unggah gambar QRIS gagal.', 'error')
      }
      return
    }
    const key = await saveArtwork(file, dataUrl)
    updateForm({ ...form, qrisImageKey: key })
    setQrisUrl(dataUrl)
    if (previous && previous !== key) void deleteArtwork(previous)
  }

  const removeQris = () => {
    if (!form) return
    if (form.qrisImageKey) void deleteArtwork(form.qrisImageKey)
    updateForm({ ...form, qrisImageKey: undefined })
    setQrisUrl('')
  }

  const location = useLocation()
  const deep = parseDeepLink(location.search)
  useFokusSorot(deep.fokus)
  const deepDone = useRef(false)
  const openEdit = (e: ContestEvent) => { setEditId(e.id); const copy = JSON.parse(JSON.stringify(e)) as ContestEvent; copy.enabledCategories = enabledCategoriesOf(copy); setForm(copy); setFormOriginal(JSON.parse(JSON.stringify(copy)) as ContestEvent); setErrors({}); setConfirmDiscard(false) }
  const closeEdit = () => { if (dirty) { setConfirmDiscard(true); return } setEditId(null); setForm(null); setFormOriginal(null) }
  const discardEdit = () => { setConfirmDiscard(false); setEditId(null); setForm(null); setFormOriginal(null) }
  // Deep-link Wizard Setup: langsung buka modal edit event yang disiapkan.
  useEffect(() => {
    if (deepDone.current || deep.aksi !== 'edit-event') return
    const target = state.events.find((e) => e.id === state.activeEventId && e.status === 'OPEN')
      ?? state.events.find((e) => e.status === 'OPEN')
      ?? [...state.events].sort((a, b) => b.eventNumber - a.eventNumber)[0]
    if (target) { deepDone.current = true; openEdit(target) }
  })

  const validateForm = validateEventForm
  // Setiap perubahan langsung divalidasi supaya pesan muncul di dekat
  // field-nya saat itu juga, bukan menunggu tombol Simpan ditekan.
  const updateForm = (next: ContestEvent) => { setForm(next); setErrors(validateEventForm(next)) }
  const save = async () => {
    if (!form) return
    const errs = validateForm(form)
    setErrors(errs)
    if (Object.keys(errs).length > 0) { toast('Periksa kembali isian yang bertanda merah.', 'error'); return }
    const res = await saveEvent(form)
    if (!res.ok) { toast(res.message, 'error'); return }
    setEditId(null); setForm(null); setFormOriginal(null); toast(res.message)
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle title="Manajemen Seri Event" subtitle="Buat, duplikat, edit konfigurasi, dan kendalikan status event" action={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> Event Baru</Button>} />
        <div className="space-y-3">
          {state.events.length === 0 && (
            <div className="rounded-2xl bg-[var(--canvas)] p-4 text-sm leading-relaxed text-slate-600">
              <p className="font-display text-base font-bold text-slate-900">Belum ada event — semua default sudah siap</p>
              <p className="mt-1">Buat event pertama dan preset bawaan langsung terpasang: 5 paket, 6 hadiah, pembayaran QRIS/DANA/BNI, FAQ, 15 template, buku modal, dan kategori Baby + Kids + Open. Owner tinggal mengecek lalu menambah atau mengurangi seperlunya.</p>
              <span data-fokus="buat-event-pertama" className="inline-block"><Button className="mt-3" onClick={() => setCreateOpen(true)}><Plus size={16} /> Buat Event Pertama</Button></span>
            </div>
          )}
          {[...state.events].reverse().map((e) => {
            const peserta = state.registrations.filter((r) => r.eventId === e.id && r.status !== 'REJECTED').length
            const hadiah = state.prizes.filter((x) => x.eventId === e.id).length
            const promo = state.specialOffers.filter((x) => x.eventId === e.id && x.isActive)
            const hari = registrationDays(e)
            return (
            <Card key={e.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold text-slate-900">Event Ke-{e.eventNumber}</h3>
                <Badge tone={tone[e.status]}>{e.status.replace(/_/g, ' ')}</Badge>
                {state.activeEventId === e.id && <Badge tone="green">Sedang dikelola</Badge>}
              </div>
              <p className="mt-1 text-sm text-slate-600">Tema <strong className="text-slate-800">{e.theme}</strong> · {ALL_CATEGORIES.map((c) => enabledCategoriesOf(e).includes(c) ? categoryLabel(c) : null).filter(Boolean).join(' + ') || 'Belum ada kategori aktif'}</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><CalendarDays size={14} className="shrink-0" /> Buka {formatDate(e.openDate)} · Tutup {formatDate(e.closeDate)}{hari ? ` (${hari} hari)` : ''} · Pengumuman {formatDate(e.announcementDate)}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--canvas)] px-2.5 py-1"><Users size={13} /> {peserta} peserta</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--canvas)] px-2.5 py-1"><Package size={13} /> {e.packages.filter((x) => x.isActive).length} paket aktif</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--canvas)] px-2.5 py-1"><Gift size={13} /> {hadiah} hadiah</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--canvas)] px-2.5 py-1"><Sparkles size={13} /> {promo.length ? promo.map((x) => x.title).join(', ') : 'Tanpa promo'}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => openEdit(e)}><Pencil size={14} /> Edit Event</Button>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">Status
                  <Select aria-label={`Status Event Ke-${e.eventNumber}`} value={e.status} onChange={async (ev) => { const res = await setEventStatus(e.id, ev.target.value as EventStatus); toast(res.message, res.ok ? 'success' : 'error') }} className="w-40">
                    {statuses.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                  </Select>
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={duplicatingId === e.id}
                  onClick={async () => {
                    setDuplicatingId(e.id)
                    const newId = await duplicateEvent(e.id)
                    setDuplicatingId(null)
                    if (newId == null) { toast('Gagal menduplikasi event.', 'error'); return }
                    const newNumber = state.events.reduce((m, x) => Math.max(m, x.eventNumber), 0) + 1
                    toast(`Event Ke-${newNumber} dibuat sebagai DRAFT dari Event Ke-${e.eventNumber}.`)
                    setActiveEvent(newId)
                  }}
                >
                  <Copy size={14} /> {duplicatingId === e.id ? 'Menduplikasi…' : 'Duplikat'}
                </Button>
                <Button size="sm" variant="danger" onClick={() => void openDelete(e)}>
                  <Trash2 size={14} /> Hapus
                </Button>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                Duplikat menyalin paket, hadiah, pembayaran, template, dan struktur buku biaya (harga modal direset Rp0) sebagai event DRAFT berikutnya — pendaftar dan pemenang tidak ikut.
              </p>
            </Card>
            )
          })}
        </div>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Buat Event Baru">
        <div className="space-y-3">
          <Input label="Nomor Event" type="number" min={1} value={newNumber} onChange={(e) => setNewNumber(Number(e.target.value))} />
          <Input label="Tema" value={newTheme} onChange={(e) => setNewTheme(e.target.value)} />
          <Select label="Duplikat konfigurasi dari" value={duplicateFrom ?? ''} onChange={(e) => setDuplicateFrom(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">Tidak ada (preset default lengkap)</option>
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button onClick={async () => { const res = await createEvent(newNumber, newTheme || 'Bebas', duplicateFrom); if (!res.ok) { toast(res.message, 'error'); return } setCreateOpen(false); toast(`Event Ke-${newNumber} dibuat.`) }}><Copy size={15} /> Buat Event</Button>
          </div>
        </div>
      </Modal>


      <Modal open={!!deleteTarget} onClose={() => { deleteStopRef.current = true; setDeleteTarget(null) }} title={deleteTarget ? `Hapus Event Ke-${deleteTarget.eventNumber}?` : 'Hapus Event'}>
        {deleteTarget && (
          <div className="space-y-3">
            {!deletePreview && <p className="text-sm text-slate-500">Memuat ringkasan yang akan terhapus…</p>}
            {deletePreview && !deletePreview.ok && (
              <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{deletePreview.message}</p>
            )}
            {deletePreview?.ok && (
              <>
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm leading-relaxed text-rose-900">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <span>
                    <strong>{deletePreview.title}</strong> akan dihapus permanen beserta data dan penyimpanan
                    Telegram-nya. Tindakan ini <strong>tidak bisa dibatalkan</strong>.
                    {deletePreview.paidRegistrations > 0 && (
                      <> Event ini punya <strong>{deletePreview.paidRegistrations} pendaftar berbayar</strong> — pastikan memang ini yang ingin dihapus.</>
                    )}
                  </span>
                </div>
                <div>
                  <p className="label">Yang ikut terhapus</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-600">
                    {eventDeleteSummaryLines(deletePreview).map((line) => <li key={line}>{line}</li>)}
                  </ul>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    Event lain dan akun staf tidak tersentuh. Disarankan unduh cadangan dulu di menu{' '}
                    <Link to="/owner/ekspor" className="font-semibold text-brand-700 underline">Ekspor &amp; Cadangan</Link>{' '}
                    sebelum menghapus.
                  </p>
                </div>
                {deletePreview.jobInProgress && !deleteStep && (
                  <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                    Penghapusan event ini sudah pernah dimulai dan belum selesai — lanjutkan dari titik terakhir,
                    yang sudah terhapus tidak diulang.
                  </p>
                )}
                {!deletePreview.jobInProgress && !deleteStep && (
                  <Input
                    label={`Ketik ${deletePreview.confirmPhrase} untuk mengonfirmasi`}
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder={deletePreview.confirmPhrase}
                    autoComplete="off"
                  />
                )}
                {deleteStep && !deleteStep.done && (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                      <span>{deleteStep.phase === 'telegram' ? 'Membersihkan Telegram' : 'Menghapus data event'}</span>
                      <span>{eventDeleteProgressPct(deleteStep.remaining, deleteTotalWork)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-brand-600 transition-all"
                        style={{ width: `${eventDeleteProgressPct(deleteStep.remaining, deleteTotalWork)}%` }}
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-slate-500">
                      Sisa {deleteStep.remaining} pekerjaan · topik terhapus {deleteStep.topicsDeleted} ·
                      pesan terhapus {deleteStep.messagesDeleted} · baris data terhapus {deleteStep.dataRowsDeleted}
                      {deleteStep.failures > 0 && <> · gagal {deleteStep.failures} kali</>}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-500">{deleteStep.message}</p>
                    {deleteStep.lastError && <p className="text-xs text-rose-600">{deleteStep.lastError}</p>}
                  </div>
                )}
                {deleteStalled && (
                  <p className="rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
                    Sebagian penyimpanan Telegram gagal dihapus berulang kali. Coba lagi nanti, atau tetap hapus
                    data eventnya dan bersihkan sisa Telegram manual.
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" onClick={() => { deleteStopRef.current = true; setDeleteTarget(null) }}>
                    {deleteRunning ? 'Jeda (bisa dilanjutkan)' : 'Batal'}
                  </Button>
                  {deleteStalled && !deleteRunning && (
                    <Button variant="danger" onClick={() => void runDelete(true)}>
                      Tetap Hapus Data
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    disabled={deleteRunning || (!deletePreview.jobInProgress && !deleteStep && !eventDeleteConfirmMatches(deleteConfirm, deleteTarget.eventNumber))}
                    onClick={() => void runDelete(false)}
                  >
                    <Trash2 size={14} />
                    {deleteRunning
                      ? 'Menghapus…'
                      : deletePreview.jobInProgress || deleteStep
                        ? 'Lanjutkan Penghapusan'
                        : 'Hapus Event + Telegram'}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!editId} onClose={closeEdit} title={`Edit Event Ke-${getEvent(state.events, editId ?? 0)?.eventNumber ?? ''}`} width="max-w-2xl">
        {form && (
          <div className="space-y-5">
            {dirty && (
              <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" /> Ada perubahan belum tersimpan — tekan Simpan Perubahan di bawah.
              </p>
            )}

            <section>
              <p className="text-sm font-bold text-slate-900">Dasar</p>
              <p className="mb-2 text-[11px] text-slate-400">Nama dan tema yang tampil ke peserta.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div data-fokus="edit-event"><Input label="Judul event *" value={form.title} error={errors.title} onChange={(e) => updateForm({ ...form, title: e.target.value })} /></div>
                <Input label="Tema lomba *" value={form.theme} error={errors.theme} onChange={(e) => updateForm({ ...form, theme: e.target.value })} placeholder="Contoh: Sadar Kamera" />
                <Select label="Status event" value={form.status} onChange={(e) => updateForm({ ...form, status: e.target.value as EventStatus })}>
                  {statuses.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                </Select>
              </div>
            </section>

            <section>
              <p className="text-sm font-bold text-slate-900">Tanggal pendaftaran</p>
              <p className="mb-2 text-[11px] text-slate-400">
                Urutannya: buka → tutup → pengumuman.
                {registrationDays(form) ? ` Pendaftaran berjalan ${registrationDays(form)} hari.` : ''}
              </p>
              <div className="grid gap-3 sm:grid-cols-3" data-fokus="tanggal-event">
                <Input label="Tanggal buka *" type="date" value={form.openDate.slice(0, 10)} error={errors.openDate} onChange={(e) => updateForm({ ...form, openDate: e.target.value ? new Date(e.target.value).toISOString() : '' })} />
                <Input label="Tanggal tutup *" type="date" value={form.closeDate.slice(0, 10)} error={errors.closeDate} onChange={(e) => updateForm({ ...form, closeDate: e.target.value ? new Date(e.target.value).toISOString() : '' })} />
                <Input label="Tanggal pengumuman *" type="date" value={form.announcementDate.slice(0, 10)} error={errors.announcementDate} onChange={(e) => updateForm({ ...form, announcementDate: e.target.value ? new Date(e.target.value).toISOString() : '' })} />
              </div>
            </section>

            <section>
              <p className="text-sm font-bold text-slate-900">Kategori peserta</p>
              <p className="mb-2 text-[11px] text-slate-400">Saklar kategori yang dibuka untuk pendaftaran baru, plus batas usianya.</p>
              <div className="space-y-2.5 rounded-xl border border-slate-200 p-3">
                {ALL_CATEGORIES.map((cat: Category) => {
                  const active = enabledCategoriesOf(form).includes(cat)
                  const participantCount = state.registrations.filter((r) => r.eventId === form.id && r.category === cat && r.status !== 'REJECTED').length
                  return (
                    <div key={cat} className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Toggle
                          checked={active}
                          label={`${categoryLabel(cat)}${cat === 'OPEN' ? ' (14+)' : ''} — ${active ? 'dibuka' : 'ditutup'}`}
                          onChange={(v) => {
                            const next = v
                              ? parseEnabledCategories([...enabledCategoriesOf(form), cat])
                              : enabledCategoriesOf(form).filter((c) => c !== cat)
                            updateForm({ ...form, enabledCategories: next })
                          }}
                        />
                        <p className="mt-0.5 pl-14 text-[11px] leading-relaxed text-slate-400">{categoryRangeLabel(form, cat)}</p>
                        {!active && participantCount > 0 && (
                          <p className="mt-1 flex items-start gap-1.5 pl-14 text-[11px] font-semibold leading-relaxed text-amber-700">
                            <AlertTriangle size={13} className="mt-px shrink-0" />
                            <span>{participantCount} peserta {categoryLabel(cat)} sudah terdaftar. Mereka tetap aman dan tetap bisa dinilai/diumumkan — saklar mati hanya memblokir pendaftaran baru kategori ini.</span>
                          </p>
                        )}
                      </div>
                      <Badge tone={active ? 'green' : 'slate'}>{active ? 'Aktif' : 'Segera Hadir'}</Badge>
                    </div>
                  )
                })}
                {errors.enabledCategories && <p className="text-xs font-semibold text-rose-600">{errors.enabledCategories}</p>}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Input label="Baby — maks. usia (bulan) *" type="number" min={1} max={120} value={form.babyMaxMonths} error={errors.babyMaxMonths} onChange={(e) => updateForm({ ...form, babyMaxMonths: Number(e.target.value) })} hint={categoryRangeLabel(form, 'BABY')} />
                <Input label="Kids — maks. usia (bulan) *" type="number" min={1} max={240} value={form.kidsMaxMonths} error={errors.kidsMaxMonths} onChange={(e) => updateForm({ ...form, kidsMaxMonths: Number(e.target.value) })} hint={categoryRangeLabel(form, 'KIDS')} />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">Kategori ditentukan otomatis dari tanggal lahir saat mendaftar; saklar dan batas ini juga ditegakkan di server.</p>
            </section>

            <section>
              <p className="text-sm font-bold text-slate-900">Kontak &amp; pembayaran</p>
              <p className="mb-2 text-[11px] text-slate-400">Yang dilihat peserta saat mau bertanya dan membayar.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Nomor WhatsApp panitia" value={form.waNumber ?? ''} error={errors.waNumber} onChange={(e) => updateForm({ ...form, waNumber: e.target.value })} placeholder="085113742889" hint="Kosong = pakai nomor baku Laksha Tuah." />
                <Input label="Akun Instagram panitia" value={form.igHandle ?? ''} onChange={(e) => updateForm({ ...form, igHandle: e.target.value })} placeholder="lakshaphotocontest" hint="Kosong = pakai akun baku @lakshaphotocontest." />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">Tampil di Beranda: WA {eventWa(form)} · IG {eventIg(form)}</p>
              <label className="mt-3 block" data-fokus="instruksi-pembayaran"><span className="label">Instruksi pembayaran</span><textarea className="input min-h-[72px]" value={form.paymentInfo ?? ''} onChange={(e) => updateForm({ ...form, paymentInfo: e.target.value })} placeholder="Contoh: Transfer BCA 123... a.n. Panitia" /></label>
              <div className="mt-3 rounded-xl border border-slate-200 p-4">
                <p className="label">QRIS panitia (opsional)</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="ghost" onClick={() => qrisRef.current?.click()}><ImagePlus size={14} /> Upload QRIS</Button>
                  <input ref={qrisRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onQris} />
                  {qrisUrl && <img src={qrisUrl} alt="QRIS panitia" className="h-20 w-20 rounded-lg border border-slate-200 object-contain" />}
                  {qrisUrl && <button onClick={removeQris} className="text-xs font-semibold text-rose-500 hover:text-rose-700"><Trash2 size={13} className="inline" /> Hapus</button>}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">Gambar QRIS asli milik panitia. Jika kosong, pendaftar tetap bisa memilih transfer/e-wallet.</p>
              </div>
              <div className="mt-3">
                <p className="label">Paket pendaftaran event ini</p>
                <div className="rounded-xl border border-slate-200 p-3">
                  <ul className="space-y-1">
                    {form.packages.map((p) => (
                      <li key={p.id} className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="min-w-0 break-words font-semibold text-slate-700">{p.packageName}{p.isActive ? '' : ' · nonaktif'}</span>
                        <span className="shrink-0 text-slate-500">{p.photoQuota} foto · {rupiah(p.price)}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to="/owner/paket" className="btn btn-ghost mt-2.5 px-3 py-1.5 text-xs">Kelola Paket Pendaftaran</Link>
                </div>
              </div>
            </section>

            <section>
              <p className="text-sm font-bold text-slate-900">Tampilan &amp; teks lomba</p>
              <p className="mb-2 text-[11px] text-slate-400">Deskripsi, syarat, dan kriteria yang tampil di Beranda.</p>
              <label className="block"><span className="label">Deskripsi event</span><textarea className="input min-h-[80px]" value={form.description} onChange={(e) => updateForm({ ...form, description: e.target.value })} /></label>
              <div className="mt-3 flex flex-wrap gap-6 rounded-xl bg-slate-50 p-4">
                <Toggle checked={form.isAntiZonkActive} onChange={(v) => updateForm({ ...form, isAntiZonkActive: v })} label="Promo Anti Zonk aktif" />
                <Toggle checked={form.isGiveawayActive} onChange={(v) => updateForm({ ...form, isGiveawayActive: v })} label="Giveaway aktif" />
              </div>
              {form.isGiveawayActive && <div className="mt-3"><Input label="Label Giveaway" value={form.giveawayTitle} onChange={(e) => updateForm({ ...form, giveawayTitle: e.target.value })} /></div>}
              <p className="mb-2 mt-4 text-[11px] leading-relaxed text-slate-400">Syarat &amp; kriteria: satu baris per poin — tampil apa adanya di Beranda, poster SOP, dan caption. Kosongkan seluruh isi untuk kembali ke teks baku SOP.</p>
              <Textarea label={`Syarat lomba · ${(form.termsText ?? REQUIREMENTS).length} poin`} className="min-h-[180px] font-mono text-xs leading-relaxed" value={(form.termsText ?? REQUIREMENTS).join('\n')} onChange={(e) => updateForm({ ...form, termsText: e.target.value.split('\n') })} />
              <div className="mt-3">
                <Textarea label={`Kriteria penilaian · ${(form.criteriaText ?? CRITERIA).length} poin`} className="min-h-[220px] font-mono text-xs leading-relaxed" value={(form.criteriaText ?? CRITERIA).join('\n')} onChange={(e) => updateForm({ ...form, criteriaText: e.target.value.split('\n') })} />
              </div>
            </section>

            <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom,0px))]" />
            <div className="sticky bottom-0 -mx-1 flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/95 px-3 py-3 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.25)] backdrop-blur">
              <span className="min-w-0 text-xs font-semibold text-slate-500">{dirty ? 'Perubahan belum tersimpan' : 'Tidak ada perubahan'}</span>
              <div className="flex shrink-0 gap-2">
                <Button variant="ghost" onClick={closeEdit}>Batal</Button>
                <Button onClick={save} disabled={!dirty}>Simpan Perubahan</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={confirmDiscard} onClose={() => setConfirmDiscard(false)} title="Buang perubahan?">
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-slate-600">Perubahan Edit Event belum tersimpan. Kalau dibuang, isian kembali seperti sebelum diedit.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDiscard(false)}>Lanjut mengedit</Button>
            <Button variant="danger" onClick={discardEdit}>Buang perubahan</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
