import { useEffect, useState } from 'react'
import { ChevronDown, Database, FileText, FlaskConical, KeyRound, Play, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, SectionTitle, useToast } from '../../components/ui'
import { formatDate } from '../../lib/utils'
import { BUILD_TEST_REPORT } from '../../assets/buildTestReport'
import type { ContestEvent, TestReport } from '../../types'

const TEST_ADMIN_EMAIL = 'admin.uji@laksha.test'

const isTestTitle = (title: string) => /\bTEST\b/i.test(title)

/**
 * Mode Uji & Laporan Uji (khusus Owner): cara aman menguji aplikasi tanpa
 * menyentuh data asli. Alurnya: duplikat event menjadi event DRAFT
 * berlabel TEST → isi dataset dummy lengkap (seedTestData, ditegakkan
 * server) → uji semua alur di event itu → hapus seluruh event TEST
 * (deleteTestEvent). Laporan pengujian tersimpan di sini sebagai catatan
 * permanen, termasuk laporan hasil pengujian saat Mode Uji dibangun.
 */
export function LaporanUji() {
  const { state, setEventStatus, duplicateEvent, seedTestData, deleteTestEvent, deleteTestReport, saveEvent, gasEnabled } = useStore()
  const toast = useToast()
  const [busy, setBusy] = useState<string>('')
  const [deleteTarget, setDeleteTarget] = useState<ContestEvent | null>(null)
  const [deleteReportId, setDeleteReportId] = useState<string | null>(null)
  const [openReport, setOpenReport] = useState<string | null>(null)
  // Password Admin dummy yang dibuat acak server saat seed — hanya hidup
  // di memori halaman ini dan ditampilkan SEKALI setelah pengisian data
  // uji; tidak pernah disimpan di kode maupun penyimpanan perangkat.
  const [seededAdminPassword, setSeededAdminPassword] = useState<string | null>(null)
  // ADAPTASI: duplicateEvent lt2 tidak menerima judul — event hasil
  // duplikat diganti judulnya menjadi berlabel TEST lewat saveEvent begitu
  // event itu muncul di state (tanpa label TEST, seedTestData menolak).
  const [pendingTestTitle, setPendingTestTitle] = useState<number | null>(null)

  // ADAPTASI PORT: live memakai api.listTestReports +
  // api.getTestSeededEvents via react-query; di lt2 laporan dibaca dari
  // state.testReports dan "sudah terisi data uji" diturunkan dari data itu
  // sendiri (pendaftar bernama "Uji…") — kriteria yang sama dengan guard
  // seedTestData di store.
  // TestReport lt2 tidak punya `verdict`/`createdBy` (live punya) — tipe
  // baris dilebarkan opsional agar badge & "oleh …" tetap tampil bila
  // baris dari sumber lain membawa field itu.
  type ReportRow = TestReport & { verdict?: string; createdBy?: string }
  const reports: ReportRow[] = [...(state.testReports ?? [])]
  const seededIds = new Set(
    state.events
      .filter((ev) => state.registrations.some((r) => r.eventId === ev.id && r.childFullName.startsWith('Uji')))
      .map((ev) => ev.id),
  )

  const events = [...state.events].sort((a, b) => a.eventNumber - b.eventNumber)
  const mainEvent = events.find((e) => !isTestTitle(e.title))
  const mainRegs = mainEvent ? state.registrations.filter((r) => r.eventId === mainEvent.id) : []
  const mainWinners = mainEvent ? state.winners.filter((w) => w.eventId === mainEvent.id) : []

  useEffect(() => {
    if (pendingTestTitle == null) return
    const created = state.events.find((e) => e.id === pendingTestTitle)
    if (!created) return
    setPendingTestTitle(null)
    if (!isTestTitle(created.title)) {
      saveEvent({ ...created, title: `Event Ke-${created.eventNumber} — TEST (Data Dummy)` })
    }
    toast(`Event TEST dibuat sebagai DRAFT (Event Ke-${created.eventNumber}). Isi data ujinya dari daftar di bawah.`)
  }, [pendingTestTitle, state.events])

  const createTestEvent = async (source: ContestEvent) => {
    setBusy(`dup-${source.id}`)
    // duplicateEvent kini async (mode GAS menunggu server); judul TEST
    // diterapkan oleh useEffect di atas begitu event hasil duplikat muncul.
    const newId = await duplicateEvent(source.id)
    if (newId == null) {
      toast('Gagal membuat event TEST.', 'error')
      setBusy('')
      return
    }
    setPendingTestTitle(newId)
    setBusy('')
  }

  const seed = async (ev: ContestEvent) => {
    setBusy(`seed-${ev.id}`)
    // seedTestData kini async — mode GAS memakai aksi server
    // seedTestEvent, mode lokal mengisi dataset dummy lokal.
    const res = await seedTestData(ev.id)
    if (!res.ok) {
      toast(res.message, 'error')
    } else {
      if (res.adminPassword) setSeededAdminPassword(res.adminPassword)
      toast(res.message)
    }
    setBusy('')
  }

  const removeTestEvent = async () => {
    if (!deleteTarget) return
    setBusy(`del-${deleteTarget.id}`)
    // deleteTestEvent kini async — mode GAS memakai aksi server
    // deleteTestEvent (tanpa rincian jumlah baris terhapus seperti live).
    const res = await deleteTestEvent(deleteTarget.id)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setDeleteTarget(null)
    setBusy('')
  }

  const removeReport = () => {
    if (!deleteReportId) return
    setBusy(`delrep-${deleteReportId}`)
    // ADAPTASI: deleteTestReport lt2 sinkron (id) => void.
    deleteTestReport(deleteReportId)
    toast('Laporan uji dihapus.')
    setDeleteReportId(null)
    setBusy('')
  }

  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <SectionTitle
        title="Mode Uji & Laporan Uji"
        subtitle="Uji seluruh alur aplikasi pada event salinan berlabel TEST — data event asli tidak pernah disentuh Mode Uji."
      />
      {/* OC-11: label jujur — dalam mode lokal (tanpa server GAS), data
          uji hanya simulasi di browser ini, bukan data server. */}
      {!gasEnabled && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium leading-relaxed text-amber-800 ring-1 ring-amber-200">
          Mode lokal: pengisian data uji di halaman ini hanya simulasi lokal di browser ini — bukan data server, dan tidak menguji jalur server (aksi seed/delete server tidak berjalan tanpa koneksi GAS).
        </p>
      )}

      <Card className="border-gold-200 bg-gold-50/60">
        <div className="flex gap-3">
          <span className="icon-tile shrink-0 bg-gold-100 text-gold-700"><FlaskConical size={18} /></span>
          <div className="min-w-0 text-xs leading-relaxed text-gold-900 sm:text-sm">
            <p className="font-bold">Cara kerja Mode Uji</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4">
              <li>Buat event TEST dari event yang ada — salinannya berstatus DRAFT dan berlabel TEST.</li>
              <li>Isi data uji: 10 peserta dummy semua status (termasuk sepasang kembar sebagai satu pendaftaran), hadiah medali + emas 1 gram, metode bayar dummy, kupon Golden Ticket &amp; Voucher, pengumuman, testimoni, dan buku biaya bernilai uji.</li>
              <li>Jalankan pengujian di event TEST itu (daftar, verifikasi, penjurian, keuangan, dan lainnya).</li>
              <li>Hapus event TEST — seluruh data dummy di dalamnya ikut terhapus, termasuk akun Admin uji.</li>
            </ol>
            <p className="mt-1.5">
              Pengaman server: pengisian &amp; penghapusan hanya berjalan pada event <strong>DRAFT + berlabel TEST</strong>; pengisian kedua ditolak agar dataset tidak ganda; event asli (termasuk Event Ke-1) selalu ditolak.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Event & Mode Uji" subtitle="Buat salinan TEST, isi data dummy, lalu hapus setelah pengujian selesai." dense />
        <div className="mt-2 space-y-2">
          {events.length === 0 && <EmptyState icon={<Database size={20} />} title="Belum ada event" description="Buat event lebih dulu dari menu Manajemen Event." />}
          {events.map((ev) => {
            const test = isTestTitle(ev.title)
            const seeded = seededIds.has(ev.id)
            const regCount = state.registrations.filter((r) => r.eventId === ev.id).length
            return (
              <div key={ev.id} className="rounded-xl border border-[var(--line)] bg-white p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="min-w-0 flex-1 break-words font-display text-sm font-bold text-slate-900">{ev.title}</p>
                  <Badge tone={ev.status === 'OPEN' ? 'green' : ev.status === 'DRAFT' ? 'slate' : 'blue'}>{ev.status.replace(/_/g, ' ')}</Badge>
                  {test && <Badge tone="amber">TEST</Badge>}
                  {seeded && <Badge tone="green">Sudah terisi data uji</Badge>}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">Event Ke-{ev.eventNumber} · {regCount} pendaftaran · Tema: {ev.theme}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {!test && (
                    <Button size="sm" variant="ghost" disabled={busy !== ''} onClick={() => void createTestEvent(ev)}>
                      <FlaskConical size={14} /> {busy === `dup-${ev.id}` ? 'Membuat…' : 'Buat Event TEST dari event ini'}
                    </Button>
                  )}
                  {test && ev.status === 'DRAFT' && !seeded && (
                    <Button size="sm" disabled={busy !== ''} onClick={() => void seed(ev)}>
                      <Play size={14} /> {busy === `seed-${ev.id}` ? 'Mengisi…' : 'Isi Data Uji'}
                    </Button>
                  )}
                  {test && ev.status === 'DRAFT' && (
                    <Button size="sm" variant="danger" disabled={busy !== ''} onClick={() => setDeleteTarget(ev)}>
                      <Trash2 size={14} /> Hapus Event TEST
                    </Button>
                  )}
                  {test && ev.status !== 'DRAFT' && (
                    <span className="text-[11px] leading-relaxed text-slate-500">Event TEST hanya bisa dihapus saat berstatus DRAFT — kembalikan ke DRAFT dari Manajemen Event bila ingin menghapusnya.</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {mainEvent && (
        <Card>
          <SectionTitle title={`Keadaan Event Utama — Event Ke-${mainEvent.eventNumber}`} subtitle="Mode Uji tidak mengubah event ini. Pemeriksaan & pemulihan status dilakukan manual oleh Owner." dense />
          <div className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
            <p>
              Status saat ini: <strong>{mainEvent.status.replace(/_/g, ' ')}</strong> · {mainRegs.length} pendaftaran · {mainWinners.length} pemenang tercatat.
              {mainRegs.length > 0 && (
                <> Pendaftaran yang ada: {mainRegs.map((r) => `${r.childFullName}${r.participantNumber ? ` (#${String(r.participantNumber).padStart(3, '0')})` : ''} — ${r.status.replace(/_/g, ' ')}`).join('; ')}.</>
              )}
            </p>
            {mainEvent.status === 'ANNOUNCED' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-200 bg-gold-50/70 px-3 py-2.5">
                <p className="min-w-0 flex-1 text-gold-900">
                  Event berstatus ANNOUNCED sehingga wizard Daftar tertutup untuk pendaftar baru. Bila pengumuman pemenang belum waktunya, kembalikan ke OPEN agar pendaftaran berjalan lagi.
                </p>
                <Button
                  size="sm"
                  disabled={busy !== ''}
                  onClick={() => { setEventStatus(mainEvent.id, 'OPEN'); toast(`Event Ke-${mainEvent.eventNumber} dikembalikan ke OPEN.`) }}
                >
                  <RotateCcw size={14} /> Kembalikan ke OPEN
                </Button>
              </div>
            )}
            {mainWinners.length > 0 && (
              <p className="flex gap-1.5">
                <ShieldAlert size={14} className="mt-0.5 shrink-0 text-gold-600" />
                <span>
                  Pemenang pada event utama tidak dihapus oleh Mode Uji. Bila pemenang itu berasal dari pengujian lama, keputusannya ada di Owner: biarkan sebagai riwayat, atau hapus penetapannya dari Panel Penjurian lalu hapus pendaftarannya dari Verifikasi (tombol Hapus Pendaftaran).
                </span>
              </p>
            )}
          </div>
        </Card>
      )}

      <Card>
        <SectionTitle title="Akun Admin Uji" subtitle="Dibuat otomatis saat data uji diisi; dihapus lagi saat event TEST dihapus." dense />
        <div className="mt-2 flex gap-3 text-xs leading-relaxed text-slate-600 sm:text-sm">
          <span className="icon-tile shrink-0 bg-brand-50 text-brand-700"><KeyRound size={18} /></span>
          <div className="min-w-0">
            <p>Email: <strong className="break-all">{TEST_ADMIN_EMAIL}</strong></p>
            {seededAdminPassword ? (
              <div className="mt-1 rounded-lg border border-gold-200 bg-gold-50 px-3 py-2">
                <p>Password (dibuat acak oleh server, ditampilkan sekali ini saja):</p>
                <p className="mt-0.5 font-mono text-sm font-bold break-all text-brand-800">{seededAdminPassword}</p>
                <p className="mt-1">Catat sekarang — setelah halaman ini ditutup, password tidak bisa dilihat lagi. Bila hilang, atur ulang dari menu Akun.</p>
              </div>
            ) : (
              <p className="mt-1">
                Password-nya <strong>dibuat acak oleh server</strong> saat data uji diisi dan ditampilkan sekali di sini — tidak tertulis di kode aplikasi. Bila hilang setelah ditampilkan, atur ulang dari menu Akun.
              </p>
            )}
            <p className="mt-1">
              Akun ini <strong>khusus pengujian</strong> — bukan akun orang asli dan bukan password Owner. Akun ini hanya ada selama event TEST yang terisi data uji masih ada; jangan dipakai untuk operasional asli.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Laporan Uji Tersimpan" subtitle="Laporan yang disimpan ke dalam aplikasi (menu ini). Laporan baru dapat disimpan setelah menjalankan pengujian." dense />
        <div className="mt-2 space-y-2">
          {reports.length === 0 && (
            <EmptyState icon={<FileText size={20} />} title="Belum ada laporan tersimpan" description="Laporan hasil pengujian pembangunan Mode Uji tersedia pada kartu di bawah. Laporan berikutnya tersimpan di sini." />
          )}
          {reports.map((r) => (
            <div key={r.id} className="rounded-xl border border-[var(--line)] bg-white p-3">
              <button
                type="button"
                className="flex w-full items-start gap-2 text-left"
                onClick={() => setOpenReport(openReport === r.id ? null : r.id)}
                aria-expanded={openReport === r.id}
                aria-label={`Buka laporan ${r.title}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-display text-sm font-bold text-slate-900">{r.title}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">{formatDate(r.createdAt)} · oleh {r.createdBy || 'Owner'}</span>
                </span>
                {r.verdict && <Badge tone="amber">{r.verdict}</Badge>}
                <ChevronDown size={16} className={`mt-0.5 shrink-0 text-slate-400 transition ${openReport === r.id ? 'rotate-180' : ''}`} />
              </button>
              {openReport === r.id && (
                <div className="animate-in mt-2 border-t border-slate-100 pt-2">
                  <div className="max-h-[55dvh] overflow-y-auto whitespace-pre-line pr-1 text-xs leading-relaxed text-slate-700 sm:text-sm">{r.body}</div>
                  <div className="mt-2 flex justify-end">
                    <Button size="sm" variant="danger" disabled={busy !== ''} onClick={() => setDeleteReportId(r.id)}>
                      <Trash2 size={14} /> Hapus laporan
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {BUILD_TEST_REPORT && (
        <Card>
          <SectionTitle title="Laporan Pengujian Pembangunan Mode Uji" subtitle="Hasil pengujian menyeluruh yang dijalankan saat Mode Uji dibangun — dijalankan pada basis data uji terisolasi dengan handler aksi server yang sama persis seperti aplikasi live, ditambah pemeriksaan penolakan pada salinan data live (sandbox) dan probe tampilan HP." dense />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone="amber">{BUILD_TEST_REPORT.verdict}</Badge>
            <span className="text-[11px] text-slate-500">Dicatat {BUILD_TEST_REPORT.recordedAt}</span>
          </div>
          <p className="mt-1.5 break-words font-display text-sm font-bold text-slate-900">{BUILD_TEST_REPORT.title}</p>
          <div className="mt-2 max-h-[60dvh] overflow-y-auto whitespace-pre-line rounded-xl bg-[var(--surface-alt)] p-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
            {BUILD_TEST_REPORT.body}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Hapus Event TEST ini?"
        message={deleteTarget ? `"${deleteTarget.title}" beserta SELURUH data dummy di dalamnya (pendaftaran, pemenang, kupon, hadiah uji, biaya, metode bayar, testimoni uji, dan akun Admin uji) akan dihapus permanen. Event asli tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan.` : ''}
        confirmLabel={busy.startsWith('del-') ? 'Menghapus…' : 'Ya, hapus Event TEST'}
        danger
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void removeTestEvent()}
      />
      <ConfirmDialog
        open={!!deleteReportId}
        title="Hapus laporan uji ini?"
        message="Laporan yang tersimpan akan dihapus permanen dari aplikasi."
        confirmLabel={busy.startsWith('delrep-') ? 'Menghapus…' : 'Ya, hapus laporan'}
        danger
        onClose={() => setDeleteReportId(null)}
        onConfirm={() => void removeReport()}
      />
    </div>
  )
}
