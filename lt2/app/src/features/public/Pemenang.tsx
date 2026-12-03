import { useState } from 'react'
import { Award, Download, Trophy } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, SectionTitle, Select } from '../../components/ui'
import { getEvent, resolveWinnerPhoto, rupiah } from '../../lib/utils'
import { downloadCertificate } from '../../lib/certificate'

/** Bingkai resmi Laksha: persegi panjang membulat, rim marun + pita emas. */
export function WinnerFrame({ photoUrl, name, children }: { photoUrl?: string; name: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border-[3px] border-[#7C1D3E] bg-[#7C1D3E] p-1.5">
      <div className="rounded-xl border-2 border-[#BD8A24] bg-[#EAD9A8] p-1.5">
        <div className="overflow-hidden rounded-lg bg-white">
          {photoUrl ? (
            <img src={photoUrl} alt={name} className="aspect-[4/5] w-full object-cover" />
          ) : (
            <div className="flex aspect-[4/5] w-full items-center justify-center bg-slate-100 text-slate-400">
              <Trophy size={32} />
            </div>
          )}
        </div>
        {children}
      </div>
    </div>
  )
}

export function Pemenang() {
  const { state } = useStore()
  const announced = state.events.filter((e) => e.status === 'ANNOUNCED' || e.status === 'ARCHIVED')
  const [eventId, setEventId] = useState<number>(announced.find((e) => e.status === 'ANNOUNCED')?.id ?? announced[0]?.id ?? 0)
  const event = getEvent(state.events, eventId)
  const winners = state.winners.filter((w) => w.eventId === eventId)

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Card>
        <SectionTitle title="Pengumuman Pemenang" subtitle="E-Sertifikat siap cetak 300 DPI — unduh sendiri, tanpa menunggu panitia" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {announced.length ? announced.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>) : <option value={0}>Belum ada</option>}
          </Select>
        } />
        {winners.length === 0 ? (
          <EmptyState icon={<Award size={28} />} title="Belum ada pemenang diumumkan" description="Hasil penjurian akan tampil di sini setelah Owner menerbitkan pemenang." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {winners.map((w) => {
              const reg = state.registrations.find((r) => r.id === w.registrationId)
              const photoId = resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId)
              const photo = reg?.photos.find((p) => p.id === photoId) ?? reg?.photos[0]
              const prize = w.prizeId ? state.prizes.find((p) => p.id === w.prizeId) : undefined
              const prizeName = prize?.name ?? w.awardTitle
              const prizeDetail = [
                prize?.trophyText ?? (w.trophyType ? `Piala ${w.trophyType.replace(/_/g, ' ')}` : null),
                prize?.certificate,
                prize?.kind === 'Medali' && prize.medalMaterial ? `${prize.medalMaterial}${prize.medalFinish ? ` ${prize.medalFinish}` : ''}` : null,
                prize?.kind === 'Emas' && prize.goldGrams ? `Emas ${prize.goldGrams} gram` : null,
              ].filter(Boolean).join(' · ')
              const cash = prize && prize.cash > 0 ? prize.cash : w.cashPrize
              return (
                <div key={w.id} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
                  <WinnerFrame photoUrl={photo?.rawPhotoUrl} name={reg?.childFullName ?? 'Pemenang'}>
                    <div className="bg-white px-3 pb-1 pt-2 text-center">
                      <Badge tone={w.awardGroup === 'MAIN_CATEGORY' ? 'amber' : w.awardGroup === 'GIVEAWAY_LUCKY' ? 'purple' : 'blue'}>{w.awardGroup.replace(/_/g, ' ')}</Badge>
                      <h3 className="mt-2 font-display text-lg font-bold leading-snug text-slate-900">{w.awardTitle}</h3>
                    </div>
                  </WinnerFrame>
                  <div className="p-4">
                    <p className="text-sm font-bold text-slate-900">{reg?.childFullName}</p>
                    <p className="text-sm text-slate-500">{reg?.instagramHandle}</p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      Hadiah: <strong className="text-slate-800">{prizeName}</strong>
                      {cash > 0 && <span> · {rupiah(cash)}</span>}
                      {prizeDetail && <span> · {prizeDetail}</span>}
                      {!cash && !prizeDetail && <span> · E-Piagam</span>}
                    </p>
                    {reg?.category && <p className="mt-1 text-xs text-slate-500">Kategori {reg.category} · No. peserta {reg.participantNumber ?? '-'}</p>}
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <span className="flex items-center gap-1 text-xs text-slate-400"><Trophy size={13} /> {event?.theme}</span>
                      <Button size="sm" variant="ghost" onClick={() => reg && downloadCertificate(state, reg, w.awardTitle, photo?.rawPhotoUrl)}><Download size={14} /> E-Sertifikat</Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
