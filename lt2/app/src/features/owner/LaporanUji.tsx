import { useEffect, useState } from 'react'
import { Copy, FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Textarea } from '../../components/ui'
import { useToast } from '../../components/ui'
import { formatDate, isTestEventTitle, uid } from '../../lib/utils'
import type { TestReport } from '../../types'

export function LaporanUji() {
  const { state, duplicateEvent, saveEvent, seedTestData, deleteTestEvent, saveTestReport, deleteTestReport, setEventStatus } = useStore()
  const toast = useToast()
  const [sourceEventId, setSourceEventId] = useState<number>(state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [adminPassword, setAdminPassword] = useState('')
  const [adminPasswordFor, setAdminPasswordFor] = useState('')
  const [reportForm, setReportForm] = useState<TestReport | null>(null)
  const [reportTitle, setReportTitle] = useState('')
  const [reportBody, setReportBody] = useState('')
  const [reportEventId, setReportEventId] = useState<number>(0)
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<number | null>(null)
  const [pendingDeleteReport, setPendingDeleteReport] = useState<TestReport | null>(null)
  const [pendingRenameId, setPendingRenameId] = useState<number | null>(null)
  const [reportOpen, setReportOpen] = useState(false)

  const testEvents = state.events.filter((e) => isTestEventTitle(e.title))
  const firstEvent = state.events.find((e) => e.eventNumber === 1)
  const firstEventWinners = firstEvent ? state.winners.filter((w) => w.eventId === firstEvent.id) : []

  // duplicateEvent membuat DRAFT baru; judulnya belum mengandung TEST — beri
  // label TEST begitu event baru muncul di state (agar seedTestData mengizinkan).
  useEffect(() => {
    if (pendingRenameId === null) return
    const dup = state.events.find((e) => e.id === pendingRenameId)
    if (!dup) return
    if (!isTestEventTitle(dup.title)) saveEvent({ ...dup, title: `${dup.title} TEST`, status: 'DRAFT' })
    setPendingRenameId(null)
  }, [pendingRenameId, state.events, saveEvent])

  const createTestEvent = () => {
    const newId = duplicateEvent(sourceEventId)
    if (newId === null) { toast('Event sumber tidak ditemukan.', 'error'); return }
    setPendingRenameId(newId)
    toast(`Event uji dibuat dari Event Ke-${state.events.find((e) => e.id === sourceEventId)?.eventNumber ?? ''} (DRAFT, judul TEST). Jalankan data uji di bawah.`)
  }

  const runSeed = (eventId: number) => {
    const res = seedTestData(eventId)
    if (!res.ok) { toast(res.message, 'error'); return }
    if (res.adminPassword) {
      setAdminPassword(res.adminPassword)
      setAdminPasswordFor(state.events.find((e) => e.id === eventId)?.title ?? '')
    }
    toast(res.message)
  }

  const restoreFirstEvent = () => {
    if (!firstEvent) return
    const res = setEventStatus(firstEvent.id, 'OPEN')
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const saveReport = () => {
    if (!reportTitle.trim() || !reportBody.trim()) { toast('Judul dan isi laporan wajib diisi.', 'error'); return }
    if (!reportEventId) { toast('Pilih event uji untuk laporan ini.', 'error'); return }
    saveTestReport({
      id: reportForm?.id ?? uid('trep'), eventId: reportEventId,
      title: reportTitle.trim(), body: reportBody.trim(),
      createdAt: reportForm?.createdAt ?? new Date().toISOString(),
    })
    setReportForm(null); setReportTitle(''); setReportBody(''); setReportOpen(false)
    toast('Laporan uji disimpan.')
  }

  return (
    <div className="space-y-6">
      {state.currentRole !== 'OWNER' && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Test Mode khusus Owner — jalankan data uji hanya dengan sesi Owner.</p>
      )}

      <Card>
        <SectionTitle title="Laporan Uji — Test Mode" subtitle="Buat event uji dari event yang ada, isi data dummy, dan hapus bila selesai. Data uji tidak pernah menyentuh event asli." />
        <div className="flex flex-wrap items-end gap-2">
          <Select label="Duplikat konfigurasi dari" value={sourceEventId} onChange={(e) => setSourceEventId(Number(e.target.value))} className="w-52">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber} — {e.theme}</option>)}
          </Select>
          <Button onClick={createTestEvent}><FlaskConical size={16} /> Buat Event Uji</Button>
        </div>
        <p className="mt-2 text-xs text-slate-400">Event uji dibuat sebagai DRAFT berjudul TEST. Yang disalin: paket, hadiah, metode bayar, template, FAQ, tampilan Beranda, dan struktur buku biaya (harga direset Rp 0 / Rencana). Tidak disalin: pendaftaran, pemenang, kupon, dan desain.</p>

        {adminPassword && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">Kata sandi Admin uji — ditampilkan sekali saja</p>
            <p className="mt-1 text-xs text-amber-800">Akun: <strong>uji-admin@laksha.test</strong> ({adminPasswordFor}). Simpan dan/atau putar kata sandi ini sekarang — kata sandi tidak pernah disimpan dalam bentuk teks dan tidak akan ditampilkan lagi.</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="rounded-lg bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900">{adminPassword}</code>
              <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard?.writeText(adminPassword).then(() => toast('Kata sandi disalin.')).catch(() => toast('Gagal menyalin.', 'error')) }}><Copy size={14} /> Salin</Button>
              <Button size="sm" variant="ghost" onClick={() => { setAdminPassword(''); setAdminPasswordFor('') }}>Saya sudah menyimpan</Button>
            </div>
          </div>
        )}

        {testEvents.length === 0 ? (
          <p className="mt-4 py-4 text-center text-sm text-slate-500">Belum ada event uji. Buat event uji dari tombol di atas.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {testEvents.map((e) => {
              const regs = state.registrations.filter((r) => r.eventId === e.id)
              const hasSeed = regs.some((r) => r.childFullName.startsWith('Uji'))
              return (
                <Card key={e.id} className="!p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-slate-900">{e.title}</h3>
                        <Badge tone="slate">{e.status}</Badge>
                        <Badge tone={hasSeed ? 'green' : 'amber'}>{hasSeed ? 'Data uji aktif' : 'Belum ada data uji'}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{regs.length} pendaftar uji · {state.winners.filter((w) => w.eventId === e.id).length} pemenang · {state.eventCoupons.filter((c) => c.eventId === e.id).length} kupon event</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => runSeed(e.id)} disabled={hasSeed}>{hasSeed ? 'Data uji sudah dibuat' : 'Jalankan Data Uji'}</Button>
                      <Button size="sm" variant="danger" onClick={() => setPendingDeleteEvent(e.id)}><Trash2 size={14} /> Hapus Event Uji</Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Event Ke-1" subtitle="Status event pertama dan tombol kembali ke OPEN" />
        {firstEvent ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-800">{firstEvent.title} — <Badge tone={firstEvent.status === 'OPEN' ? 'green' : 'blue'}>{firstEvent.status}</Badge></p>
              <p className="mt-1 text-xs text-slate-500">{firstEventWinners.length} pemenang tercatat{firstEventWinners.length > 0 ? ' — tombol Kembalikan ke OPEN akan ditolak sampai pemenang dicabut' : ''}.</p>
            </div>
            <Button disabled={firstEvent.status === 'OPEN'} onClick={restoreFirstEvent}>Kembalikan ke OPEN</Button>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Event Ke-1 tidak ditemukan.</p>
        )}
      </Card>

      <Card>
        <SectionTitle title="Laporan Uji Tersimpan" subtitle="Catatan hasil pengujian per event uji" action={<Button size="sm" onClick={() => { setReportForm(null); setReportOpen(true); setReportTitle(''); setReportBody(''); setReportEventId(testEvents[0]?.id ?? 0) }}><Plus size={15} /> Tulis Laporan</Button>} />
        {state.testReports.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Belum ada laporan uji tersimpan.</p>
        ) : (
          <div className="space-y-3">
            {[...state.testReports].reverse().map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{r.title}</p>
                    <p className="text-xs text-slate-400">Event #{r.eventId} · {formatDate(r.createdAt, true)}</p>
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{r.body}</p>
                  </div>
                  <div className="flex gap-1">
                    <button aria-label={`Edit ${r.title}`} onClick={() => { setReportForm(r); setReportOpen(true); setReportTitle(r.title); setReportBody(r.body); setReportEventId(r.eventId) }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={15} /></button>
                    <button aria-label={`Hapus ${r.title}`} onClick={() => setPendingDeleteReport(r)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={reportOpen} onClose={() => { setReportForm(null); setReportOpen(false); setReportTitle(''); setReportBody('') }} title={reportForm ? 'Edit Laporan Uji' : 'Tulis Laporan Uji'}>
        <div className="space-y-4">
          <Select label="Event uji" value={reportEventId} onChange={(e) => setReportEventId(Number(e.target.value))}>
            <option value={0}>Pilih event…</option>
            {testEvents.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </Select>
          <Input label="Judul laporan" value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} placeholder="Contoh: Uji alur daftar sampai approve" />
          <Textarea label="Isi laporan" value={reportBody} onChange={(e) => setReportBody(e.target.value)} placeholder="Tulis hasil pengujian, temuan, dan langkah berikutnya…" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setReportForm(null); setReportOpen(false); setReportTitle(''); setReportBody('') }}>Batal</Button>
            <Button onClick={saveReport}>Simpan Laporan</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={pendingDeleteEvent !== null}
        onClose={() => setPendingDeleteEvent(null)}
        title="Hapus event uji?"
        message="Event uji beserta seluruh datanya (pendaftar, pemenang, kupon, hadiah, paket, metode bayar, biaya, pengumuman, FAQ, testimoni, laporan uji, dan akun Admin uji) akan dihapus permanen."
        confirmLabel="Ya, hapus event uji"
        danger
        onConfirm={() => {
          if (pendingDeleteEvent === null) return
          const res = deleteTestEvent(pendingDeleteEvent)
          toast(res.message, res.ok ? 'success' : 'error')
          setPendingDeleteEvent(null)
        }}
      />
      <ConfirmDialog
        open={!!pendingDeleteReport}
        onClose={() => setPendingDeleteReport(null)}
        title="Hapus laporan uji?"
        message={pendingDeleteReport ? `Laporan "${pendingDeleteReport.title}" akan dihapus.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => { if (pendingDeleteReport) { deleteTestReport(pendingDeleteReport.id); toast('Laporan uji dihapus.'); setPendingDeleteReport(null) } }}
      />
    </div>
  )
}
