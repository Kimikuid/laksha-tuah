import { ArrowRight, CalendarDays, Info, ListChecks, Sparkles, Ticket } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/store'
import { Badge, Card, SectionTitle } from '../../components/ui'
import { CRITERIA, formatDate, OFFICIAL_IG, OFFICIAL_WA, REQUIREMENTS, rupiah } from '../../lib/utils'

export function Beranda() {
  const { state } = useStore()
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  if (!event) return null
  const totalRegs = state.registrations.filter((r) => r.eventId === event.id).length

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Card className="!p-0 overflow-hidden">
        <div className="border-b border-[var(--line)] px-6 py-8 md:px-9 md:py-10">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-brand-700">Event Ke-{event.eventNumber}</span>
            <Badge tone={event.status === 'OPEN' ? 'green' : 'slate'}>{event.status.replace(/_/g, ' ')}</Badge>
          </div>
          <h1 className="mt-3 max-w-3xl font-display text-3xl font-bold leading-[1.08] tracking-tight text-slate-900 md:text-5xl">{event.title}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 md:text-base">{event.description}</p>
          <div className="mt-6 flex flex-wrap items-center gap-5">
            <Link to="/public/daftar" className="btn-primary">Daftar Sekarang <ArrowRight size={16} /></Link>
            <Link to="/public/status" className="text-sm font-semibold text-slate-700 transition hover:text-brand-600">Cek Status →</Link>
          </div>
        </div>
        <div className="grid divide-y divide-[var(--line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-6 py-4 md:px-9">
            <p className="text-[11px] font-semibold text-slate-500">Tema</p>
            <p className="mt-1 font-display text-lg font-bold text-slate-900">{event.theme}</p>
          </div>
          <div className="px-6 py-4 md:px-9">
            <p className="text-[11px] font-semibold text-slate-500">Tutup pendaftaran</p>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900"><CalendarDays size={15} className="text-brand-500" />{formatDate(event.closeDate)}</p>
          </div>
          <div className="px-6 py-4 md:px-9">
            <p className="text-[11px] font-semibold text-slate-500">Pengumuman</p>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900"><Sparkles size={15} className="text-brand-500" />{formatDate(event.announcementDate)}</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <SectionTitle title="Syarat Lomba" subtitle="Pastikan foto memenuhi ketentuan berikut" />
          <ul className="space-y-3">
            {REQUIREMENTS.map((r, i) => (
              <li key={i} className="flex gap-3 text-sm text-slate-600">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">{i + 1}</span>
                {r}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <SectionTitle title="Kriteria Penilaian" subtitle="12 poin yang menjadi acuan juri" />
          <ol className="space-y-3">
            {CRITERIA.map((c, i) => (
              <li key={i} className="flex gap-3 text-sm text-slate-600">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">{i + 1}</span>
                {c}
              </li>
            ))}
          </ol>
          <div className="mt-6 rounded-xl bg-brand-50 p-4 text-sm text-brand-900">
            <p className="flex items-center gap-2 font-semibold"><Ticket size={16} /> Punya kupon dari event sebelumnya?</p>
            <p className="mt-1 text-xs leading-relaxed text-brand-800">Golden Ticket gratis paket 3 foto, Voucher Rp 10.000 untuk paket mana pun. Masukkan kodenya saat pendaftaran.</p>
          </div>
        </Card>
      </div>

      <Card>
        <SectionTitle title="Paket Pendaftaran" subtitle="1 pendaftar = 1 nomor peserta, berlaku untuk semua foto dalam paket" />
        <div className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)]">
          {event.packages.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3.5">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{p.packageName}</p>
                <p className="mt-0.5 text-xs text-slate-500">{p.photoQuota} foto{p.includesTrophy ? ` · piala ${p.trophyType?.replace(/_/g, ' ')}` : ''}</p>
              </div>
              <span className="font-display text-lg font-bold text-brand-600">{rupiah(p.price)}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Info size={14} /> {totalRegs} pendaftar tercatat pada event ini. Utamakan foto original tanpa AI, stiker, atau kolase.</p>
        <p className="mt-2 text-xs text-slate-500">Pendaftaran &amp; bantuan: WA {OFFICIAL_WA} · DM Instagram {OFFICIAL_IG}</p>
      </Card>

      <Card>
        <SectionTitle title="Ser Event" subtitle="Arsip dan siklus event Laksha Tuah" />
        <div className="space-y-2">
          {[...state.events].reverse().map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-4 py-3">
              <span className="text-sm font-semibold text-slate-700">Event Ke-{e.eventNumber} <span className="font-normal text-slate-400">· {e.theme}</span></span>
              <Badge tone={e.status === 'OPEN' ? 'green' : e.status === 'ANNOUNCED' ? 'blue' : 'slate'}>{e.status.replace(/_/g, ' ')}</Badge>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><ListChecks size={14} /> Ikuti alur: daftar → verifikasi → generate aset → pengumuman.</p>
      </Card>
    </div>
  )
}
