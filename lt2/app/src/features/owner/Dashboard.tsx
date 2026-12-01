import { Link } from 'react-router-dom'
import { ArrowRight, CalendarCog, Award, Ticket, ChartNoAxesCombined, Users, Gavel, Palette, Wallet, ShieldCheck, Package } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Card, SectionTitle, StatCard } from '../../components/ui'
import { formatDate, isApprovedStatus, rupiah } from '../../lib/utils'

export function Dashboard() {
  const { state } = useStore()
  const totalRegs = state.registrations.length
  const omzet = state.registrations.filter((r) => isApprovedStatus(r.status)).reduce((s, r) => s + r.finalAmount, 0)
  const activeCoupons = state.coupons.filter((c) => c.status === 'ACTIVE').length
  const openEvent = state.events.find((e) => e.status === 'OPEN')
  const pending = state.registrations.filter((r) => r.eventId === openEvent?.id && r.status === 'PENDING_VERIFY').length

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
          <StatCard label="Total Pendaftar" value={totalRegs} sub="Semua event" icon={<Users size={20} />} />
          <StatCard label="Omzet Disetujui" value={rupiah(omzet)} sub="Kumulatif" icon={<ChartNoAxesCombined size={20} />} />
          <StatCard label="Kupon Aktif" value={activeCoupons} sub="Siap dipakai" icon={<Ticket size={20} />} />
          <StatCard label="Pemenang" value={state.winners.length} sub="Dimuat dari histori" icon={<Award size={20} />} />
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
              { to: '/owner/template', label: 'Visual template designer', desc: 'Upload master PSD & petakan layer', icon: Palette },
              { to: '/admin/aset-semua', label: 'Generate semua aset', desc: 'ZIP per jenis template', icon: Package },
              { to: '/owner/penjurian', label: 'Panel penjurian', desc: 'Tetapkan pemenang & terbitkan', icon: Gavel },
              { to: '/owner/histori', label: 'Histori event', desc: 'Arsip & riwayat peserta', icon: ChartNoAxesCombined },
              { to: '/owner/keuangan', label: 'Pusat keuangan', desc: 'Omzet, laba, metode bayar', icon: Wallet },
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
