import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Clock3, Camera, Award } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Card, SectionTitle, StatCard } from '../../components/ui'
import { formatDate, isApprovedStatus, rupiah } from '../../lib/utils'

export function Dashboard() {
  const { state } = useStore()
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const regs = state.registrations.filter((r) => r.eventId === event?.id)
  const pending = regs.filter((r) => r.status === 'PENDING_VERIFY').length
  const approved = regs.filter((r) => isApprovedStatus(r.status)).length
  const rejected = regs.filter((r) => r.status === 'REJECTED').length
  const published = regs.filter((r) => r.status === 'PUBLISHED').length
  const judged = regs.filter((r) => r.status === 'JUDGED').length
  const fulfilled = regs.filter((r) => r.status === 'FULFILLED').length
  const winners = state.winners.filter((w) => w.eventId === event?.id).length
  const omzet = regs.filter((r) => isApprovedStatus(r.status)).reduce((sum, r) => sum + r.finalAmount, 0)

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Dashboard Operasional" subtitle={`Ruang kerja admin · Event Ke-${event?.eventNumber ?? '-'}`} action={<Badge tone={event?.status === 'OPEN' ? 'green' : 'slate'}>{event?.status.replace(/_/g, ' ') ?? '-'}</Badge>} />
        {pending > 0 && (
          <Link to="/admin/verifikasi" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 transition hover:bg-brand-100">
            <span className="flex items-center gap-2 text-sm font-semibold text-brand-900"><Clock3 size={17} /> {pending} pendaftar menunggu verifikasi</span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-700">Periksa sekarang <ArrowRight size={14} /></span>
          </Link>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Menunggu Verifikasi" value={pending} sub="Perlu tindak lanjut" icon={<Clock3 size={20} />} />
          <StatCard label="Peserta Disetujui" value={approved} sub={`${rejected} ditolak`} icon={<CheckCircle2 size={20} />} />
          <StatCard label="Foto Terdaftar" value={regs.reduce((s, r) => s + r.photos.length, 0)} sub="Siap di-render" icon={<Camera size={20} />} />
          <StatCard label="Pemenang" value={winners} sub="Event berjalan" icon={<Award size={20} />} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="chip bg-slate-100 text-slate-600">Tahap SOP: Menunggu {pending}</span>
          <span className="chip bg-slate-100 text-slate-600">Terdaftar {regs.filter((r) => r.status === 'REGISTERED').length}</span>
          <span className="chip bg-slate-100 text-slate-600">Sudah Diposting {published}</span>
          <span className="chip bg-slate-100 text-slate-600">Dinilai {judged}</span>
          <span className="chip bg-slate-100 text-slate-600">Selesai {fulfilled}</span>
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <SectionTitle title="Aksi Cepat" />
          <div className="divide-y divide-[var(--line)]">
            {[
              { to: '/admin/verifikasi', label: 'Verifikasi antrean pendaftar', desc: `${pending} pendaftar menunggu` },
              { to: '/admin/manual', label: 'Input manual via WA/DM', desc: 'Daftarkan peserta langsung' },
              { to: '/admin/publikasi', label: 'Publikasi SOP', desc: '7 poster + katalog caption 10 jenis' },
              { to: '/admin/aset-semua', label: 'Generate semua aset', desc: 'ZIP per jenis template dari master PSD' },
              { to: '/admin/pengiriman', label: 'Pengiriman hadiah', desc: 'Alamat, resi & status pemenang' },
              { to: '/admin/aset', label: 'Aset peserta', desc: 'Frame + caption Instagram' },
              { to: '/admin/pemenang', label: 'Aset & grid pemenang', desc: 'Poster, grid 20, stiker' },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="flex items-center justify-between gap-3 px-1 py-3 transition hover:text-brand-600">
                <div><p className="text-sm font-semibold text-slate-700">{a.label}</p><p className="text-xs text-slate-400">{a.desc}</p></div>
                <ArrowRight size={16} className="text-brand-500" />
              </Link>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle title="Ringkasan Event" subtitle={event?.theme} />
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Tutup pendaftaran</span><span className="font-semibold">{formatDate(event?.closeDate ?? '')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Pengumuman</span><span className="font-semibold">{formatDate(event?.announcementDate ?? '')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Omzet disetujui</span><span className="font-semibold text-brand-600">{rupiah(omzet)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Promo Anti Zonk</span><Badge tone={event?.isAntiZonkActive ? 'green' : 'slate'}>{event?.isAntiZonkActive ? 'Aktif' : 'Nonaktif'}</Badge></div>
            <div className="flex justify-between"><span className="text-slate-500">Giveaway</span><span className="font-semibold">{event?.giveawayTitle || '-'}</span></div>
          </div>
        </Card>
      </div>
    </div>
  )
}
