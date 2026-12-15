import { useState } from 'react'
import { ChartNoAxesCombined, Coins, Ticket, Users } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Card, SectionTitle, StatCard, Tabs } from '../../components/ui'
import { buildFinance } from '../../lib/finance'
import { categoryLabel, enabledCategoriesOf, eventStatusLabel, formatDate, isApprovedStatus, rupiah } from '../../lib/utils'
import type { ContestEvent } from '../../types'

export function Histori() {
  const { state, setActiveEvent } = useStore()
  const [tab, setTab] = useState('summary')
  // Pilihan event satu sumber global (activeEventId).
  const eventId = state.activeEventId ?? state.events[state.events.length - 1]?.id ?? 0
  const setEventId = setActiveEvent
  const event = state.events.find((e) => e.id === eventId)

  const stats = (e: ContestEvent) => {
    const f = buildFinance(state, e.id)
    const regular = f.approved.filter((r) => !state.events.flatMap((x) => x.packages).find((p) => p.id === r.packageId)?.includesTrophy)
    const antiZonk = f.approved.filter((r) => state.events.flatMap((x) => x.packages).find((p) => p.id === r.packageId)?.includesTrophy)
    return {
      regs: f.registrations,
      baby: f.approved.filter((r) => r.category === 'BABY').length,
      kids: f.approved.filter((r) => r.category === 'KIDS').length,
      open: f.approved.filter((r) => r.category === 'OPEN').length,
      // Kategori aktif event ini (termasuk Open bila dinyalakan) —
      // ringkasan tidak boleh hanya menyebut Baby/Kids.
      categoryCounts: enabledCategoriesOf(e).map((cat) => ({
        cat, count: f.approved.filter((r) => r.category === cat).length,
      })),
      // OC-6: angka memakai definisi tunggal cara KOTOR (sama dengan
      // server + halaman Keuangan): omzet = grossIncome, bukan net.
      omzet: f.grossIncome,
      regularOmzet: regular.reduce((s, r) => s + r.finalAmount, 0),
      zonkOmzet: antiZonk.reduce((s, r) => s + r.finalAmount, 0),
      // Hadiah tunai prakiraan = komitmen penuh semua slot (sama
      // dengan Keuangan), bukan Rp0 sebelum pemenang ditetapkan.
      prizes: f.business.cashPrizeCommitment,
      prizesActual: f.cashPrizes,
      swapScenarioNote: f.business.swapScenarioNote,
      couponCost: f.couponCost,
      promoDiscount: f.promoDiscount,
      totalPrizeValue: f.business.cashPrizeCommitment + f.couponCost,
      profitForecast: f.profitForecast,
      profitActual: f.profitActual,
      coupons: f.coupons,
      redeemed: f.redeemed,
    }
  }

  const byChild = Object.values(state.registrations.reduce<Record<string, number>>((acc, r) => {
    acc[r.childFullName] = (acc[r.childFullName] ?? 0) + 1; return acc
  }, {}))

  return (
    <div className="space-y-3">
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
                    <div className="flex items-center justify-between"><p className="font-display text-base font-bold text-slate-800">Event Ke-{e.eventNumber}</p><Badge tone={e.status === 'ARCHIVED' ? 'slate' : e.status === 'ANNOUNCED' ? 'blue' : 'green'}>{eventStatusLabel(e.status)}</Badge></div>
                    <p className="mt-2 text-xs text-slate-500">{s.regs.length} pendaftar · {rupiah(s.omzet)}</p>
                  </button>
                )
              })}
            </div>
            {event && (() => {
              const s = stats(event)
              return (
                <div className="space-y-3">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard animate label="Pendaftar Disetujui" value={s.baby + s.kids + s.open} sub={s.categoryCounts.map((c) => `${categoryLabel(c.cat)} ${c.count}`).join(' · ') || 'Belum ada kategori aktif'} icon={<Users size={20} />} />
                    <StatCard label="Omzet Kotor" value={rupiah(s.omzet)} sub={`Reguler ${rupiah(s.regularOmzet)}`} icon={<ChartNoAxesCombined size={20} />} />
                    <StatCard label="Anti Zonk" value={rupiah(s.zonkOmzet)} sub="Promo piala" icon={<Coins size={20} />} />
                    <StatCard label="Total Hadiah Tunai (Prakiraan)" value={rupiah(s.prizes)} sub={`Komitmen semua slot · sudah jadi pemenang ${rupiah(s.prizesActual)}`} icon={<Coins size={20} />} />
                  </div>
                  {/* OC-6: baris P&L (definisi tunggal cara kotor) per event. */}
                  <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4">
                    <p className="label">Laba / Rugi Event</p>
                    <div className="mt-1 grid gap-x-4 gap-y-1 text-sm text-slate-700 sm:grid-cols-2">
                      <p>Omzet kotor: <strong>{rupiah(s.omzet)}</strong></p>
                      <p>Biaya kupon (ditebus): <strong className="text-rose-600">−{rupiah(s.couponCost)}</strong></p>
                      <p>Potongan promo: <strong className="text-rose-600">−{rupiah(s.promoDiscount)}</strong></p>
                      <p>Hadiah tunai prakiraan (semua slot): <strong className="text-amber-600">−{rupiah(s.prizes)}</strong></p>
                      <p>Total nilai hadiah prakiraan (tunai + kupon): <strong>{rupiah(s.totalPrizeValue)}</strong></p>
                      <p>Laba prakiraan: <strong className={s.profitForecast >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{s.profitForecast < 0 ? `−${rupiah(-s.profitForecast)}` : rupiah(s.profitForecast)}</strong></p>
                      <p>Laba aktual: <strong className={s.profitActual >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{s.profitActual < 0 ? `−${rupiah(-s.profitActual)}` : rupiah(s.profitActual)}</strong></p>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Laba prakiraan = omzet kotor − biaya kupon − potongan promo − komitmen hadiah tunai semua slot − biaya modal prakiraan. Laba aktual memakai hadiah tunai pemenang yang sudah ditetapkan dan biaya yang sudah dibeli/dibayar. Angka yang sama dengan halaman Keuangan.{s.swapScenarioNote ? ` ${s.swapScenarioNote}` : ''}</p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 p-4">
                      <p className="label">Kupon Retensi</p>
                      <p className="text-sm text-slate-600">Diterbitkan: <strong>{s.coupons.length}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Terpakai: <strong className="text-emerald-600">{s.redeemed}</strong></p>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${s.coupons.length ? Math.round(s.redeemed / s.coupons.length * 100) : 0}%` }} /></div>
                      <p className="mt-2 flex items-center gap-1 text-xs text-slate-400"><Ticket size={13} /> Tingkat penukaran kupon {s.coupons.length ? Math.round(s.redeemed / s.coupons.length * 100) : 0}%</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-4">
                      <p className="label">Informasi Event</p>
                      <p className="text-sm text-slate-600">Tema: <strong>{event.theme}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Tutup: <strong>{formatDate(event.closeDate)}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">Pengumuman: <strong>{formatDate(event.announcementDate)}</strong></p>
                      <p className="mt-1 text-sm text-slate-600">{/^giveaway\b/i.test(event.giveawayTitle || '') ? <strong>{event.giveawayTitle}</strong> : <>Giveaway: <strong>{event.giveawayTitle || '-'}</strong></>}</p>
                    </div>
                  </div>
                </div>
              )
            })()}
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500"><tr><th className="py-3">Nama Anak</th><th>Partisipasi</th><th>Event</th><th>Kategori</th><th>Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {Object.keys(state.registrations.reduce<Record<string, boolean>>((a, r) => { a[r.childFullName] = true; return a }, {})).map((name) => {
                  const regs = state.registrations.filter((r) => r.childFullName === name)
                  return (
                    <tr key={name}>
                      <td className="py-3 font-semibold text-slate-800">{name}</td>
                      <td>{regs.length}x</td>
                      <td className="text-xs text-slate-500">{regs.map((r) => `E${state.events.find((e) => e.id === r.eventId)?.eventNumber ?? r.eventId}`).join(', ')}</td>
                      <td><Badge tone={regs[0]?.category === 'BABY' ? 'purple' : regs[0]?.category === 'OPEN' ? 'amber' : 'blue'}>{regs[0] ? categoryLabel(regs[0].category) : '-'}</Badge></td>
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
