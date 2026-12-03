import { Link } from 'react-router-dom'
import { ArrowRight, Award, CalendarCog, ChartNoAxesCombined, CheckCircle2, CircleAlert, FileJson, FlaskConical, Gavel, Gift, LayoutDashboard, Megaphone, Package, Palette, ShieldCheck, Ticket, Users, Wallet } from 'lucide-react'
import { useStore } from '../../store/store'
import { AnimatedNumber, Badge, Card, SectionTitle } from '../../components/ui'
import { formatDate, isApprovedStatus, rupiah } from '../../lib/utils'

export function Dashboard() {
  const { state } = useStore()
  const totalRegs = state.registrations.length
  const omzet = state.registrations.filter((r) => isApprovedStatus(r.status)).reduce((s, r) => s + r.finalAmount, 0)
  const activeCoupons = state.coupons.filter((c) => c.status === 'ACTIVE').length
  const openEvent = state.events.find((e) => e.status === 'OPEN')
  const pending = state.registrations.filter((r) => r.eventId === openEvent?.id && r.status === 'PENDING_VERIFY').length

  // Checklist pra-peluncuran: metode bayar kosong, info pembayaran placeholder, staf tanpa kata sandi.
  const openEventMethods = openEvent ? (state.paymentMethods ?? []).filter((m) => m.eventId === openEvent.id && m.active) : []
  const paymentInfoPlaceholder = !openEvent?.paymentInfo || openEvent.paymentInfo.includes('1234567890')
  const staffNoPassword = (state.staffUsers ?? []).filter((u) => !u.passwordHash)
  const checklist = [
    { label: 'Metode pembayaran terisi', done: openEventMethods.length > 0, hint: openEventMethods.length > 0 ? `${openEventMethods.length} metode aktif` : 'Belum ada metode bayar aktif — isi di Metode Pembayaran', to: '/owner/pembayaran' },
    { label: 'Info pembayaran bukan placeholder', done: !paymentInfoPlaceholder, hint: paymentInfoPlaceholder ? 'Masih memakai "Transfer BCA 1234567890" atau kosong — perbarui di Manajemen Event' : 'Info pembayaran sudah diisi', to: '/owner/event' },
    { label: 'Semua staf punya kata sandi', done: staffNoPassword.length === 0, hint: staffNoPassword.length > 0 ? `Belum ada sandi: ${staffNoPassword.map((u) => u.name).join(', ')}` : 'Semua akun staf sudah punya kata sandi', to: '/owner/akun' },
    { label: 'Event berstatus OPEN', done: !!openEvent, hint: openEvent ? `${openEvent.title} sedang berjalan` : 'Tidak ada event OPEN saat ini', to: '/owner/event' },
  ]
  const checklistDone = checklist.filter((c) => c.done).length

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Owner Control Center" subtitle="Ringkasan seluruh siklus lomba Laksha Tuah" action={<Badge tone="amber">{state.events.length} seri event</Badge>} />
        {(pending > 0 || openEvent?.status === 'CLOSED_JUDGING') && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-brand-900">
              <Gavel size={17} />
              {openEvent?.status === 'CLOSED_JUDGING' ? 'Event siap dinilai — tentukan pemenang' : `${pending} pendaftar baru pada event berjalan`}
            </span>
            <Link to={openEvent?.status === 'CLOSED_JUDGING' ? '/owner/penjurian' : '/owner/event'} className="inline-flex items-center gap-1 text-xs font-bold text-brand-700">
              Kelola sekarang <ArrowRight size={14} />
            </Link>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Pendaftar', value: totalRegs, sub: 'Semua event', icon: <Users size={20} />, format: undefined },
            { label: 'Omzet Disetujui', value: omzet, sub: 'Kumulatif', icon: <ChartNoAxesCombined size={20} />, format: rupiah },
            { label: 'Kupon Aktif', value: activeCoupons, sub: 'Siap dipakai', icon: <Ticket size={20} />, format: undefined },
            { label: 'Pemenang', value: state.winners.length, sub: 'Dimuat dari histori', icon: <Award size={20} />, format: undefined },
          ].map((s) => (
            <Card key={s.label} className="flex items-center gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">{s.icon}</div>
              <div>
                <p className="text-xs font-medium text-slate-500">{s.label}</p>
                <p className="font-display text-2xl font-bold text-slate-900"><AnimatedNumber value={s.value} format={s.format} /></p>
                <p className="text-xs text-slate-400">{s.sub}</p>
              </div>
            </Card>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle title="Checklist Pra-Peluncuran" subtitle={`${checklistDone}/${checklist.length} selesai — selesaikan sebelum membuka pendaftaran untuk pendaftar asli`} />
        <div className="space-y-2">
          {checklist.map((c) => (
            <Link key={c.label} to={c.to} className="flex items-start gap-3 rounded-xl border border-slate-200 px-4 py-3 transition hover:border-brand-300">
              {c.done
                ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-500" />
                : <CircleAlert size={18} className="mt-0.5 shrink-0 text-amber-500" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">{c.label}</p>
                <p className="text-xs text-slate-500">{c.hint}</p>
              </div>
              <ArrowRight size={16} className="ml-auto shrink-0 text-brand-500" />
            </Link>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <SectionTitle title="Event Berjalan" subtitle={openEvent ? `${openEvent.title} · ${openEvent.theme}` : 'Tidak ada event OPEN'} />
          {openEvent && (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Tutup</span><span className="font-semibold">{formatDate(openEvent.closeDate)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Pengumuman</span><span className="font-semibold">{formatDate(openEvent.announcementDate)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Status</span><Badge tone="green">{openEvent.status}</Badge></div>
              <Link to="/owner/event" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-600">Kelola event <ArrowRight size={13} /></Link>
            </div>
          )}
        </Card>
        <Card>
          <SectionTitle title="Aksi Cepat" />
          <div className="divide-y divide-[var(--line)]">
            {[
              { to: '/owner/event', label: 'Manajemen seri event', desc: 'Buat, duplikat, ubah status', icon: CalendarCog },
              { to: '/owner/hadiah', label: 'Daftar hadiah', desc: 'Hadiah, piala, medali & emas', icon: Gift },
              { to: '/owner/paket', label: 'Paket pendaftaran', desc: 'Katalog paket & ikon', icon: Package },
              { to: '/owner/pembayaran', label: 'Metode pembayaran', desc: 'QRIS, bank & e-wallet', icon: Wallet },
              { to: '/owner/kupon', label: 'Kupon & voucher', desc: 'Golden Ticket & potongan', icon: Ticket },
              { to: '/owner/pengumuman', label: 'Pengumuman', desc: 'Info, penutupan & pemenang', icon: Megaphone },
              { to: '/owner/konten', label: 'Konten Beranda', desc: 'Carousel, FAQ & testimoni', icon: LayoutDashboard },
              { to: '/owner/template', label: 'Visual template designer', desc: 'Upload master PSD & petakan layer', icon: Palette },
              { to: '/admin/aset-semua', label: 'Generate semua aset', desc: 'ZIP per jenis template', icon: Package },
              { to: '/owner/penjurian', label: 'Panel penjurian', desc: 'Tetapkan pemenang & terbitkan', icon: Gavel },
              { to: '/owner/histori', label: 'Histori event', desc: 'Arsip & riwayat peserta', icon: ChartNoAxesCombined },
              { to: '/owner/keuangan', label: 'Pusat keuangan', desc: 'Omzet, laba, metode bayar', icon: Wallet },
              { to: '/owner/ekspor', label: 'Ekspor & cadangan', desc: 'CSV, backup JSON & reset', icon: FileJson },
              { to: '/owner/laporan-uji', label: 'Laporan uji', desc: 'Test Mode & event uji', icon: FlaskConical },
              { to: '/owner/akun', label: 'Akun & audit', desc: 'Akses, cadangan, aktivitas', icon: ShieldCheck },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="flex items-center justify-between gap-3 px-1 py-3 transition hover:text-brand-600">
                <div className="flex items-center gap-3"><a.icon size={18} className="text-brand-500" /><div><p className="text-sm font-semibold text-slate-700">{a.label}</p><p className="text-xs text-slate-400">{a.desc}</p></div></div>
                <ArrowRight size={16} className="text-brand-500" />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
