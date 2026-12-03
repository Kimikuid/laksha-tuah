import { useState } from 'react'
import { ChartNoAxesCombined, Coins, Ticket, Users } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Card, SectionTitle, StatCard, Tabs } from '../../components/ui'
import { buildFinance } from '../../lib/finance'
import { formatDate, isApprovedStatus, rupiah } from '../../lib/utils'
import type { ContestEvent } from '../../types'

export function Histori() {
  const { state } = useStore()
  const [tab, setTab] = useState('summary')
  const [eventId, setEventId] = useState<number>(state.events[state.events.length - 1]?.id ?? 0)
  const event = state.events.find((e) => e.id === eventId)

  const stats = (e: ContestEvent) => {
    const f = buildFinance(state, e.id)
    const regular = f.approved.filter((r) => !state.events.flatMap((x) => x.packages).find((p) => p.id === r.packageId)?.includesTrophy)
    const antiZonk = f.approved.filter((r) => state.events.flatMap((x) => x.packages).find((p) => p.id === r.packageId)?.includesTrophy)
    return {
      regs: f.registrations,
      baby: f.approved.filter((r) => r.category === 'BABY').length,
      kids: f.approved.filter((r) => r.category === 'KIDS').length,
      omzet: f.net,
      regularOmzet: regular.reduce((s, r) => s + r.finalAmount, 0),
      zonkOmzet: antiZonk.reduce((s, r) => s + r.finalAmount, 0),
      prizes: f.prizes,
      coupons: f.coupons,
      redeemed: f.redeemed,
      totalCosts: f.totalCosts,
      profit: f.profit,
    }
  }

  const byChild = Object.values(state.registrations.reduce<Record<string, number>>((acc, r) => {
    acc[r.childFullName] = (acc[r.childFullName] ?? 0) + 1; return acc
  }, {}))

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Histori Lintas Event & Rekap Keuangan" subtitle="Arsip lengkap setiap seri event Laksha Tuah" />
        <Tabs tabs={[{ id: 'summary', label: 'Ringkasan Event' }, { id: 'participants', label: 'Riwayat Peserta' }]} active={tab} onChange={setTab} />
        {tab === 'summary' ? (
          <>
            <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {state.events.map((e) => {
                const s = stats(e)
                return (
                  <button key={e.id} onClick={() => setEventId(e.id)} className={`rounded-2xl border p-4 text-left transition ${eventId === e.id ? 'border-brand-400 bg-brand-50/60 ring-2 ring-brand-100' : 'border-slate-200 hover:border-brand-300'}`}>
                    <div className="flex items-center justify-between"><p className="font-display text-base font-bold text-slate-800">Event Ke-{e.eventNumber}</p><Badge tone={e.status === 'ARCHIVED' ? 'slate' : e.status === 'ANNOUNCED' ? 'blue' : 'green'}>{e.status}</Badge></div>
                    <p className="mt-2 text-xs text-slate-500">{s.regs.length} pendaftar · {rupiah(s.omzet)}</p>
                  </button>
                )
              })}
            </div>
            {event && (() => {
              const s = stats(event)
              return (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard label="Pendaftar Disetujui" value={s.baby + s.kids} sub={`Baby ${s.baby} · Kids ${s.kids}`} icon={<Users size={20} />} />
                    <StatCard label="Omzet" value={rupiah(s.omzet)} sub={`Reguler ${rupiah(s.regularOmzet)}`} icon={<ChartNoAxesCombined size={20} />} />
                    <StatCard label="Anti Zonk" value={rupiah(s.zonkOmzet)} sub="Promo piala" icon={<Coins size={20} />} />
                    <StatCard label="Total Hadiah Tunai" value={rupiah(s.prizes)} sub="Dari pemenang" icon={<Coins size={20} />} />
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 p-4">
                      <p className="label">Kupon Retensi</p>
                      <p className="text-sm text-slate-600">Diterbitkan: <strong>{s.coupons.length}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Terpakai: <strong className="text-emerald-600">{s.redeemed}</strong></p>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${s.coupons.length ? Math.round(s.redeemed / s.coupons.length * 100) : 0}%` }} /></div>
                      <p className="mt-2 flex items-center gap-1 text-xs text-slate-400"><Ticket size={13} /> Redemption rate {s.coupons.length ? Math.round(s.redeemed / s.coupons.length * 100) : 0}%</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-4">
                      <p className="label">Informasi Event</p>
                      <p className="text-sm text-slate-600">Tema: <strong>{event.theme}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Tutup: <strong>{formatDate(event.closeDate)}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Pengumuman: <strong>{formatDate(event.announcementDate)}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Giveaway: <strong>{event.giveawayTitle || '-'}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Total biaya (P&L): <strong>{rupiah(s.totalCosts)}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Laba / rugi (P&L): <strong className={s.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{rupiah(s.profit)}</strong></p>
                    </div>
                  </div>
                </div>
              )
            })()}
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3">Nama Anak</th><th>Partisipasi</th><th>Event</th><th>Kategori</th><th>Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {Object.keys(state.registrations.reduce<Record<string, boolean>>((a, r) => { a[r.childFullName] = true; return a }, {})).map((name) => {
                  const regs = state.registrations.filter((r) => r.childFullName === name)
                  return (
                    <tr key={name}>
                      <td className="py-3 font-semibold text-slate-800">{name}</td>
                      <td>{regs.length}x</td>
                      <td className="text-xs text-slate-500">{regs.map((r) => `E${state.events.find((e) => e.id === r.eventId)?.eventNumber ?? r.eventId}`).join(', ')}</td>
                      <td><Badge tone={regs[0]?.category === 'BABY' ? 'purple' : 'blue'}>{regs[0]?.category}</Badge></td>
                      <td><Badge tone={regs.some((r) => isApprovedStatus(r.status)) ? 'green' : 'amber'}>{regs.some((r) => isApprovedStatus(r.status)) ? 'Pernah lolos' : 'Baru'}</Badge></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-400">{byChild.length} anak terdaftar sepanjang semua event.</p>
          </div>
        )}
      </Card>
    </div>
  )
}
