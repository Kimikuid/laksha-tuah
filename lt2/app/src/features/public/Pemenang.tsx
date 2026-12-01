import { useState } from 'react'
import { Award, Download, Trophy } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, SectionTitle, Select } from '../../components/ui'
import { getEvent, rupiah } from '../../lib/utils'
import { downloadCertificate } from '../../lib/certificate'

export function Pemenang() {
  const { state } = useStore()
  const announced = state.events.filter((e) => e.status === 'ANNOUNCED' || e.status === 'ARCHIVED')
  const [eventId, setEventId] = useState<number>(announced[0]?.id ?? 0)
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
          <div className="grid gap-4 md:grid-cols-2">
            {winners.map((w) => {
              const reg = state.registrations.find((r) => r.id === w.registrationId)
              const photo = reg?.photos.find((p) => p.id === w.selectedPhotoId) ?? reg?.photos[0]
              return (
                <Card key={w.id} className="!p-4">
                  <div className="flex gap-4">
                    {photo && <img src={photo.rawPhotoUrl} alt={reg?.childFullName} className="h-28 w-24 shrink-0 rounded-xl object-cover" />}
                    <div className="min-w-0">
                      <Badge tone={w.awardGroup === 'MAIN_CATEGORY' ? 'amber' : w.awardGroup === 'GIVEAWAY_LUCKY' ? 'purple' : 'blue'}>{w.awardGroup.replace(/_/g, ' ')}</Badge>
                      <h3 className="mt-2 font-display text-lg font-bold text-slate-900">{w.awardTitle}</h3>
                      <p className="text-sm text-slate-600">{reg?.childFullName} <span className="text-slate-400">· {reg?.instagramHandle}</span></p>
                      <p className="mt-1 text-xs text-slate-500">{w.cashPrize > 0 ? `Hadiah ${rupiah(w.cashPrize)}` : 'E-Piagam'}{w.trophyType ? ` · Piala ${w.trophyType.replace(/_/g, ' ')}` : ''}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="flex items-center gap-1 text-xs text-slate-400"><Trophy size={13} /> {event?.theme}</span>
                    <Button size="sm" variant="ghost" onClick={() => reg && downloadCertificate(state, reg, w.awardTitle, photo?.rawPhotoUrl)}><Download size={14} /> E-Sertifikat</Button>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
