import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Clock3, Camera, Award, Users, Megaphone, Package, RefreshCw, Truck } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, SectionTitle, StatCard } from '../../components/ui'
import { RefreshingPill, StatCardSkeleton } from '../../components/StatSkeleton'
import { eventStatusLabel, formatDate, isApprovedStatus, rupiah } from '../../lib/utils'
import { eventApprovedCount, isEventDataComplete } from '../owner/Dashboard'

export function Dashboard() {
  const { state, gasEnabled, gasStatus, gasRefreshing, gasRefresh } = useStore()
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const regs = state.registrations.filter((r) => r.eventId === event?.id)
  const pending = regs.filter((r) => r.status === 'PENDING_VERIFY').length
  // "Peserta Disetujui" memakai definisi yang SAMA dengan "Sudah
  // terverifikasi" di Beranda (ringkasan server approvedCount) — lihat
  // eventApprovedCount. Hitungan lokal hanya fallback mode lokal.
  const approved = eventApprovedCount(state, event?.id)
  const rejected = regs.filter((r) => r.status === 'REJECTED').length
  const published = regs.filter((r) => r.status === 'PUBLISHED').length
  const judged = regs.filter((r) => r.status === 'JUDGED').length
  const fulfilled = regs.filter((r) => r.status === 'FULFILLED').length
  const winners = event?.winnerCount ?? state.winners.filter((w) => w.eventId === event?.id).length
  const omzet = regs.filter((r) => isApprovedStatus(r.status)).reduce((sum, r) => sum + r.finalAmount, 0)
  // Foto + rincian tahap dihitung dari potongan lokal event aktif (satu
  // sumber: regs event ini) — hanya final bila potongan event ini
  // lengkap (lihat isEventDataComplete); bila belum, angka parsial
  // ditahan di balik skeleton, bukan ditampilkan sebagai final.
  // Anti-berkedip: hidrasi belum selesai = skeleton semua (bukan 0);
  // selama Memperbarui, angka ringkasan server (Disetujui/Pemenang)
  // tampil dari cache + pil Memperbarui, angka turunan lokal skeleton.
  const dataComplete = isEventDataComplete(state, gasEnabled, event?.id)
  const hydrationPending = gasEnabled && gasStatus !== 'ready'
  const sliceReady = !hydrationPending && dataComplete && !gasRefreshing
  const skeletonSub = gasRefreshing ? 'Memperbarui…' : 'Memuat…'
  const approvedPhotos = regs.filter((r) => isApprovedStatus(r.status)).reduce((s, r) => s + r.photos.length, 0)

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle dense title="Dashboard Operasional" subtitle={`Ruang kerja admin · Event Ke-${event?.eventNumber ?? '-'}`} action={<span className="flex flex-wrap items-center gap-2">{gasRefreshing && <RefreshingPill />}<Badge tone={event?.status === 'OPEN' ? 'green' : 'slate'}>{event ? eventStatusLabel(event.status) : 'Belum ada event'}</Badge></span>} />
        {!hydrationPending && pending > 0 && (
          <Link to="/admin/verifikasi" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 transition hover:bg-brand-100 sm:mb-5 sm:px-4 sm:py-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-brand-900"><Clock3 size={17} /> {sliceReady ? `${pending} pendaftar menunggu verifikasi` : 'Pendaftar menunggu verifikasi — data diperbarui…'}</span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-700">Periksa sekarang <ArrowRight size={14} /></span>
          </Link>
        )}
        {/* Tanpa `animate`: AnimatedNumber menghitung naik dari 0 tiap
            kartu mount (termasuk sesudah skeleton) = angka salah berkedip. */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {/* "Menunggu Verifikasi" dihitung dari potongan lokal — bila
              potongan belum lengkap/masih diperbarui, angkanya adalah
              batas bawah, bukan final (lihat isEventDataComplete). */}
          {sliceReady ? (
            <StatCard label="Menunggu Verifikasi" value={pending} sub="Perlu tindak lanjut" icon={<Clock3 size={20} />} />
          ) : (
            <StatCardSkeleton label="Menunggu Verifikasi" sub={skeletonSub} />
          )}
          {hydrationPending ? (
            <StatCardSkeleton label="Peserta Disetujui" />
          ) : (
            <StatCard label="Peserta Disetujui" value={approved} sub={sliceReady ? `${rejected} ditolak` : 'dari ringkasan server'} icon={<CheckCircle2 size={20} />} />
          )}
          {/* mA-1: "Foto Terdaftar" hanya menghitung foto peserta yang
              sudah disetujui (REGISTERED ke atas) — bukan semua pendaftar
              termasuk yang masih menunggu/ditolak. */}
          {sliceReady ? (
            <StatCard label="Foto Terdaftar" value={approvedPhotos} sub="Siap di-render" icon={<Camera size={20} />} />
          ) : (
            <StatCardSkeleton label="Foto Terdaftar" sub={skeletonSub} />
          )}
          {hydrationPending ? (
            <StatCardSkeleton label="Pemenang" />
          ) : (
            <StatCard label="Pemenang" value={winners} sub="Event berjalan" icon={<Award size={20} />} />
          )}
        </div>
        {(!dataComplete || hydrationPending) && !gasRefreshing && (
          <p role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-relaxed text-amber-900 sm:text-[13px]">
            <span className="flex-1">Data pendaftaran belum lengkap — foto terdaftar dan rincian tahap ditahan sampai data server lengkap, supaya angka parsial tidak tampil sebagai angka final.</span>
            <Button size="sm" variant="ghost" onClick={() => void gasRefresh()} disabled={gasRefreshing}>
              <RefreshCw size={13} className={gasRefreshing ? 'animate-spin' : undefined} /> {gasRefreshing ? 'Memuat…' : 'Muat ulang'}
            </Button>
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs sm:mt-4 sm:gap-2">
          <span className="mr-1 self-center text-[11px] font-semibold text-slate-400">Tahap SOP — ketuk untuk membuka antreannya:</span>
          {[
            { label: 'Menunggu', value: pending, tab: 'PENDING_VERIFY' },
            { label: 'Terdaftar', value: regs.filter((r) => r.status === 'REGISTERED').length, tab: 'REGISTERED' },
            { label: 'Sudah Diposting', value: published, tab: 'PUBLISHED' },
            { label: 'Dinilai', value: judged, tab: 'JUDGED' },
            { label: 'Selesai', value: fulfilled, tab: 'FULFILLED' },
          ].map((s) => (
            // mA-5: chip SOP membuka tab yang sesuai di Verifikasi (?tab=).
            <Link key={s.label} to={`/admin/verifikasi?tab=${s.tab}`} className="chip app-press bg-slate-100 text-slate-600 transition hover:bg-brand-100 hover:text-brand-800">
              {s.label} <strong className="text-slate-800">{sliceReady ? s.value : '…'}</strong>
            </Link>
          ))}
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <SectionTitle dense title="Aksi Cepat" />
          {/* HP: grid ubin ikon ringkas agar dashboard muat selayar; desktop: daftar baris. */}
          <div className="grid grid-cols-3 gap-2 md:hidden">
            {[
              { to: '/admin/verifikasi', label: 'Verifikasi', icon: CheckCircle2 },
              { to: '/admin/manual', label: 'Manual', icon: Users },
              { to: '/admin/publikasi', label: 'Publikasi', icon: Megaphone },
              { to: '/admin/aset-semua', label: 'Aset & Generate', icon: Package },
              { to: '/admin/pengiriman', label: 'Pengiriman', icon: Truck },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="app-press flex flex-col items-center gap-1 rounded-xl border border-[var(--line)] bg-white px-1 py-2 text-center">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><a.icon size={15} /></span>
                <span className="text-[10px] font-bold leading-tight text-slate-700">{a.label}</span>
              </Link>
            ))}
          </div>
          <div className="hidden divide-y divide-[var(--line)] md:block">
            {[
              { to: '/admin/verifikasi', label: 'Verifikasi antrean pendaftar', desc: sliceReady ? `${pending} pendaftar menunggu` : 'Antrean pendaftar masuk' },
              { to: '/admin/manual', label: 'Input manual via WA/DM', desc: 'Daftarkan peserta langsung' },
              { to: '/admin/publikasi', label: 'Publikasi SOP', desc: '7 poster + katalog caption 10 jenis' },
              { to: '/admin/aset-semua', label: 'Aset & Generate', desc: 'Tab Peserta, Pemenang, dan Semua Jenis aset' },
              { to: '/admin/pengiriman', label: 'Pengiriman Hadiah', desc: 'Alamat, resi, dan status kirim pemenang' },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="flex items-center justify-between gap-3 px-1 py-2.5 transition hover:text-brand-600">
                <div><p className="text-sm font-semibold text-slate-700">{a.label}</p><p className="text-xs text-slate-400">{a.desc}</p></div>
                <ArrowRight size={16} className="text-brand-500" />
              </Link>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle dense title="Ringkasan Event" subtitle={event?.theme} />
          <div className="space-y-2 text-[13px] sm:space-y-3 sm:text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Tutup pendaftaran</span><span className="font-semibold">{formatDate(event?.closeDate ?? '')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Pengumuman</span><span className="font-semibold">{formatDate(event?.announcementDate ?? '')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Omzet disetujui</span><span className="font-semibold text-brand-600">{sliceReady ? rupiah(omzet) : skeletonSub}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Promo Anti Zonk</span><Badge tone={event?.isAntiZonkActive ? 'green' : 'slate'}>{event?.isAntiZonkActive ? 'Aktif' : 'Nonaktif'}</Badge></div>
            <div className="flex justify-between"><span className="text-slate-500">{/^giveaway\b/i.test(event?.giveawayTitle || '') ? 'Undian' : 'Giveaway'}</span><span className="font-semibold">{event?.giveawayTitle || '-'}</span></div>
          </div>
        </Card>
      </div>
    </div>
  )
}
