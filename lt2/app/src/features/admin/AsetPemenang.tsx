import { useState } from 'react'
import { Award, Download, Grid3X3, Loader2, Sticker } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, getEvent, isApprovedStatus, padNumber, resolveWinnerPhoto } from '../../lib/utils'
import { downloadZip, renderGrid20, renderTemplate } from '../../lib/canvasEngine'
import { FramedPhoto } from './Pengiriman'
import type { Registration, Winner } from '../../types'

export function AsetPemenang() {
  const { state } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [busy, setBusy] = useState('')
  const event = getEvent(state.events, eventId)
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const antiZonk = state.registrations.filter((r) => {
    if (r.eventId !== eventId || !isApprovedStatus(r.status)) return false
    return event?.packages.find((p) => p.id === r.packageId)?.includesTrophy === true
  })

  const tpl = (type: Parameters<typeof renderTemplate>[0]['template']['templateType']) => event?.templates.find((t) => t.templateType === type)
  const regOf = (w: Winner) => state.registrations.find((r) => r.id === w.registrationId)
  const photoOf = (w: Winner) => resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId ?? undefined)
  const dataOf = (w: Winner) => {
    const reg = regOf(w)
    return {
      nama_anak: reg?.childFullName ?? '',
      nomor_peserta: `#${padNumber(reg?.participantNumber ?? 0)}`,
      kategori: w.categoryScope === 'ALL' ? (reg?.category ?? '') : w.categoryScope,
      predikat_juara: w.awardTitle,
      tema_event: event?.theme ?? '',
    }
  }

  const run = async (key: string, label: string, fn: () => Promise<void>) => {
    setBusy(key)
    try { await fn(); toast(`${label} berhasil dibuat.`) }
    catch { toast(`Gagal membuat ${label.toLowerCase()}.`, 'error') }
    setBusy('')
  }

  const batch = async (type: 'WINNER_SINGLE_FRAME' | 'E_CERTIFICATE', name: string) => {
    const template = tpl(type)
    if (!template) { toast('Template tidak tersedia.', 'error'); return }
    const files = await Promise.all(winners.map(async (w) => ({
      name: `${w.awardTitle.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${(regOf(w)?.childFullName ?? '').replace(/\s+/g, '-')}.png`,
      dataUrl: await renderTemplate({
        template, photoUrl: photoOf(w), data: dataOf(w),
        ...(type === 'E_CERTIFICATE' ? { dpi: 300 } : {}),
      }),
    })))
    await downloadZip(files, `${name}-event-${event?.eventNumber}.zip`)
  }

  const registrationData = (reg: Registration) => ({
    nama_anak: reg.childFullName,
    nomor_peserta: `#${padNumber(reg.participantNumber ?? 0)}`,
    kategori: reg.category,
    predikat_juara: 'PESERTA ANTI ZONK',
    tema_event: event?.theme ?? '',
  })

  const addSticker = async (
    files: { name: string; dataUrl: string }[],
    trophyType: Winner['trophyType'],
    name: string,
    photoUrl: string | undefined,
    data: Record<string, string>,
  ) => {
    if (!trophyType) return
    const template = tpl(`TROPHY_STICKER_${trophyType}` as Parameters<typeof renderTemplate>[0]['template']['templateType'])
    if (!template) return
    files.push({
      name: `stiker-${trophyType}-${name.replace(/\s+/g, '-')}.png`,
      dataUrl: await renderTemplate({ template, photoUrl, data, dpi: 300 }),
    })
  }

  const downloadStickers = async () => {
    const files: { name: string; dataUrl: string }[] = []
    for (const w of winners.filter((x) => x.trophyType)) {
      await addSticker(files, w.trophyType, regOf(w)?.childFullName ?? w.awardTitle, photoOf(w), dataOf(w))
    }
    for (const reg of antiZonk) {
      const trophyType = event?.packages.find((p) => p.id === reg.packageId)?.trophyType
      await addSticker(files, trophyType, reg.childFullName, reg.photos[0]?.rawPhotoUrl, registrationData(reg))
    }
    if (!files.length) { toast('Template stiker belum tersedia.', 'info'); return }
    await downloadZip(files, `stiker-piala-event-${event?.eventNumber}.zip`)
  }

  const downloadGrid = async (group: 'GOLDEN_TICKET' | 'VOUCHER_EXTRA') => {
    const template = tpl(group === 'GOLDEN_TICKET' ? 'GRID_20_GOLDEN_TICKET' : 'GRID_20_VOUCHER')
    if (!template) { toast('Template grid tidak tersedia.', 'error'); return }
    const urls = winners.filter((w) => w.awardGroup === group).map(photoOf).filter((u): u is string => !!u).slice(0, 20)
    if (!urls.length) { toast('Belum ada pemenang pada kategori ini.', 'info'); return }
    const url = await renderGrid20(template, urls, group === 'GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN', event?.theme ?? '')
    downloadDataUrl(url, `grid-20-${group.toLowerCase()}-event-${event?.eventNumber}.png`)
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Aset Pemenang & Fulfillment" subtitle="Poster individu, grid 20, sertifikat, dan stiker cetak piala" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        {winners.length === 0 && antiZonk.length === 0 ? (
          <EmptyState icon={<Award size={28} />} title="Belum ada pemenang" description="Terbitkan pemenang di panel penjurian Owner terlebih dahulu." />
        ) : (
          <>
            <div className="mb-5 flex flex-wrap gap-2">
              {[
                { id: 'poster', label: 'Poster Pemenang (ZIP)', icon: Download, fn: () => batch('WINNER_SINGLE_FRAME', 'poster-pemenang') },
                { id: 'cert', label: 'E-Sertifikat (ZIP)', icon: Award, fn: () => batch('E_CERTIFICATE', 'e-sertifikat') },
                { id: 'sticker', label: 'Stiker Piala (ZIP)', icon: Sticker, fn: downloadStickers },
                { id: 'gt', label: 'Grid 20 Golden Ticket', icon: Grid3X3, fn: () => downloadGrid('GOLDEN_TICKET') },
                { id: 'vo', label: 'Grid 20 Voucher', icon: Grid3X3, fn: () => downloadGrid('VOUCHER_EXTRA') },
              ].map((a) => (
                <Button key={a.id} size="sm" variant={a.id === 'poster' ? 'primary' : 'ghost'} disabled={!!busy || (a.id !== 'sticker' && winners.length === 0)} onClick={() => run(a.id, a.label, a.fn)}>
                  {busy === a.id ? <Loader2 size={14} className="animate-spin" /> : <a.icon size={14} />} {a.label}
                </Button>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {winners.map((w) => {
                const reg = regOf(w)
                return (
                  <div key={w.id} className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-white p-3">
                    <FramedPhoto src={photoOf(w) || undefined} alt={reg?.childFullName ?? w.awardTitle} className="h-20 w-16" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug text-slate-800">{w.awardTitle}</p>
                      <p className="font-medium leading-snug text-slate-700">{reg?.childFullName ?? '-'}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {w.awardGroup.replace(/_/g, ' ')} · {w.categoryScope}
                        {reg?.participantNumber != null ? ` · #${padNumber(reg.participantNumber)}` : ''}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <Badge tone={w.fulfillmentStatus === 'COMPLETED' ? 'green' : 'amber'}>
                          {w.fulfillmentStatus === 'COMPLETED' ? 'Selesai' : w.fulfillmentStatus === 'SHIPPED' ? 'Sudah dikirim' : w.fulfillmentStatus === 'TRANSFERRED' ? 'Sudah ditransfer' : 'Menunggu'}
                        </Badge>
                        {w.trackingNumber
                          ? <span className="text-slate-500">Resi: {w.trackingNumber}</span>
                          : <span className="text-slate-400">Belum ada resi</span>}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
